import React, { useState, useEffect, useMemo } from 'react';
import { Plus, CheckCircle2, UserCheck, FileCheck2 } from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';

const BALLOT_POSITION_KEYS = [
  'mayor',
  'deputy',
  'wardChair',
  'woman',
  'dalitWoman',
  'open1',
  'open2',
];

export default function PollingDeskScreen() {
  const {
    state,
    t,
    updateStationReport,
    updateStationTallies,
    updateStationAgent,
    addIncident,
    updateIncidentStatus,
  } = useCampaign();
  const lang = state.lang;
  const pt = t.polling;

  const [selectedStationId, setSelectedStationId] = useState(state.pollingStations[0]?.id || 'PS1');
  const selectedStation =
    state.pollingStations.find((p) => p.id === selectedStationId) || state.pollingStations[0];

  const [turnoutInput, setTurnoutInput] = useState(String(selectedStation?.turnoutReported || 1000));
  const [statusInput, setStatusInput] = useState(selectedStation?.status || 'normal');
  const [tallyDraft, setTallyDraft] = useState(selectedStation?.counts || {});

  const [agentNameInput, setAgentNameInput] = useState(selectedStation?.agentName || '');
  const [agentPhoneInput, setAgentPhoneInput] = useState(selectedStation?.agentPhone || '');
  const [reliefAgentInput, setReliefAgentInput] = useState(selectedStation?.reliefAgentName || '');
  const [agentCheckedInput, setAgentCheckedInput] = useState(Boolean(selectedStation?.agentCheckedIn));
  const [muchulkaInput, setMuchulkaInput] = useState(Boolean(selectedStation?.muchulkaSigned));

  const [incStationId, setIncStationId] = useState(state.pollingStations[0]?.id || 'PS7');
  const [incSeverity, setIncSeverity] = useState('medium');
  const [incTitle, setIncTitle] = useState('');

  useEffect(() => {
    if (
      state.pollingStations.length > 0 &&
      !state.pollingStations.some((p) => p.id === incStationId)
    ) {
      setIncStationId(state.pollingStations[0].id);
    }
  }, [state.pollingStations, incStationId]);

  const [stationWardFilter, setStationWardFilter] = useState('ALL');
  const [stationStatusFilter, setStationStatusFilter] = useState('ALL');
  const [agentStatusFilter, setAgentStatusFilter] = useState('ALL');
  const [incSeverityFilter, setIncSeverityFilter] = useState('ALL');
  const [incStatusFilter, setIncStatusFilter] = useState('ALL');

  const visibleStations = useMemo(() => {
    return state.pollingStations.filter((ps) => {
      if (stationWardFilter !== 'ALL' && ps.wardId !== stationWardFilter) return false;
      if (stationStatusFilter !== 'ALL' && ps.status !== stationStatusFilter) return false;
      if (agentStatusFilter === 'checked' && !ps.agentCheckedIn) return false;
      if (agentStatusFilter === 'pending' && ps.agentCheckedIn) return false;
      return true;
    });
  }, [state.pollingStations, stationWardFilter, stationStatusFilter, agentStatusFilter]);

  const visibleIncidents = useMemo(() => {
    return state.incidents.filter((inc) => {
      if (stationWardFilter !== 'ALL' && inc.wardId !== stationWardFilter) return false;
      if (incSeverityFilter !== 'ALL' && inc.severity !== incSeverityFilter) return false;
      if (incStatusFilter !== 'ALL' && inc.status !== incStatusFilter) return false;
      return true;
    });
  }, [state.incidents, stationWardFilter, incSeverityFilter, incStatusFilter]);

  useEffect(() => {
    if (!selectedStation) return;
    setTurnoutInput(String(selectedStation.turnoutReported));
    setStatusInput(selectedStation.status);
    setTallyDraft(selectedStation.counts || {});
    setAgentNameInput(selectedStation.agentName || '');
    setAgentPhoneInput(selectedStation.agentPhone || '');
    setReliefAgentInput(selectedStation.reliefAgentName || '');
    setAgentCheckedInput(Boolean(selectedStation.agentCheckedIn));
    setMuchulkaInput(Boolean(selectedStation.muchulkaSigned));
  }, [selectedStationId, selectedStation]);

  const totalRegistered = state.pollingStations.reduce((s, p) => s + p.registeredVoters, 0);
  const totalTurnout = state.pollingStations.reduce((s, p) => s + p.turnoutReported, 0);
  const turnoutPct = totalRegistered > 0 ? Math.round((totalTurnout / totalRegistered) * 1000) / 10 : 0;

  const ballotTotals = state.pollingStations.reduce(
    (acc, ps) => {
      for (const k of BALLOT_POSITION_KEYS) {
        acc[k] += ps.counts?.[k] || 0;
      }
      return acc;
    },
    { mayor: 0, deputy: 0, wardChair: 0, woman: 0, dalitWoman: 0, open1: 0, open2: 0 }
  );

  const handleStationSelect = (id) => {
    setSelectedStationId(id);
  };

  const handleUpdateStation = (e) => {
    e.preventDefault();
    updateStationReport(selectedStationId, turnoutInput, statusInput);
  };

  const handleSaveTallies = (e) => {
    e.preventDefault();
    updateStationTallies(selectedStationId, tallyDraft);
  };

  const handleSaveAgent = (e) => {
    e.preventDefault();
    updateStationAgent(selectedStationId, {
      agentName: agentNameInput.trim(),
      agentPhone: agentPhoneInput.trim(),
      reliefAgentName: reliefAgentInput.trim(),
      agentCheckedIn: agentCheckedInput,
      muchulkaSigned: muchulkaInput,
    });
  };

  const handleAddIncident = (e) => {
    e.preventDefault();
    if (!incTitle.trim()) return;
    const st = state.pollingStations.find((p) => p.id === incStationId);
    addIncident({
      stationId: incStationId,
      wardId: st?.wardId || 'W1',
      severity: incSeverity,
      title: incTitle.trim(),
    });
    setIncTitle('');
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#e5e3dc] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#111315]">{pt.title}</h2>
          <p className="text-xs text-[#666b70]">{pt.subtitle}</p>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-[#666b70]">{pt.municipalTurnout}</p>
          <p className="text-xl font-semibold font-mono text-[#111315]">
            {turnoutPct}%{' '}
            <span className="text-xs font-normal text-[#666b70]">
              ({totalTurnout.toLocaleString()} / {totalRegistered.toLocaleString()})
            </span>
          </p>
        </div>
      </div>

      {/* 7-Position Ballot Summary Strip */}
      <div className="bg-white border border-[#e5e3dc] rounded-lg grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 divide-y sm:divide-y-0 sm:divide-x divide-[#eceae3] text-xs">
        {BALLOT_POSITION_KEYS.map((key) => (
          <div key={key} className="p-3">
            <p className="text-[11px] text-[#666b70] truncate">{pt.positions[key]}</p>
            <p className="text-base font-semibold font-mono text-[#111315] mt-0.5">
              {ballotTotals[key].toLocaleString()}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-5">
          {/* Stations & Booth Agents Table */}
          <div className="bg-white border border-[#e5e3dc] rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[#eceae3] flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#111315]">{pt.stationsTitle} ({visibleStations.length})</h3>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <select aria-label={t.common.ward} value={stationWardFilter} onChange={(e) => setStationWardFilter(e.target.value)} className="px-2 py-1 border border-[#d4d2c9] rounded bg-white">
                  <option value="ALL">{t.common.allWards}</option>
                  {state.wards.map((w) => <option key={w.id} value={w.id}>{w.id}</option>)}
                </select>
                <select aria-label={t.common.status} value={stationStatusFilter} onChange={(e) => setStationStatusFilter(e.target.value)} className="px-2 py-1 border border-[#d4d2c9] rounded bg-white">
                  <option value="ALL">{t.filters.allStationStatuses}</option>
                  <option value="normal">{pt.statusNormal}</option>
                  <option value="attention">{pt.statusAttention}</option>
                  <option value="incident">{pt.statusIncident}</option>
                </select>
                <select aria-label={pt.agentCol} value={agentStatusFilter} onChange={(e) => setAgentStatusFilter(e.target.value)} className="px-2 py-1 border border-[#d4d2c9] rounded bg-white">
                  <option value="ALL">{t.filters.allAgents}</option>
                  <option value="checked">{t.filters.checkedInOnly}</option>
                  <option value="pending">{t.filters.pendingAgentOnly}</option>
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#faf9f5] text-[#666b70] border-b border-[#e5e3dc]">
                  <tr>
                    <th className="px-3.5 py-2 font-medium">{pt.code}</th>
                    <th className="px-3.5 py-2 font-medium">{pt.station}</th>
                    <th className="px-3.5 py-2 font-medium">{pt.turnout}</th>
                    <th className="px-3.5 py-2 font-medium">{pt.mayorTally}</th>
                    <th className="px-3.5 py-2 font-medium">{pt.agentCol}</th>
                    <th className="px-3.5 py-2 font-medium">{t.common.status}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eceae3]">
                  {visibleStations.map((ps) => {
                    const pct = Math.round((ps.turnoutReported / ps.registeredVoters) * 100);
                    return (
                      <tr
                        key={ps.id}
                        onClick={() => handleStationSelect(ps.id)}
                        className={`cursor-pointer hover:bg-[#faf9f5] ${
                          selectedStationId === ps.id ? 'bg-[#f4f3ef]' : ''
                        }`}
                      >
                        <td className="px-3.5 py-2.5 font-mono font-semibold text-[#19232f]">{ps.code}</td>
                        <td className="px-3.5 py-2.5">
                          <div className="font-semibold text-[#111315]">
                            {lang === 'ne' ? ps.nameNe : ps.nameEn}
                          </div>
                          <div className="text-[11px] font-mono text-[#666b70]">{ps.wardId}</div>
                        </td>
                        <td className="px-3.5 py-2.5 font-mono">
                          {pct}% <span className="text-[#666b70]">({ps.turnoutReported})</span>
                        </td>
                        <td className="px-3.5 py-2.5 font-mono font-semibold">{ps.counts.mayor}</td>
                        <td className="px-3.5 py-2.5">
                          <div className="font-medium text-[#111315]">{ps.agentName || '—'}</div>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[10px]">
                            <span
                              className={`px-1.5 py-0.5 rounded font-medium ${
                                ps.agentCheckedIn
                                  ? 'bg-[#edf5f0] text-[#155739]'
                                  : 'bg-[#fdf5e6] text-[#78490c]'
                              }`}
                            >
                              {ps.agentCheckedIn ? pt.checkedIn : pt.pendingCheckIn}
                            </span>
                            {ps.muchulkaSigned && (
                              <span className="px-1.5 py-0.5 rounded bg-[#edf1f6] text-[#162a45] font-medium">
                                {pt.muchulkaBadge}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                              ps.status === 'normal'
                                ? 'bg-[#edf5f0] text-[#155739]'
                                : ps.status === 'attention'
                                ? 'bg-[#fdf5e6] text-[#78490c]'
                                : 'bg-[#fdf2f2] text-[#82141c]'
                            }`}
                          >
                            {ps.status === 'normal'
                              ? pt.statusNormal
                              : ps.status === 'attention'
                              ? pt.statusAttention
                              : pt.statusIncident}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* 7-Position Ballot Tally Entry */}
          <form onSubmit={handleSaveTallies} className="bg-white border border-[#e5e3dc] rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#eceae3] pb-2">
              <h3 className="text-xs font-semibold text-[#111315] uppercase tracking-wider">
                {pt.talliesTitle} · {selectedStation?.code}
              </h3>
              <span className="text-[11px] text-[#666b70]">
                {lang === 'ne' ? selectedStation?.nameNe : selectedStation?.nameEn}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              {BALLOT_POSITION_KEYS.map((key) => (
                <div key={key}>
                  <label className="block text-[11px] font-medium text-[#5b6168] mb-1">
                    {pt.positions[key]}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={tallyDraft[key] ?? 0}
                    onChange={(e) => setTallyDraft((prev) => ({ ...prev, [key]: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-[#d4d2c9] rounded font-mono"
                  />
                </div>
              ))}
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full py-1.5 px-3 rounded bg-[#156f4b] hover:bg-[#115a3c] text-white text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> {pt.saveTallies}
                </button>
              </div>
            </div>
          </form>
        </div>

        <div className="lg:col-span-5 space-y-4">
          {/* Turnout & Status */}
          <form onSubmit={handleUpdateStation} className="bg-white border border-[#e5e3dc] rounded-lg p-4 space-y-3">
            <h3 className="text-xs font-semibold text-[#111315] uppercase tracking-wider">
              {pt.updateTurnoutTitle}
            </h3>
            <select
              value={selectedStationId}
              onChange={(e) => handleStationSelect(e.target.value)}
              className="w-full px-2.5 py-2 text-xs border border-[#d4d2c9] rounded bg-white"
            >
              {state.pollingStations.map((ps) => (
                <option key={ps.id} value={ps.id}>
                  {ps.code} · {lang === 'ne' ? ps.nameNe : ps.nameEn}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min="0"
                value={turnoutInput}
                onChange={(e) => setTurnoutInput(e.target.value)}
                className="px-2.5 py-2 text-xs border border-[#d4d2c9] rounded font-mono"
              />
              <select
                value={statusInput}
                onChange={(e) => setStatusInput(e.target.value)}
                className="px-2.5 py-2 text-xs border border-[#d4d2c9] rounded bg-white"
              >
                <option value="normal">{pt.statusNormal}</option>
                <option value="attention">{pt.statusAttention}</option>
                <option value="incident">{pt.statusIncident}</option>
              </select>
            </div>
            <button type="submit" className="w-full py-2 rounded bg-[#19232f] text-white text-xs font-semibold cursor-pointer">
              {pt.saveTurnout}
            </button>
          </form>

          {/* Polling Agent & Muchulka */}
          <form onSubmit={handleSaveAgent} className="bg-white border border-[#e5e3dc] rounded-lg p-4 space-y-2.5 text-xs">
            <h3 className="text-xs font-semibold text-[#111315] uppercase tracking-wider">
              {pt.agentRosterTitle} · {selectedStation?.code}
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder={pt.agentNamePh}
                value={agentNameInput}
                onChange={(e) => setAgentNameInput(e.target.value)}
                className="px-2.5 py-1.5 border border-[#d4d2c9] rounded"
              />
              <input
                type="text"
                placeholder={pt.agentPhonePh}
                value={agentPhoneInput}
                onChange={(e) => setAgentPhoneInput(e.target.value)}
                className="px-2.5 py-1.5 border border-[#d4d2c9] rounded font-mono"
              />
            </div>
            <input
              type="text"
              placeholder={pt.reliefAgentPh}
              value={reliefAgentInput}
              onChange={(e) => setReliefAgentInput(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-[#d4d2c9] rounded"
            />
            <div className="flex flex-wrap gap-3 pt-1">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={agentCheckedInput}
                  onChange={(e) => setAgentCheckedInput(e.target.checked)}
                  className="rounded border-[#d4d2c9]"
                />
                <UserCheck className="w-3.5 h-3.5 text-[#155739]" /> {pt.agentCheckedLabel}
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={muchulkaInput}
                  onChange={(e) => setMuchulkaInput(e.target.checked)}
                  className="rounded border-[#d4d2c9]"
                />
                <FileCheck2 className="w-3.5 h-3.5 text-[#162a45]" /> {pt.muchulkaLabel}
              </label>
            </div>
            <button type="submit" className="w-full py-2 rounded border border-[#d4d2c9] bg-[#faf9f5] hover:bg-[#f0eee6] font-semibold cursor-pointer">
              {pt.saveAgentBtn}
            </button>
          </form>

          {/* Station Incidents */}
          <div className="bg-white border border-[#e5e3dc] rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#111315]">
                {pt.incidentsTitle} ({visibleIncidents.filter((i) => i.status !== 'resolved').length} {pt.openSuffix})
              </h3>
              <div className="flex items-center gap-1.5 text-[11px]">
                <select aria-label="Incident severity filter" value={incSeverityFilter} onChange={(e) => setIncSeverityFilter(e.target.value)} className="px-2 py-1 border border-[#d4d2c9] rounded bg-white">
                  <option value="ALL">{t.filters.allSeverities}</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
                <select aria-label="Incident status filter" value={incStatusFilter} onChange={(e) => setIncStatusFilter(e.target.value)} className="px-2 py-1 border border-[#d4d2c9] rounded bg-white">
                  <option value="ALL">{t.filters.allIncidentStatuses}</option>
                  <option value="open">{pt.incStatusOpen}</option>
                  <option value="dispatched">{pt.incStatusDispatched}</option>
                  <option value="resolved">{pt.incStatusResolved}</option>
                </select>
              </div>
            </div>
            <form onSubmit={handleAddIncident} className="space-y-2 pb-2 border-b border-[#eceae3]">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={incStationId}
                  onChange={(e) => setIncStationId(e.target.value)}
                  className="px-2 py-1.5 text-xs border border-[#d4d2c9] rounded bg-white"
                >
                  {state.pollingStations.map((ps) => (
                    <option key={ps.id} value={ps.id}>
                      {ps.code} ({ps.wardId})
                    </option>
                  ))}
                </select>
                <select
                  value={incSeverity}
                  onChange={(e) => setIncSeverity(e.target.value)}
                  className="px-2 py-1.5 text-xs border border-[#d4d2c9] rounded bg-white"
                >
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  placeholder={pt.incidentPh}
                  value={incTitle}
                  onChange={(e) => setIncTitle(e.target.value)}
                  className="flex-1 px-2.5 py-1.5 text-xs border border-[#d4d2c9] rounded"
                />
                <button type="submit" className="px-2.5 py-1.5 rounded bg-[#9e1b24] text-white text-xs cursor-pointer">
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </form>

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {visibleIncidents.map((inc) => (
                <div key={inc.id} className="bg-[#faf9f5] border border-[#e5e3dc] rounded p-2.5 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-[#111315]">
                      {inc.stationId} · {inc.time}
                    </span>
                    <select
                      aria-label="Incident status"
                      value={inc.status}
                      onChange={(e) => updateIncidentStatus(inc.id, e.target.value)}
                      className="px-2 py-0.5 rounded text-[11px] border border-[#d4d2c9] bg-white"
                    >
                      <option value="open">{pt.incStatusOpen}</option>
                      <option value="dispatched">{pt.incStatusDispatched}</option>
                      <option value="resolved">{pt.incStatusResolved}</option>
                    </select>
                  </div>
                  <p className="text-[#2d3136]">{inc.title}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
