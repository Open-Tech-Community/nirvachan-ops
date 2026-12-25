const DISALLOWED_PII_HEADERS = new Set([
  'phone',
  'mobile',
  'citizenship',
  'citizenship_no',
  'dob',
  'date_of_birth',
  'caste',
  'ethnicity',
  'religion',
  'party',
  'political_affiliation',
  'support_score',
  'voting_intention',
]);

function splitCsvLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function normalizeHeader(header) {
  return String(header || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

function normalizeWardId(rawWard, validWardIds) {
  const val = String(rawWard || '').trim().toUpperCase();
  if (validWardIds.has(val)) return val;
  if (/^\d+$/.test(val) && validWardIds.has(`W${val}`)) return `W${val}`;
  return null;
}

/**
 * Parse a voter roll CSV while strictly stripping any PII/profiling columns
 * (phone, citizenship, DOB, caste, religion, political affiliation) per Individual Privacy Act, 2075.
 */
export function parseSanitizedVoterCsv(csvText, wards = [], pollingStations = []) {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return { ok: false, reason: 'CSV must include a header row and at least one voter row.' };
  }

  const rawHeaders = splitCsvLine(lines[0]);
  const headers = rawHeaders.map(normalizeHeader);
  const strippedColumns = rawHeaders.filter((_, i) => DISALLOWED_PII_HEADERS.has(headers[i]));

  const idxNameEn = headers.findIndex((h) => ['nameen', 'name_en', 'name', 'full_name'].includes(h));
  const idxNameNe = headers.findIndex((h) => ['namene', 'name_ne', 'nepali_name'].includes(h));
  const idxVoterNum = headers.findIndex((h) =>
    ['voternumber', 'voter_number', 'voter_no', 'voter_id'].includes(h)
  );
  const idxWard = headers.findIndex((h) => ['wardid', 'ward_id', 'ward'].includes(h));
  const idxStation = headers.findIndex((h) =>
    ['pollingstationid', 'polling_station_id', 'station_id', 'station_code'].includes(h)
  );

  if ((idxNameEn === -1 && idxNameNe === -1) || idxVoterNum === -1 || idxWard === -1) {
    return {
      ok: false,
      reason: 'Missing required CSV columns: name (or nameEn), voterNumber, and wardId.',
    };
  }

  const validWardIds = new Set(wards.map((w) => w.id));
  const stationById = new Map(pollingStations.map((ps) => [ps.id.toUpperCase(), ps]));
  const stationByCode = new Map(pollingStations.map((ps) => [ps.code.toUpperCase(), ps]));
  const firstStationByWard = new Map();
  for (const ps of pollingStations) {
    if (!firstStationByWard.has(ps.wardId)) firstStationByWard.set(ps.wardId, ps.id);
  }

  const voters = [];
  const skippedRows = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i]);
    const nameEn = idxNameEn !== -1 ? cols[idxNameEn] || '' : '';
    const nameNe = idxNameNe !== -1 ? cols[idxNameNe] || '' : '';
    const voterNumber = cols[idxVoterNum] || '';
    const wardId = normalizeWardId(cols[idxWard], validWardIds);

    if ((!nameEn && !nameNe) || !voterNumber || !wardId) {
      skippedRows.push(i + 1);
      continue;
    }

    const rawStation = idxStation !== -1 ? String(cols[idxStation] || '').trim().toUpperCase() : '';
    const matchedStation = stationById.get(rawStation) || stationByCode.get(rawStation);
    const pollingStationId = matchedStation?.id || firstStationByWard.get(wardId);

    if (!pollingStationId) {
      skippedRows.push(i + 1);
      continue;
    }

    voters.push({
      id: `V-IMP-${Date.now()}-${i}`,
      nameEn: nameEn || nameNe,
      nameNe: nameNe || nameEn,
      voterNumber: String(voterNumber).trim(),
      wardId,
      pollingStationId,
    });
  }

  if (voters.length === 0) {
    return { ok: false, reason: 'No valid voter rows found after ward/column validation.' };
  }

  return { ok: true, voters, skippedRows, strippedColumns };
}

function ensureClosedRing(ring) {
  if (!Array.isArray(ring) || ring.length < 3) return null;
  const cleaned = ring
    .map((pt) => [Number(pt[0]), Number(pt[1])])
    .filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat));
  if (cleaned.length < 3) return null;
  const first = cleaned[0];
  const last = cleaned[cleaned.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    cleaned.push([first[0], first[1]]);
  }
  return cleaned;
}

function ringCentroid(ring) {
  const pts = ring.slice(0, -1);
  if (pts.length === 0) return [85.2769, 27.6695];
  const sum = pts.reduce((acc, [lng, lat]) => [acc[0] + lng, acc[1] + lat], [0, 0]);
  return [Number((sum[0] / pts.length).toFixed(5)), Number((sum[1] / pts.length).toFixed(5))];
}

/**
 * Parse a GeoJSON FeatureCollection of Polygon/MultiPolygon features into campaign toles
 * with both [lng, lat] GeoJSON geometry and projected 800x500 SVG schematic fallback coordinates.
 */
export function parseGeoJsonToles(rawGeoJson, wards = [], { ratedDate, ratedBy, existingCount = 0 } = {}) {
  let parsed;
  try {
    parsed = typeof rawGeoJson === 'string' ? JSON.parse(rawGeoJson) : rawGeoJson;
  } catch {
    return { ok: false, reason: 'Invalid JSON file.' };
  }

  if (!parsed || parsed.type !== 'FeatureCollection' || !Array.isArray(parsed.features)) {
    return { ok: false, reason: 'GeoJSON must be a FeatureCollection with a features array.' };
  }

  const validWardIds = new Set(wards.map((w) => w.id));
  const fallbackWardId = wards[0]?.id || 'W1';

  const extracted = [];
  for (let i = 0; i < parsed.features.length; i += 1) {
    const feat = parsed.features[i];
    const geom = feat?.geometry;
    if (!geom) continue;

    let outerRing = null;
    if (geom.type === 'Polygon') {
      outerRing = ensureClosedRing(geom.coordinates?.[0]);
    } else if (geom.type === 'MultiPolygon') {
      outerRing = ensureClosedRing(geom.coordinates?.[0]?.[0]);
    }
    if (!outerRing) continue;

    const props = feat.properties || {};
    const wardId = normalizeWardId(props.wardId || props.ward_id || props.ward, validWardIds) || fallbackWardId;
    const nameEn = String(props.nameEn || props.name_en || props.name || `Imported Tole ${i + 1}`).trim();
    const nameNe = String(props.nameNe || props.name_ne || nameEn).trim();
    const householdsEst = Math.max(10, Number(props.householdsEst || props.households_est || props.households || 150) || 150);
    const rating = ['contested', 'strong', 'weak'].includes(props.rating) ? props.rating : 'contested';

    extracted.push({
      outerRing,
      geoCenter: ringCentroid(outerRing),
      wardId,
      nameEn,
      nameNe,
      householdsEst,
      rating,
    });
  }

  if (extracted.length === 0) {
    return { ok: false, reason: 'No valid Polygon or MultiPolygon features found in GeoJSON.' };
  }

  // Project GeoJSON bounding box into 800x500 SVG fallback canvas
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const item of extracted) {
    for (const [lng, lat] of item.outerRing) {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }
  const spanLng = Math.max(0.0001, maxLng - minLng);
  const spanLat = Math.max(0.0001, maxLat - minLat);
  const projectPt = ([lng, lat]) => {
    const x = Math.round(45 + ((lng - minLng) / spanLng) * 710);
    const y = Math.round(455 - ((lat - minLat) / spanLat) * 410);
    return [x, y];
  };

  const toles = extracted.map((item, idx) => {
    const svgPts = item.outerRing.slice(0, -1).map(projectPt);
    const cx = Math.round(svgPts.reduce((s, p) => s + p[0], 0) / svgPts.length);
    const cy = Math.round(svgPts.reduce((s, p) => s + p[1], 0) / svgPts.length);

    return {
      id: `T-GEO-${existingCount + idx + 1}`,
      wardId: item.wardId,
      nameEn: item.nameEn,
      nameNe: item.nameNe,
      householdsEst: item.householdsEst,
      met: 0,
      notHome: 0,
      doNotVisit: 0,
      rating: item.rating,
      ratedDate: ratedDate || '2027-04-19',
      ratedBy: ratedBy || 'GeoJSON Import',
      turfTeamName: 'Unassigned',
      teamSize: 10,
      polygon: svgPts.map(([x, y]) => `${x},${y}`).join(' '),
      cx,
      cy,
      geoCenter: item.geoCenter,
      geoPolygon: [item.outerRing],
    };
  });

  return { ok: true, toles };
}
