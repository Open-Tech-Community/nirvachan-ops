import React, { useState, useMemo, lazy, Suspense } from 'react';
import { MapPin, Users, Printer } from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';

const MapLibreWardMap = lazy(() => import('./MapLibreWardMap'));

const RATING_COLORS = {
  contested: { fill: '#f7d4d7', stroke: '#9e1b24', badge: 'bg-[#fdf2f2] text-[#82141c]' },
  strong: { fill: '#d4eadb', stroke: '#155739', badge: 'bg-[#edf5f0] text-[#155739]' },
  weak: { fill: '#f7e7c6', stroke: '#8c5310', badge: 'bg-[#fdf5e6] text-[#78490c]' },
};

function getCoverageFill(pct) {
  if (pct >= 75) return '#cde6d5';
  if (pct >= 55) return '#d6e1ee';
  if (pct >= 35) return '#f7e7c6';
  return '#f7d4d7';
}

export default function WardMapScreen() {
  const { state, t, activeRole, updateToleRating, assignToleTurf } = useCampaign();
  const lang = state.lang;
  const mt = t.map;

  const [wardFilter, setWardFilter] = useState(
    activeRole.wardRestricted ? activeRole.assignedWardId : 'ALL'
  );
  const [ratingFilter, setRatingFilter] = useState('ALL');
  const [viewType, setViewType] = useState('map'); // 'map' | 'schematic' | 'walksheet'
  const [mapMode, setMapMode] = useState('rating');
  const [selectedToleId, setSelectedToleId] = useState('T301');

  const [turfNameInput, setTurfNameInput] = useState('');
  const [turfSizeInput, setTurfSizeInput] = useState('18');

  const visiblePollingStations = useMemo(() => {
    return state.pollingStations.filter((ps) => {
      if (activeRole.wardRestricted && ps.wardId !== activeRole.assignedWardId) return false;
      if (wardFilter !== 'ALL' && ps.wardId !== wardFilter) return false;
      return true;
    });
  }, [state.pollingStations, wardFilter, activeRole]);

  const visibleIssues = useMemo(() => {
    return state.issues.filter((iss) => {
      if (activeRole.wardRestricted && iss.wardId !== activeRole.assignedWardId) return false;
      if (wardFilter !== 'ALL' && iss.wardId !== wardFilter) return false;
      return true;
    });
  }, [state.issues, wardFilter, activeRole]);

  const visibleEvents = useMemo(() => {
    return state.events.filter((ev) => {
      if (activeRole.wardRestricted && ev.wardId !== activeRole.assignedWardId) return false;
      if (wardFilter !== 'ALL' && ev.wardId !== wardFilter) return false;
      return true;
    });
  }, [state.events, wardFilter, activeRole]);

  const filteredToles = useMemo(() => {
    return state.toles.filter((tl) => {
      if (activeRole.wardRestricted && tl.wardId !== activeRole.assignedWardId) return false;
      if (wardFilter !== 'ALL' && tl.wardId !== wardFilter) return false;
      if (ratingFilter !== 'ALL' && tl.rating !== ratingFilter) return false;
      return true;
    });
  }, [state.toles, wardFilter, ratingFilter, activeRole]);

  const selectedTole =
    state.toles.find((tl) => tl.id === selectedToleId) || filteredToles[0] || state.toles[0];

  const canEditSelectedTole =
    state.roleId === 'campaign_manager' ||
    (state.roleId === 'ward_coordinator' && selectedTole?.wardId === activeRole.assignedWardId);

  const handleSelectTole = (tl) => {
    setSelectedToleId(tl.id);
    setTurfNameInput(tl.turfTeamName);
    setTurfSizeInput(String(tl.teamSize));
  };

  const selectedCovPct =
    selectedTole && selectedTole.householdsEst > 0
      ? Math.round((selectedTole.met / selectedTole.householdsEst) * 100)
      : 0;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#e5e3dc] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 bg-[#f4f3ef] p-1 rounded">
          <button
            type="button"
            onClick={() => setViewType('map')}
            className={`px-3 py-1.5 rounded text-xs font-semibold cursor-pointer ${
              viewType === 'map' ? 'bg-white text-[#111315] shadow-2xs' : 'text-[#5b6168]'
            }`}
          >
            {mt.osmVectorTab}
          </button>
          <button
            type="button"
            onClick={() => setViewType('schematic')}
            className={`px-3 py-1.5 rounded text-xs font-semibold cursor-pointer ${
              viewType === 'schematic' ? 'bg-white text-[#111315] shadow-2xs' : 'text-[#5b6168]'
            }`}
          >
            {mt.schematicTab}
          </button>
          <button
            type="button"
            onClick={() => setViewType('walksheet')}
            className={`px-3 py-1.5 rounded text-xs font-semibold cursor-pointer ${
              viewType === 'walksheet' ? 'bg-white text-[#111315] shadow-2xs' : 'text-[#5b6168]'
            }`}
          >
            {mt.walkSheetTab}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by ward"
            value={wardFilter}
            disabled={activeRole.wardRestricted}
            onChange={(e) => setWardFilter(e.target.value)}
            className="text-xs font-medium px-2.5 py-1.5 rounded border border-[#d4d2c9] bg-white disabled:bg-[#f4f3ef]"
          >
            {!activeRole.wardRestricted && <option value="ALL">{mt.allWardsRange}</option>}
            {state.wards.map((w) => (
              <option key={w.id} value={w.id}>
                {lang === 'ne' ? w.nameNe : w.nameEn}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by rating"
            value={ratingFilter}
            onChange={(e) => setRatingFilter(e.target.value)}
            className="text-xs font-medium px-2.5 py-1.5 rounded border border-[#d4d2c9] bg-white"
          >
            <option value="ALL">{mt.allRatings}</option>
            <option value="contested">{t.ratings.contested}</option>
            <option value="strong">{t.ratings.strong}</option>
            <option value="weak">{t.ratings.weak}</option>
          </select>

          {viewType !== 'walksheet' ? (
            <div className="inline-flex rounded border border-[#d4d2c9] overflow-hidden text-xs font-medium">
              <button
                type="button"
                onClick={() => setMapMode('rating')}
                className={`px-2.5 py-1.5 cursor-pointer ${
                  mapMode === 'rating' ? 'bg-[#19232f] text-white' : 'bg-white text-[#5b6168]'
                }`}
              >
                {mt.byRating}
              </button>
              <button
                type="button"
                onClick={() => setMapMode('coverage')}
                className={`px-2.5 py-1.5 cursor-pointer ${
                  mapMode === 'coverage' ? 'bg-[#19232f] text-white' : 'bg-white text-[#5b6168]'
                }`}
              >
                {mt.byCoverage}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#d4d2c9] bg-white hover:bg-[#faf9f5] text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> {mt.printWalkSheet}
            </button>
          )}
        </div>
      </div>

      {viewType === 'walksheet' ? (
        <div className="bg-white border border-[#e5e3dc] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#faf9f5] text-[#666b70] border-b border-[#e5e3dc]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">{mt.wardTole}</th>
                  <th className="px-4 py-2.5 font-medium">{mt.rating}</th>
                  <th className="px-4 py-2.5 font-medium">{mt.assignedTurf}</th>
                  <th className="px-4 py-2.5 font-medium">{mt.estHH}</th>
                  <th className="px-4 py-2.5 font-medium">{t.visitStatuses.met}</th>
                  <th className="px-4 py-2.5 font-medium">{mt.notHome}</th>
                  <th className="px-4 py-2.5 font-medium">{mt.doNotVisit}</th>
                  <th className="px-4 py-2.5 font-medium text-right">{mt.remaining}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eceae3]">
                {filteredToles.map((tl) => {
                  const left = Math.max(0, tl.householdsEst - tl.met - tl.doNotVisit);
                  return (
                    <tr
                      key={tl.id}
                      onClick={() => handleSelectTole(tl)}
                      className="hover:bg-[#faf9f5] cursor-pointer"
                    >
                      <td className="px-4 py-2.5">
                        <span className="font-semibold text-[#111315]">{lang === 'ne' ? tl.nameNe : tl.nameEn}</span>
                        <span className="ml-1.5 font-mono text-[11px] text-[#666b70]">{tl.wardId}</span>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${RATING_COLORS[tl.rating].badge}`}>
                          {t.ratings[tl.rating]}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-[#2d3136]">{tl.turfTeamName}</td>
                      <td className="px-4 py-2.5 font-mono">{tl.householdsEst}</td>
                      <td className="px-4 py-2.5 font-mono text-[#155739] font-semibold">{tl.met}</td>
                      <td className="px-4 py-2.5 font-mono text-[#78490c]">{tl.notHome}</td>
                      <td className="px-4 py-2.5 font-mono text-[#9e1b24]">{tl.doNotVisit}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-[#111315]">{left}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 bg-white border border-[#e5e3dc] rounded-lg p-4">
            {viewType === 'map' ? (
              <Suspense
                fallback={
                  <div className="h-[500px] flex items-center justify-center bg-[#faf9f5] border border-[#e5e3dc] rounded text-xs text-[#666b70]">
                    {mt.loadingMap}
                  </div>
                }
              >
                <MapLibreWardMap
                  toles={state.toles}
                  filteredToles={filteredToles}
                  pollingStations={visiblePollingStations}
                  issues={visibleIssues}
                  events={visibleEvents}
                  selectedToleId={selectedTole?.id}
                  mapMode={mapMode}
                  lang={lang}
                  ratingsDict={t.ratings}
                  mapStrings={mt}
                  ratingColors={RATING_COLORS}
                  getCoverageFill={getCoverageFill}
                  offlineMode={state.offlineMode}
                  wardFilterKey={`${wardFilter}:${activeRole.wardRestricted ? activeRole.assignedWardId : ''}`}
                  onSelectTole={handleSelectTole}
                />
              </Suspense>
            ) : (
              <div className="relative bg-[#faf9f5] rounded border border-[#e5e3dc] overflow-hidden">
                <svg viewBox="0 0 800 500" className="w-full h-auto block select-none">
                  <defs>
                    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
                      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#ebe9e2" strokeWidth="0.6" />
                    </pattern>
                  </defs>
                  <rect width="800" height="500" fill="url(#grid)" />
                  <path d="M 20 475 Q 240 440 460 470 T 790 430" fill="none" stroke="#bfd3e6" strokeWidth="7" opacity="0.65" />
                  <text x="640" y="482" fontSize="10" fill="#476685" fontWeight="600">
                    Bagmati / Taudaha Corridor
                  </text>

                  {state.toles.map((tl) => {
                    const isVisible = filteredToles.some((f) => f.id === tl.id);
                    const covPct = tl.householdsEst > 0 ? Math.round((tl.met / tl.householdsEst) * 100) : 0;
                    const isSelected = selectedTole?.id === tl.id;
                    const fillColor = mapMode === 'rating' ? RATING_COLORS[tl.rating].fill : getCoverageFill(covPct);
                    const strokeColor = isSelected ? '#111315' : mapMode === 'rating' ? RATING_COLORS[tl.rating].stroke : '#6e747c';

                    return (
                      <g
                        key={tl.id}
                        onClick={() => isVisible && handleSelectTole(tl)}
                        className={isVisible ? 'cursor-pointer' : 'opacity-25 pointer-events-none'}
                      >
                        <polygon
                          points={tl.polygon}
                          fill={fillColor}
                          stroke={strokeColor}
                          strokeWidth={isSelected ? 3 : 1.2}
                          opacity={isVisible ? 0.94 : 0.3}
                        />
                        <text x={tl.cx} y={tl.cy - 6} textAnchor="middle" fontSize="11" fontWeight="600" fill="#111315">
                          {tl.wardId} · {lang === 'ne' ? tl.nameNe : tl.nameEn}
                        </text>
                        <text x={tl.cx} y={tl.cy + 10} textAnchor="middle" fontSize="10" fontWeight="500" fill="#3a3f45">
                          {covPct}% · {t.ratings[tl.rating]}
                        </text>
                      </g>
                    );
                  })}

                  {visiblePollingStations.map((ps) => (
                    <g key={ps.id}>
                      <circle cx={ps.x} cy={ps.y} r="7" fill="#19232f" stroke="#ffffff" strokeWidth="1.8" />
                      <text x={ps.x} y={ps.y + 3} textAnchor="middle" fontSize="8" fill="#ffffff" fontWeight="700">
                        P
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
            )}
          </div>

          {selectedTole && (
            <div className="lg:col-span-4 bg-white border border-[#e5e3dc] rounded-lg p-4 space-y-4 h-fit">
              <div className="flex items-start justify-between gap-2 border-b border-[#eceae3] pb-3">
                <div>
                  <span className="font-mono text-[11px] font-semibold text-[#9e1b24]">
                    {selectedTole.wardId} · {selectedTole.id}
                  </span>
                  <h3 className="text-base font-semibold text-[#111315]">
                    {lang === 'ne' ? selectedTole.nameNe : selectedTole.nameEn}
                  </h3>
                  <p className="text-xs text-[#666b70]">
                    {mt.updatedBy} {selectedTole.ratedBy} ({selectedTole.ratedDate})
                  </p>
                  {Array.isArray(selectedTole.geoCenter) && (
                    <p className="text-[11px] font-mono text-[#666b70] mt-0.5">
                      {selectedTole.geoCenter[1].toFixed(4)}° N, {selectedTole.geoCenter[0].toFixed(4)}° E
                    </p>
                  )}
                </div>
                <span className={`px-2 py-0.5 rounded text-xs font-semibold ${RATING_COLORS[selectedTole.rating].badge}`}>
                  {t.ratings[selectedTole.rating]}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="bg-[#faf9f5] border border-[#e5e3dc] rounded p-2.5">
                  <p className="text-[#666b70]">{t.overview.reached}</p>
                  <p className="text-lg font-semibold text-[#111315] font-mono">{selectedCovPct}%</p>
                  <p className="text-[11px] text-[#666b70]">
                    {selectedTole.met} / {selectedTole.householdsEst} {t.common.households}
                  </p>
                </div>
                <div className="bg-[#faf9f5] border border-[#e5e3dc] rounded p-2.5">
                  <p className="text-[#666b70]">{mt.otherVisits}</p>
                  <p className="text-[#181a1c] font-medium mt-0.5">{mt.notHome}: {selectedTole.notHome}</p>
                  <p className="text-[#9e1b24] font-medium">{mt.doNotVisit}: {selectedTole.doNotVisit}</p>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-[#eceae3]">
                <label className="block text-xs font-semibold text-[#181a1c]">{mt.areaRating}</label>
                <div className="grid grid-cols-3 gap-2">
                  {['contested', 'strong', 'weak'].map((r) => (
                    <button
                      key={r}
                      type="button"
                      disabled={!canEditSelectedTole}
                      onClick={() => updateToleRating(selectedTole.id, r)}
                      className={`py-1.5 px-2 rounded text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
                        selectedTole.rating === r
                          ? 'bg-[#19232f] text-white border-[#19232f]'
                          : 'bg-white text-[#2d3136] border-[#d4d2c9]'
                      }`}
                    >
                      {t.ratings[r]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-[#eceae3]">
                <label className="block text-xs font-semibold text-[#181a1c]">
                  {mt.assignWalkTeam}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    disabled={!canEditSelectedTole}
                    value={turfNameInput || selectedTole.turfTeamName}
                    onChange={(e) => setTurfNameInput(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 text-xs border border-[#d4d2c9] rounded"
                  />
                  <input
                    type="number"
                    min="1"
                    max="35"
                    disabled={!canEditSelectedTole}
                    value={turfSizeInput}
                    onChange={(e) => setTurfSizeInput(e.target.value)}
                    className="w-16 px-2 py-1.5 text-xs border border-[#d4d2c9] rounded font-mono"
                  />
                </div>
                <button
                  type="button"
                  disabled={!canEditSelectedTole}
                  onClick={() =>
                    assignToleTurf(
                      selectedTole.id,
                      turfNameInput || selectedTole.turfTeamName,
                      turfSizeInput
                    )
                  }
                  className="w-full py-2 rounded bg-[#19232f] hover:bg-[#101720] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5 inline mr-1.5" /> {mt.saveTeamBtn}
                </button>
              </div>

              <div className="pt-2 border-t border-[#eceae3]">
                <p className="text-xs font-semibold text-[#181a1c] mb-1.5">{mt.wardPollingStations}</p>
                <div className="space-y-1.5">
                  {state.pollingStations
                    .filter((ps) => ps.wardId === selectedTole.wardId)
                    .map((ps) => (
                      <div
                        key={ps.id}
                        className="flex items-center justify-between text-xs bg-[#faf9f5] border border-[#e5e3dc] rounded px-2.5 py-1.5"
                      >
                        <span className="flex items-center gap-1.5 font-medium text-[#181a1c]">
                          <MapPin className="w-3.5 h-3.5 text-[#19232f]" />
                          {lang === 'ne' ? ps.nameNe : ps.nameEn}
                        </span>
                        <span className="text-[11px] font-mono text-[#666b70]">{ps.registeredVoters}</span>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
