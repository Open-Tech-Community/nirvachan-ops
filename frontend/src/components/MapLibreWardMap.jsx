import React, { useEffect, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  AttributionControl,
  LngLatBounds,
  setWorkerUrl,
} from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { LocateFixed, Layers, WifiOff, AlertTriangle, Calendar, X } from 'lucide-react';
import { KIRTIPUR_MAP_CENTER } from '../data/demoData';

if (typeof window !== 'undefined' && maplibreWorkerUrl) {
  setWorkerUrl(new URL(maplibreWorkerUrl, window.location.href).href);
}

const VECTOR_STYLES = {
  positron: {
    label: 'Civic Light',
    url: 'https://tiles.openfreemap.org/styles/positron',
  },
  liberty: {
    label: 'OSM Streets',
    url: 'https://tiles.openfreemap.org/styles/liberty',
  },
};

const OFFLINE_STYLE = {
  version: 8,
  name: 'NirvachanOps Offline GeoJSON',
  sources: {},
  layers: [
    {
      id: 'offline-background',
      type: 'background',
      paint: { 'background-color': '#f7f6f1' },
    },
  ],
};

const BAGMATI_CORRIDOR_GEOJSON = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { name: 'Bagmati River Corridor' },
      geometry: {
        type: 'LineString',
        coordinates: [
          [85.2958, 27.6745],
          [85.2942, 27.6688],
          [85.2924, 27.6635],
          [85.2888, 27.6572],
          [85.2854, 27.6505],
          [85.2825, 27.6415],
        ],
      },
    },
  ],
};

function buildTolesGeoJSON(toles, visibleIds, mapMode, selectedToleId, ratingColors, getCoverageFill) {
  return {
    type: 'FeatureCollection',
    features: toles
      .filter((tl) => Array.isArray(tl.geoPolygon) && tl.geoPolygon.length > 0)
      .map((tl) => {
        const isVisible = visibleIds.has(tl.id);
        const isSelected = tl.id === selectedToleId;
        const covPct = tl.householdsEst > 0 ? Math.round((tl.met / tl.householdsEst) * 100) : 0;
        const fillColor = mapMode === 'rating' ? ratingColors[tl.rating].fill : getCoverageFill(covPct);
        const strokeColor = isSelected
          ? '#111315'
          : mapMode === 'rating'
            ? ratingColors[tl.rating].stroke
            : '#6e747c';

        return {
          type: 'Feature',
          id: tl.id,
          properties: {
            id: tl.id,
            wardId: tl.wardId,
            isVisible,
            isSelected,
            fillColor,
            strokeColor,
            fillOpacity: isVisible ? (isSelected ? 0.72 : 0.52) : 0.12,
            strokeWidth: isSelected ? 3 : 1.4,
          },
          geometry: {
            type: 'Polygon',
            coordinates: tl.geoPolygon,
          },
        };
      }),
  };
}

function computeBoundsForToles(toles) {
  const coords = toles.flatMap((tl) => (tl.geoPolygon?.[0] ? tl.geoPolygon[0] : []));
  if (coords.length === 0) return null;
  const bounds = new LngLatBounds(coords[0], coords[0]);
  for (const pt of coords) {
    bounds.extend(pt);
  }
  return bounds;
}

export default function MapLibreWardMap({
  toles,
  filteredToles,
  pollingStations,
  issues = [],
  events = [],
  selectedToleId,
  mapMode,
  lang,
  ratingsDict,
  mapStrings,
  ratingColors,
  getCoverageFill,
  offlineMode,
  wardFilterKey,
  onSelectTole,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const latestDataRef = useRef({
    toles,
    filteredToles,
    pollingStations,
    selectedToleId,
    mapMode,
    lang,
    ratingsDict,
    ratingColors,
    getCoverageFill,
  });
  const onSelectToleRef = useRef(onSelectTole);

  const [styleKey, setStyleKey] = useState('positron');
  const [tileFallback, setTileFallback] = useState(false);
  const [webglError, setWebglError] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [showIssues, setShowIssues] = useState(true);
  const [showEvents, setShowEvents] = useState(true);
  const [activePin, setActivePin] = useState(null); // { kind: 'issue'|'event', item }
  const [isDetailedZoom, setIsDetailedZoom] = useState(false);

  const effectiveOffline = offlineMode || tileFallback;
  const effectiveOfflineRef = useRef(effectiveOffline);
  effectiveOfflineRef.current = effectiveOffline;
  const appliedStyleRef = useRef(null);
  const prevWardFilterRef = useRef(wardFilterKey);

  latestDataRef.current = {
    toles,
    filteredToles,
    pollingStations,
    selectedToleId,
    mapMode,
    lang,
    ratingsDict,
    ratingColors,
    getCoverageFill,
  };
  onSelectToleRef.current = onSelectTole;

  const syncGeoJsonData = (map) => {
    const d = latestDataRef.current;
    const source = map.getSource('toles');
    if (!source) return;
    const visibleIds = new Set(d.filteredToles.map((f) => f.id));
    source.setData(
      buildTolesGeoJSON(
        d.toles,
        visibleIds,
        d.mapMode,
        d.selectedToleId,
        d.ratingColors,
        d.getCoverageFill
      )
    );
  };

  const ensureLayers = (map) => {
    if (!map.getSource('bagmati-corridor')) {
      map.addSource('bagmati-corridor', {
        type: 'geojson',
        data: BAGMATI_CORRIDOR_GEOJSON,
      });
      map.addLayer({
        id: 'bagmati-corridor-line',
        type: 'line',
        source: 'bagmati-corridor',
        paint: {
          'line-color': '#9dc1df',
          'line-width': 5,
          'line-opacity': 0.65,
        },
      });
    }

    if (!map.getSource('toles')) {
      const d = latestDataRef.current;
      const visibleIds = new Set(d.filteredToles.map((f) => f.id));
      map.addSource('toles', {
        type: 'geojson',
        data: buildTolesGeoJSON(
          d.toles,
          visibleIds,
          d.mapMode,
          d.selectedToleId,
          d.ratingColors,
          d.getCoverageFill
        ),
      });

      map.addLayer({
        id: 'toles-fill',
        type: 'fill',
        source: 'toles',
        paint: {
          'fill-color': ['get', 'fillColor'],
          'fill-opacity': ['get', 'fillOpacity'],
        },
      });

      map.addLayer({
        id: 'toles-outline',
        type: 'line',
        source: 'toles',
        paint: {
          'line-color': ['get', 'strokeColor'],
          'line-width': ['get', 'strokeWidth'],
        },
      });
    } else {
      syncGeoJsonData(map);
    }
  };

  // Initialize MapLibre GL JS instance once
  useEffect(() => {
    if (!containerRef.current) return undefined;

    let map;
    const initialStyle = effectiveOffline ? OFFLINE_STYLE : VECTOR_STYLES[styleKey].url;
    appliedStyleRef.current = initialStyle;
    try {
      map = new MapLibreMap({
        container: containerRef.current,
        style: initialStyle,
        center: KIRTIPUR_MAP_CENTER,
        zoom: 13.1,
        minZoom: 11.5,
        maxZoom: 18,
        attributionControl: false,
      });
    } catch {
      setWebglError(true);
      return undefined;
    }

    mapRef.current = map;

    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(
      new AttributionControl({
        compact: true,
        customAttribution: 'OpenStreetMap · OpenFreeMap',
      }),
      'bottom-right'
    );

    const handleStyleLoad = () => {
      ensureLayers(map);
      setMapReady(true);
    };

    map.on('style.load', handleStyleLoad);
    map.on('zoomend', () => {
      setIsDetailedZoom(map.getZoom() >= 14.0);
    });

    map.on('click', 'toles-fill', (e) => {
      const feature = e.features?.[0];
      if (!feature?.properties?.isVisible) return;
      const toleId = feature.properties.id;
      const match = latestDataRef.current.toles.find((tl) => tl.id === toleId);
      if (match) onSelectToleRef.current(match);
    });

    map.on('mousemove', 'toles-fill', (e) => {
      const feature = e.features?.[0];
      map.getCanvas().style.cursor = feature?.properties?.isVisible ? 'pointer' : '';
    });

    map.on('mouseleave', 'toles-fill', () => {
      map.getCanvas().style.cursor = '';
    });

    map.on('error', (evt) => {
      const msg = String(evt?.error?.message || '').toLowerCase();
      const isTileOrStyleNetworkErr =
        evt?.sourceId === 'openmaptiles' ||
        msg.includes('failed to fetch') ||
        msg.includes('networkerror') ||
        msg.includes('tiles.openfreemap.org');
      if (!effectiveOfflineRef.current && isTileOrStyleNetworkErr) {
        setTileFallback(true);
      }
    });

    const initialBounds = computeBoundsForToles(latestDataRef.current.filteredToles);
    if (initialBounds) {
      map.fitBounds(initialBounds, { padding: 44, maxZoom: 15, duration: 0 });
    }
    setIsDetailedZoom(map.getZoom() >= 14.0);

    return () => {
      for (const m of markersRef.current) m.remove();
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []);

  // Switch between online OpenFreeMap styles and zero-network offline GeoJSON style
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const nextStyle = effectiveOffline ? OFFLINE_STYLE : VECTOR_STYLES[styleKey].url;
    if (appliedStyleRef.current === nextStyle) return;
    appliedStyleRef.current = nextStyle;
    setMapReady(false);
    map.setStyle(nextStyle);
  }, [styleKey, effectiveOffline]);

  // Update GeoJSON source whenever data/filters/mode/selection change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    syncGeoJsonData(map);
  }, [toles, filteredToles, mapMode, selectedToleId, mapReady]);

  // Render crisp DOM markers for tole labels (Devanagari-safe) and polling stations
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    for (const m of markersRef.current) m.remove();
    markersRef.current = [];

    const visibleIds = new Set(filteredToles.map((f) => f.id));

    for (const tl of toles) {
      if (!Array.isArray(tl.geoCenter)) continue;
      const isVisible = visibleIds.has(tl.id);
      const isSelected = tl.id === selectedToleId;
      const covPct = tl.householdsEst > 0 ? Math.round((tl.met / tl.householdsEst) * 100) : 0;

      const el = document.createElement('button');
      el.type = 'button';
      const showFullLabel = isDetailedZoom || isSelected;
      el.className = [
        'px-1.5 py-0.5 rounded border leading-tight text-center shadow-2xs transition-opacity',
        showFullLabel ? 'text-[10px]' : 'text-[9px]',
        isSelected
          ? 'bg-[#19232f] text-white border-[#19232f] font-semibold z-20'
          : 'bg-white/90 text-[#111315] border-[#d4d2c9] font-medium hover:bg-white',
        isVisible ? 'cursor-pointer opacity-100' : 'pointer-events-none opacity-25',
      ].join(' ');

      if (showFullLabel) {
        const titleDiv = document.createElement('div');
        titleDiv.className = 'whitespace-nowrap';
        titleDiv.textContent = `${tl.wardId} · ${lang === 'ne' ? tl.nameNe : tl.nameEn}`;

        const metaDiv = document.createElement('div');
        metaDiv.className = 'text-[9px] font-mono opacity-80';
        metaDiv.textContent = `${covPct}% · ${ratingsDict[tl.rating]}`;

        el.appendChild(titleDiv);
        el.appendChild(metaDiv);
      } else {
        const compactDiv = document.createElement('div');
        compactDiv.className = 'whitespace-nowrap font-mono';
        compactDiv.textContent = `${tl.id} · ${covPct}%`;
        el.title = `${tl.wardId} · ${lang === 'ne' ? tl.nameNe : tl.nameEn} (${covPct}% · ${ratingsDict[tl.rating]})`;
        el.appendChild(compactDiv);
      }

      if (isVisible) {
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          onSelectToleRef.current(tl);
        });
      }

      const marker = new Marker({ element: el, anchor: 'center' })
        .setLngLat(tl.geoCenter)
        .addTo(map);
      markersRef.current.push(marker);
    }

    for (const ps of pollingStations) {
      if (typeof ps.lng !== 'number' || typeof ps.lat !== 'number') continue;
      const el = document.createElement('div');
      el.title = `${ps.code} · ${lang === 'ne' ? ps.nameNe : ps.nameEn} (${ps.registeredVoters})`;
      el.className =
        'w-5 h-5 rounded-full bg-[#19232f] text-white border-2 border-white shadow flex items-center justify-center text-[9px] font-bold select-none';
      el.textContent = 'P';

      const marker = new Marker({ element: el, anchor: 'center' })
        .setLngLat([ps.lng, ps.lat])
        .addTo(map);
      markersRef.current.push(marker);
    }

    const toleById = new Map(toles.map((tl) => [tl.id, tl]));

    if (showIssues) {
      issues.forEach((iss, idx) => {
        const tl = toleById.get(iss.toleId);
        if (!tl || !Array.isArray(tl.geoCenter) || !visibleIds.has(tl.id)) return;
        const offsetLng = tl.geoCenter[0] - 0.00075 - (idx % 2) * 0.0003;
        const offsetLat = tl.geoCenter[1] + 0.00072;

        const el = document.createElement('button');
        el.type = 'button';
        el.title = `${iss.id} · ${lang === 'ne' ? iss.topicNe : iss.topicEn} (${iss.status})`;
        el.className = `w-5 h-5 rounded-full text-white border-2 border-white shadow flex items-center justify-center text-[10px] font-bold cursor-pointer ${
          iss.priority === 'urgent' ? 'bg-[#9e1b24]' : 'bg-[#9a5b13]'
        }`;
        el.textContent = '!';
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          onSelectToleRef.current(tl);
          setActivePin({ kind: 'issue', item: iss });
        });

        const marker = new Marker({ element: el, anchor: 'center' })
          .setLngLat([offsetLng, offsetLat])
          .addTo(map);
        markersRef.current.push(marker);
      });
    }

    if (showEvents) {
      events.forEach((evItem, idx) => {
        const tl = toleById.get(evItem.toleId);
        if (!tl || !Array.isArray(tl.geoCenter) || !visibleIds.has(tl.id)) return;
        const offsetLng = tl.geoCenter[0] + 0.0008 + (idx % 2) * 0.0003;
        const offsetLat = tl.geoCenter[1] - 0.00072;

        const el = document.createElement('button');
        el.type = 'button';
        el.title = `${lang === 'ne' ? evItem.titleNe : evItem.titleEn} · ${evItem.date} ${evItem.time}`;
        el.className =
          'w-5 h-5 rounded-full bg-[#162a45] text-white border-2 border-white shadow flex items-center justify-center text-[9px] font-bold cursor-pointer';
        el.textContent = 'E';
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          onSelectToleRef.current(tl);
          setActivePin({ kind: 'event', item: evItem });
        });

        const marker = new Marker({ element: el, anchor: 'center' })
          .setLngLat([offsetLng, offsetLat])
          .addTo(map);
        markersRef.current.push(marker);
      });
    }
  }, [toles, filteredToles, pollingStations, issues, events, showIssues, showEvents, selectedToleId, isDetailedZoom, lang, ratingsDict]);

  // Fit bounds when ward filter changes
  useEffect(() => {
    if (prevWardFilterRef.current === wardFilterKey) return;
    prevWardFilterRef.current = wardFilterKey;
    const map = mapRef.current;
    if (!map) return;
    const bounds = computeBoundsForToles(filteredToles.length > 0 ? filteredToles : toles);
    if (bounds) {
      map.fitBounds(bounds, { padding: 48, maxZoom: 15.2, duration: 550 });
    }
  }, [wardFilterKey]);

  const handleFitBounds = () => {
    const map = mapRef.current;
    if (!map) return;
    const bounds = computeBoundsForToles(filteredToles.length > 0 ? filteredToles : toles);
    if (bounds) {
      map.fitBounds(bounds, { padding: 48, maxZoom: 15.2, duration: 500 });
    }
  };

  if (webglError) {
    return (
      <div className="h-[480px] flex flex-col items-center justify-center bg-[#faf9f5] border border-[#e5e3dc] rounded text-center p-6 text-xs text-[#5b6168]">
        <p className="font-semibold text-[#111315] mb-1">{mapStrings?.webglUnavailable || 'WebGL is unavailable in this browser'}</p>
        <p>{mapStrings?.webglHint || 'Switch to the Schematic SVG tab above to inspect and assign ward toles.'}</p>
      </div>
    );
  }

  return (
    <div className="relative rounded border border-[#e5e3dc] overflow-hidden bg-[#f7f6f1]">
      <div ref={containerRef} className="w-full h-[500px]" aria-label="Kirtipur OpenStreetMap Vector Map" />

      {/* Top-left Map Controls & Status */}
      <div className="absolute top-2.5 left-2.5 z-10 flex flex-wrap items-center gap-1.5">
        {!effectiveOffline ? (
          <div className="inline-flex items-center bg-white/95 backdrop-blur-xs border border-[#d4d2c9] rounded shadow-2xs overflow-hidden text-[11px] font-medium">
            <span className="px-2 py-1 text-[#5b6168] border-r border-[#eceae3] inline-flex items-center gap-1">
              <Layers className="w-3 h-3" /> {mapStrings?.osmVectorLabel || 'OSM Vector'}
            </span>
            {Object.entries(VECTOR_STYLES).map(([key, cfg]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStyleKey(key)}
                className={`px-2 py-1 cursor-pointer ${
                  styleKey === key ? 'bg-[#19232f] text-white' : 'text-[#2d3136] hover:bg-[#faf9f5]'
                }`}
              >
                {key === 'positron' ? (mapStrings?.civicLight || cfg.label) : (mapStrings?.osmStreets || cfg.label)}
              </button>
            ))}
          </div>
        ) : (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#fdf5e6]/95 border border-[#ebd7b0] text-[#78490c] text-[11px] font-semibold shadow-2xs">
            <WifiOff className="w-3 h-3" />
            {offlineMode
              ? (mapStrings?.offlineGeoJson || 'Offline GeoJSON (Zero tile requests)')
              : (mapStrings?.tileUnreachable || 'Tile server unreachable · Offline GeoJSON')}
            {tileFallback && !offlineMode && (
              <button
                type="button"
                onClick={() => setTileFallback(false)}
                className="ml-1 underline cursor-pointer"
              >
                {mapStrings?.retry || 'Retry'}
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={handleFitBounds}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/95 border border-[#d4d2c9] text-[#181a1c] hover:bg-white text-[11px] font-medium shadow-2xs cursor-pointer"
        >
          <LocateFixed className="w-3 h-3" /> {mapStrings?.fitWard || 'Fit Ward'}
        </button>

        <button
          type="button"
          onClick={() => setShowIssues((v) => !v)}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-medium shadow-2xs cursor-pointer ${
            showIssues
              ? 'bg-[#9e1b24] text-white border-[#9e1b24]'
              : 'bg-white/95 text-[#2d3136] border-[#d4d2c9]'
          }`}
        >
          <AlertTriangle className="w-3 h-3" /> {mapStrings?.issuesBtn || 'Issues'} ({issues.length})
        </button>

        <button
          type="button"
          onClick={() => setShowEvents((v) => !v)}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-medium shadow-2xs cursor-pointer ${
            showEvents
              ? 'bg-[#162a45] text-white border-[#162a45]'
              : 'bg-white/95 text-[#2d3136] border-[#d4d2c9]'
          }`}
        >
          <Calendar className="w-3 h-3" /> {mapStrings?.eventsBtn || 'Events'} ({events.length})
        </button>
      </div>

      {activePin && (
        <div className="absolute bottom-3 left-3 z-10 max-w-xs bg-white/95 backdrop-blur-xs border border-[#d4d2c9] rounded-md p-2.5 shadow-md text-xs space-y-1">
          <div className="flex items-start justify-between gap-2">
            <span
              className={`font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                activePin.kind === 'issue'
                  ? 'bg-[#fdf2f2] text-[#82141c]'
                  : 'bg-[#edf1f6] text-[#162a45]'
              }`}
            >
              {activePin.kind === 'issue'
                ? `${activePin.item.id} · ${activePin.item.status}`
                : `${activePin.item.type} · ${activePin.item.date}`}
            </span>
            <button
              type="button"
              onClick={() => setActivePin(null)}
              className="text-[#666b70] hover:text-[#111315] cursor-pointer"
              aria-label="Close pin details"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="font-semibold text-[#111315]">
            {activePin.kind === 'issue'
              ? lang === 'ne'
                ? activePin.item.topicNe
                : activePin.item.topicEn
              : lang === 'ne'
                ? activePin.item.titleNe
                : activePin.item.titleEn}
          </p>
          <p className="text-[11px] text-[#4a4f55] leading-snug">
            {activePin.kind === 'issue'
              ? activePin.item.summaryEn
              : `${activePin.item.time} · ${activePin.item.permissionStatus} (Est. ${activePin.item.headcount})`}
          </p>
        </div>
      )}
    </div>
  );
}
