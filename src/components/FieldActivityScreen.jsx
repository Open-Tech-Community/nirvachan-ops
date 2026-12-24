import React, { useState, useMemo } from 'react';
import { RefreshCw, Clock, CheckCircle2, AlertOctagon } from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';

export default function FieldActivityScreen() {
  const { state, t, activeRole, activeClock, recordVisit, syncOfflineQueue } = useCampaign();
  const lang = state.lang;

  const availableToles = useMemo(
    () =>
      activeRole.wardRestricted
        ? state.toles.filter((tl) => tl.wardId === activeRole.assignedWardId)
        : state.toles,
    [state.toles, activeRole]
  );

  const [selectedToleId, setSelectedToleId] = useState(availableToles[0]?.id || 'T301');
  const [houseLabel, setHouseLabel] = useState('');
  const [visitStatus, setVisitStatus] = useState('met');
  const [customTime, setCustomTime] = useState('');
  const [includeTraining, setIncludeTraining] = useState(false);

  const selectedTole = availableToles.find((tl) => tl.id === selectedToleId) || availableToles[0];

  const handleRecord = (e) => {
    e.preventDefault();
    if (!selectedTole) return;
    recordVisit({
      wardId: selectedTole.wardId,
      toleId: selectedTole.id,
      houseLabel,
      status: visitStatus,
      customTime: customTime || activeClock.time,
    });
    setHouseLabel('');
  };

  const hourlyBars = useMemo(() => {
    const hours = Array.from({ length: 15 }, (_, i) => i + 7);
    const baseline = { 7: 14, 8: 32, 9: 48, 10: 56, 11: 42, 12: 24, 13: 22, 14: 38, 15: 51, 16: 62, 17: 58, 18: 35, 19: 8, 20: 0, 21: 0 };
    const counts = Object.fromEntries(hours.map((h) => [h, baseline[h] || 0]));

    state.visits.forEach((v) => {
      if (!includeTraining && v.isTraining) return;
      if (activeRole.wardRestricted && v.wardId !== activeRole.assignedWardId) return;
      const h = Number(v.timestamp.slice(11, 13));
      if (counts[h] !== undefined) counts[h] += 1;
    });
    return hours.map((h) => ({ hour: h, count: counts[h], allowed: h >= 7 && h <= 18 }));
  }, [state.visits, includeTraining, activeRole]);

  const maxHourly = Math.max(10, ...hourlyBars.map((b) => b.count));

  const visibleVisits = state.visits.filter((v) => {
    if (!includeTraining && v.isTraining) return false;
    if (activeRole.wardRestricted && v.wardId !== activeRole.assignedWardId) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#eceae3] pb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#111315]">Log Door-to-Door Visit</h2>
              <p className="text-xs text-[#666b70]">Mark house status only (Met, Not Home, or Do Not Visit).</p>
            </div>
            {state.trainingMode && (
              <span className="px-2 py-0.5 rounded bg-[#fdf5e6] text-[#78490c] text-[11px] font-mono font-semibold">
                [TEST]
              </span>
            )}
          </div>

          <form onSubmit={handleRecord} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#2d3136] mb-1">Tole</label>
                <select
                  value={selectedTole?.id || ''}
                  onChange={(e) => setSelectedToleId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#d4d2c9] rounded bg-white"
                >
                  {availableToles.map((tl) => (
                    <option key={tl.id} value={tl.id}>
                      {tl.wardId} · {lang === 'ne' ? tl.nameNe : tl.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2d3136] mb-1">House / Gate Landmark</label>
                <input
                  type="text"
                  placeholder="e.g. NG-124 (Near Pipal Bot)"
                  value={houseLabel}
                  onChange={(e) => setHouseLabel(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#d4d2c9] rounded"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#2d3136] mb-1">Outcome</label>
              <div className="grid grid-cols-3 gap-2">
                {['met', 'not_home', 'do_not_visit'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setVisitStatus(st)}
                    className={`py-2 px-3 rounded text-xs font-semibold border cursor-pointer ${
                      visitStatus === st
                        ? st === 'met'
                          ? 'bg-[#155739] text-white border-[#155739]'
                          : st === 'not_home'
                          ? 'bg-[#9a5b13] text-white border-[#9a5b13]'
                          : 'bg-[#9e1b24] text-white border-[#9e1b24]'
                        : 'bg-white text-[#2d3136] border-[#d4d2c9]'
                    }`}
                  >
                    {t.visitStatuses[st]}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-[#2d3136] mb-1">Visit Time (7 AM–7 PM)</label>
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#767b80]" />
                  <input
                    type="time"
                    value={customTime || activeClock.time}
                    onChange={(e) => setCustomTime(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 text-xs border border-[#d4d2c9] rounded font-mono"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full py-2 px-4 rounded bg-[#19232f] hover:bg-[#101720] text-white text-xs font-semibold cursor-pointer"
              >
                {state.offlineMode ? 'Save to Device Queue' : 'Save Visit'}
              </button>
            </div>
          </form>
        </div>

        <div className="lg:col-span-6 bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#eceae3] pb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#111315]">Device Sync Queue</h2>
              <p className="text-xs text-[#666b70]">
                Holds offline visits for 3+ days; visits outside 7 AM–7 PM are rejected on sync.
              </p>
            </div>
            <button
              type="button"
              onClick={syncOfflineQueue}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#19232f] hover:bg-[#101720] text-white text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Sync ({state.offlineQueue.length})
            </button>
          </div>

          <div className="space-y-2 max-h-40 overflow-y-auto">
            {state.offlineQueue.length === 0 ? (
              <div className="p-3 rounded bg-[#edf5f0] text-xs text-[#155739] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> All field records synced.
              </div>
            ) : (
              state.offlineQueue.map((item) => (
                <div key={item.id} className="p-2.5 rounded bg-[#fdf5e6] border border-[#ebd7b0] text-xs flex justify-between">
                  <div>
                    <p className="font-semibold text-[#111315]">{item.houseLabel}</p>
                    <p className="text-[11px] font-mono text-[#666b70]">
                      {item.wardId}/{item.toleId} · {item.status} · {item.timestamp.replace('T', ' ')}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-[#78490c]">Waiting</span>
                </div>
              ))
            )}
          </div>

          {state.rejectedVisits.length > 0 && (
            <div className="pt-2 border-t border-[#eceae3] space-y-1.5">
              <p className="text-xs font-semibold text-[#9e1b24] flex items-center gap-1.5">
                <AlertOctagon className="w-3.5 h-3.5" /> Rejected at Sync
              </p>
              <div className="max-h-28 overflow-y-auto space-y-1.5">
                {state.rejectedVisits.map((rv) => (
                  <div key={rv.id} className="p-2 rounded bg-[#fdf2f2] border border-[#f2c4c4] text-[11px] text-[#82141c]">
                    <strong>{rv.houseLabel}</strong> ({rv.timestamp.replace('T', ' ')}) — {rv.rejectionReason}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="bg-white border border-[#e5e3dc] rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="text-sm font-semibold text-[#111315]">Visits by Hour (7 AM – 7 PM)</h3>
          <label className="inline-flex items-center gap-2 text-xs text-[#4a4f55] cursor-pointer">
            <input
              type="checkbox"
              checked={includeTraining}
              onChange={(e) => setIncludeTraining(e.target.checked)}
              className="rounded border-[#d4d2c9]"
            />
            Include [TEST] practice entries
          </label>
        </div>

        <div className="flex items-end gap-2 h-32 pt-4">
          {hourlyBars.map((b) => {
            const hPct = Math.round((b.count / maxHourly) * 100);
            return (
              <div key={b.hour} className="flex-1 flex flex-col items-center gap-1">
                <span className="text-[10px] font-mono text-[#666b70]">{b.count}</span>
                <div className="w-full bg-[#f4f3ef] rounded-t h-20 flex items-end overflow-hidden">
                  <div
                    className={`w-full rounded-t ${b.allowed ? 'bg-[#19232f]' : 'bg-[#9e1b24]'}`}
                    style={{ height: `${hPct}%` }}
                  />
                </div>
                <span className={`text-[10px] font-mono ${b.allowed ? 'text-[#666b70]' : 'text-[#9e1b24] font-semibold'}`}>
                  {b.hour}:00
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="bg-white border border-[#e5e3dc] rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-[#eceae3]">
          <h3 className="text-sm font-semibold text-[#111315]">Recent Visits ({visibleVisits.length})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#faf9f5] text-[#666b70] border-b border-[#e5e3dc]">
              <tr>
                <th className="px-4 py-2 font-medium">Landmark</th>
                <th className="px-4 py-2 font-medium">Location</th>
                <th className="px-4 py-2 font-medium">Outcome</th>
                <th className="px-4 py-2 font-medium">Volunteer</th>
                <th className="px-4 py-2 font-medium">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eceae3]">
              {visibleVisits.slice(0, 12).map((v) => (
                <tr key={v.id} className="hover:bg-[#faf9f5]">
                  <td className="px-4 py-2.5 font-semibold text-[#111315]">
                    {v.houseLabel}
                    {v.isTraining && <span className="ml-1.5 font-mono text-[10px] text-[#78490c]">[TEST]</span>}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[#666b70]">
                    {v.wardId} · {v.toleId}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                        v.status === 'met'
                          ? 'bg-[#edf5f0] text-[#155739]'
                          : v.status === 'not_home'
                          ? 'bg-[#fdf5e6] text-[#78490c]'
                          : 'bg-[#fdf2f2] text-[#82141c]'
                      }`}
                    >
                      {t.visitStatuses[v.status]}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-[#4a4f55]">{v.volunteerName}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-[#666b70]">{v.timestamp.replace('T', ' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
