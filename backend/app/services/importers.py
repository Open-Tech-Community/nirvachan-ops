from __future__ import annotations

import csv
import io
import json
import math
import time
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

DISALLOWED_PII_HEADERS: Set[str] = {
    "phone",
    "mobile",
    "citizenship",
    "citizenship_no",
    "dob",
    "date_of_birth",
    "caste",
    "ethnicity",
    "religion",
    "party",
    "political_affiliation",
    "support_score",
    "voting_intention",
}


def _normalize_header(header: str) -> str:
    return "_".join(str(header or "").strip().lower().replace("-", "_").split())


def _normalize_ward_id(raw_ward: Any, valid_ward_ids: Set[str]) -> Optional[str]:
    val = str(raw_ward or "").strip().upper()
    if val in valid_ward_ids:
        return val
    if val.isdigit() and f"W{val}" in valid_ward_ids:
        return f"W{val}"
    return None


def parse_sanitized_voter_csv(
    csv_text: str,
    wards: Sequence[Dict[str, Any]],
    polling_stations: Sequence[Dict[str, Any]],
) -> Dict[str, Any]:
    """Parse a voter roll CSV while strictly stripping disallowed PII/political columns."""
    lines = [ln.strip() for ln in str(csv_text or "").splitlines() if ln.strip()]
    if len(lines) < 2:
        return {
            "ok": False,
            "reason": "CSV must include a header row and at least one voter row.",
        }

    reader = csv.reader(io.StringIO("\n".join(lines)))
    rows = list(reader)
    if len(rows) < 2:
        return {
            "ok": False,
            "reason": "CSV must include a header row and at least one voter row.",
        }

    raw_headers = [c.strip() for c in rows[0]]
    headers = [_normalize_header(h) for h in raw_headers]
    stripped_columns = [
        raw_headers[i] for i, norm in enumerate(headers) if norm in DISALLOWED_PII_HEADERS
    ]

    def find_idx(candidates: Sequence[str]) -> int:
        for i, h in enumerate(headers):
            if h in candidates:
                return i
        return -1

    idx_name_en = find_idx(["nameen", "name_en", "name", "full_name"])
    idx_name_ne = find_idx(["namene", "name_ne", "nepali_name"])
    idx_voter_num = find_idx(["voternumber", "voter_number", "voter_no", "voter_id"])
    idx_ward = find_idx(["wardid", "ward_id", "ward"])
    idx_station = find_idx(
        ["pollingstationid", "polling_station_id", "station_id", "station_code"]
    )

    if (idx_name_en == -1 and idx_name_ne == -1) or idx_voter_num == -1 or idx_ward == -1:
        return {
            "ok": False,
            "reason": "Missing required CSV columns: name (or nameEn), voterNumber, and wardId.",
        }

    valid_ward_ids = {w["id"] for w in wards}
    station_by_id = {ps["id"].upper(): ps for ps in polling_stations}
    station_by_code = {ps["code"].upper(): ps for ps in polling_stations}
    first_station_by_ward: Dict[str, str] = {}
    for ps in polling_stations:
        first_station_by_ward.setdefault(ps["wardId"], ps["id"])

    voters: List[Dict[str, str]] = []
    skipped_rows: List[int] = []
    ts_ms = int(time.time() * 1000)

    for row_idx, cols in enumerate(rows[1:], start=1):
        name_en = cols[idx_name_en].strip() if idx_name_en != -1 and idx_name_en < len(cols) else ""
        name_ne = cols[idx_name_ne].strip() if idx_name_ne != -1 and idx_name_ne < len(cols) else ""
        voter_number = cols[idx_voter_num].strip() if idx_voter_num < len(cols) else ""
        raw_ward = cols[idx_ward] if idx_ward < len(cols) else ""
        ward_id = _normalize_ward_id(raw_ward, valid_ward_ids)

        if (not name_en and not name_ne) or not voter_number or not ward_id:
            skipped_rows.append(row_idx + 1)
            continue

        raw_station = (
            cols[idx_station].strip().upper()
            if idx_station != -1 and idx_station < len(cols)
            else ""
        )
        matched = station_by_id.get(raw_station) or station_by_code.get(raw_station)
        polling_station_id = matched["id"] if matched else first_station_by_ward.get(ward_id)

        if not polling_station_id:
            skipped_rows.append(row_idx + 1)
            continue

        voters.append(
            {
                "id": f"V-IMP-{ts_ms}-{row_idx}",
                "nameEn": name_en or name_ne,
                "nameNe": name_ne or name_en,
                "voterNumber": voter_number,
                "wardId": ward_id,
                "pollingStationId": polling_station_id,
            }
        )

    if not voters:
        return {
            "ok": False,
            "reason": "No valid voter rows found after ward/column validation.",
        }

    return {
        "ok": True,
        "voters": voters,
        "skippedRows": skipped_rows,
        "strippedColumns": stripped_columns,
    }


def _ensure_closed_ring(ring: Any) -> Optional[List[List[float]]]:
    if not isinstance(ring, list) or len(ring) < 3:
        return None
    cleaned: List[List[float]] = []
    for pt in ring:
        if not isinstance(pt, (list, tuple)) or len(pt) < 2:
            continue
        try:
            lng = float(pt[0])
            lat = float(pt[1])
        except (TypeError, ValueError):
            continue
        if math.isfinite(lng) and math.isfinite(lat):
            cleaned.append([lng, lat])
    if len(cleaned) < 3:
        return None
    if cleaned[0][0] != cleaned[-1][0] or cleaned[0][1] != cleaned[-1][1]:
        cleaned.append([cleaned[0][0], cleaned[0][1]])
    return cleaned


def _ring_centroid(ring: List[List[float]]) -> List[float]:
    pts = ring[:-1]
    if not pts:
        return [85.2769, 27.6695]
    avg_lng = sum(p[0] for p in pts) / len(pts)
    avg_lat = sum(p[1] for p in pts) / len(pts)
    return [round(avg_lng, 5), round(avg_lat, 5)]


def build_geo_polygon_ring(
    lng: float, lat: float, half_width: float = 0.0021, half_height: float = 0.0017
) -> List[List[List[float]]]:
    return [
        [
            [round(lng - half_width, 5), round(lat + half_height, 5)],
            [round(lng + half_width, 5), round(lat + half_height * 0.95, 5)],
            [round(lng + half_width * 0.95, 5), round(lat - half_height, 5)],
            [round(lng - half_width * 0.96, 5), round(lat - half_height * 0.94, 5)],
            [round(lng - half_width, 5), round(lat + half_height, 5)],
        ]
    ]


def parse_geojson_toles(
    raw_geojson: Any,
    wards: Sequence[Dict[str, Any]],
    *,
    rated_date: str = "2027-04-19",
    rated_by: str = "GeoJSON Import",
    existing_count: int = 0,
) -> Dict[str, Any]:
    """Parse a GeoJSON FeatureCollection into campaign toles with SVG fallback."""
    if isinstance(raw_geojson, str):
        try:
            parsed = json.loads(raw_geojson)
        except json.JSONDecodeError:
            return {"ok": False, "reason": "Invalid JSON file."}
    else:
        parsed = raw_geojson

    if (
        not isinstance(parsed, dict)
        or parsed.get("type") != "FeatureCollection"
        or not isinstance(parsed.get("features"), list)
    ):
        return {
            "ok": False,
            "reason": "GeoJSON must be a FeatureCollection with a features array.",
        }

    valid_ward_ids = {w["id"] for w in wards}
    fallback_ward_id = wards[0]["id"] if wards else "W1"

    extracted: List[Dict[str, Any]] = []
    for idx, feat in enumerate(parsed["features"]):
        if not isinstance(feat, dict):
            continue
        geom = feat.get("geometry")
        if not isinstance(geom, dict):
            continue

        outer_ring: Optional[List[List[float]]] = None
        coords = geom.get("coordinates")
        if geom.get("type") == "Polygon" and isinstance(coords, list) and coords:
            outer_ring = _ensure_closed_ring(coords[0])
        elif (
            geom.get("type") == "MultiPolygon"
            and isinstance(coords, list)
            and coords
            and isinstance(coords[0], list)
            and coords[0]
        ):
            outer_ring = _ensure_closed_ring(coords[0][0])

        if not outer_ring:
            continue

        props = feat.get("properties") or {}
        ward_id = (
            _normalize_ward_id(
                props.get("wardId") or props.get("ward_id") or props.get("ward"),
                valid_ward_ids,
            )
            or fallback_ward_id
        )
        name_en = str(
            props.get("nameEn")
            or props.get("name_en")
            or props.get("name")
            or f"Imported Tole {idx + 1}"
        ).strip()
        name_ne = str(
            props.get("nameNe") or props.get("name_ne") or name_en
        ).strip()
        try:
            hh_val = int(
                props.get("householdsEst")
                or props.get("households_est")
                or props.get("households")
                or 150
            )
        except (TypeError, ValueError):
            hh_val = 150
        households_est = max(10, hh_val)
        rating = (
            props.get("rating")
            if props.get("rating") in ("contested", "strong", "weak")
            else "contested"
        )

        extracted.append(
            {
                "outerRing": outer_ring,
                "geoCenter": _ring_centroid(outer_ring),
                "wardId": ward_id,
                "nameEn": name_en,
                "nameNe": name_ne,
                "householdsEst": households_est,
                "rating": rating,
            }
        )

    if not extracted:
        return {
            "ok": False,
            "reason": "No valid Polygon or MultiPolygon features found in GeoJSON.",
        }

    min_lng = min(pt[0] for item in extracted for pt in item["outerRing"])
    max_lng = max(pt[0] for item in extracted for pt in item["outerRing"])
    min_lat = min(pt[1] for item in extracted for pt in item["outerRing"])
    max_lat = max(pt[1] for item in extracted for pt in item["outerRing"])
    span_lng = max(0.0001, max_lng - min_lng)
    span_lat = max(0.0001, max_lat - min_lat)

    def project_pt(pt: List[float]) -> Tuple[int, int]:
        x = round(45 + ((pt[0] - min_lng) / span_lng) * 710)
        y = round(455 - ((pt[1] - min_lat) / span_lat) * 410)
        return x, y

    toles: List[Dict[str, Any]] = []
    for idx, item in enumerate(extracted):
        svg_pts = [project_pt(pt) for pt in item["outerRing"][:-1]]
        cx = round(sum(p[0] for p in svg_pts) / len(svg_pts))
        cy = round(sum(p[1] for p in svg_pts) / len(svg_pts))
        toles.append(
            {
                "id": f"T-GEO-{existing_count + idx + 1}",
                "wardId": item["wardId"],
                "nameEn": item["nameEn"],
                "nameNe": item["nameNe"],
                "householdsEst": item["householdsEst"],
                "met": 0,
                "notHome": 0,
                "doNotVisit": 0,
                "rating": item["rating"],
                "ratedDate": rated_date,
                "ratedBy": rated_by,
                "turfTeamName": "Unassigned",
                "teamSize": 10,
                "polygon": " ".join(f"{x},{y}" for x, y in svg_pts),
                "cx": cx,
                "cy": cy,
                "geoCenter": item["geoCenter"],
                "geoPolygon": [item["outerRing"]],
            }
        )

    return {"ok": True, "toles": toles}
