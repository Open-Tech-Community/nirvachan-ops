import React, { useEffect, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  AttributionControl,
  LngLatBounds,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { LocateFixed, Layers, WifiOff } from 'lucide-react';
import { KIRTIPUR_MAP_CENTER } from '../data/demoData';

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
  selectedToleId,
  mapMode,
  lang,
  ratingsDict,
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
      if (
        !effectiveOfflineRef.current &&
        (msg.includes('failed to fetch') ||
          msg.includes('network') ||
          msg.includes('load') ||
          evt?.sourceId === 'openmaptiles')
      ) {
        setTileFallback(true);
      }
    });

    const initialBounds = computeBoundsForToles(latestDataRef.current.filteredToles);
    if (initialBounds) {
      map.fitBounds(initialBounds, { padding: 44, maxZoom: 15, duration: 0 });
    }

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
      el.className = [
        'px-1.5 py-0.5 rounded border text-[10px] leading-tight text-center shadow-2xs transition-opacity',
        isSelected
          ? 'bg-[#19232f] text-white border-[#19232f] font-semibold z-20'
          : 'bg-white/90 text-[#111315] border-[#d4d2c9] font-medium hover:bg-white',
        isVisible ? 'cursor-pointer opacity-100' : 'pointer-events-none opacity-25',
      ].join(' ');
      const titleDiv = document.createElement('div');
      titleDiv.className = 'whitespace-nowrap';
      titleDiv.textContent = `${tl.wardId} · ${lang === 'ne' ? tl.nameNe : tl.nameEn}`;

      const metaDiv = document.createElement('div');
      metaDiv.className = 'text-[9px] font-mono opacity-80';
      metaDiv.textContent = `${covPct}% · ${ratingsDict[tl.rating]}`;

      el.appendChild(titleDiv);
      el.appendChild(metaDiv);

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
  }, [toles, filteredToles, pollingStations, selectedToleId, lang, ratingsDict]);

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
        <p className="font-semibold text-[#111315] mb-1">WebGL is unavailable in this browser</p>
        <p>Switch to the Schematic SVG tab above to inspect and assign ward toles.</p>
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
              <Layers className="w-3 h-3" /> OSM Vector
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
                {cfg.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#fdf5e6]/95 border border-[#ebd7b0] text-[#78490c] text-[11px] font-semibold shadow-2xs">
            <WifiOff className="w-3 h-3" />
            {offlineMode ? 'Offline GeoJSON (Zero tile requests)' : 'Tile server unreachable · Offline GeoJSON'}
            {tileFallback && !offlineMode && (
              <button
                type="button"
                onClick={() => setTileFallback(false)}
                className="ml-1 underline cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={handleFitBounds}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/95 border border-[#d4d2c9] text-[#181a1c] hover:bg-white text-[11px] font-medium shadow-2xs cursor-pointer"
        >
          <LocateFixed className="w-3 h-3" /> Fit Ward
        </button>
      </div>
    </div>
  );
}
