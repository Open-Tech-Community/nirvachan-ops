import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';

export default function PollingDeskScreen() {
  const { state, updateStationReport, addIncident, updateIncidentStatus } = useCampaign();
  const lang = state.lang;

  const [selectedStationId, setSelectedStationId] = useState(state.pollingStations[0]?.id || 'PS1');
  const [turnoutInput, setTurnoutInput] = useState(String(state.pollingStations[0]?.turnoutReported || 1000));
  const [statusInput, setStatusInput] = useState(state.pollingStations[0]?.status || 'normal');

  const [incStationId, setIncStationId] = useState('PS7');
  const [incSeverity, setIncSeverity] = useState('medium');
  const [incTitle, setIncTitle] = useState('');

  const totalRegistered = state.pollingStations.reduce((s, p) => s + p.registeredVoters, 0);
  const totalTurnout = state.pollingStations.reduce((s, p) => s + p.turnoutReported, 0);
  const turnoutPct = totalRegistered > 0 ? Math.round((totalTurnout / totalRegistered) * 1000) / 10 : 0;

  const ballotTotals = state.pollingStations.reduce(
    (acc, ps) => {
      acc.mayor += ps.counts.mayor;
      acc.deputy += ps.counts.deputy;
      acc.wardChair += ps.counts.wardChair;
      acc.woman += ps.counts.woman;
      acc.dalitWoman += ps.counts.dalitWoman;
      acc.open1 += ps.counts.open1;
      acc.open2 += ps.counts.open2;
      return acc;
    },
    { mayor: 0, deputy: 0, wardChair: 0, woman: 0, dalitWoman: 0, open1: 0, open2: 0 }
  );

  const handleStationSelect = (id) => {
    setSelectedStationId(id);
    const st = state.pollingStations.find((p) => p.id === id);
    if (st) {
      setTurnoutInput(String(st.turnoutReported));
      setStatusInput(st.status);
    }
  };

  const handleUpdateStation = (e) => {
    e.preventDefault();
    updateStationReport(selectedStationId, turnoutInput, statusInput);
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
          <h2 className="text-sm font-semibold text-[#111315]">Polling Station Turnout & Agent Reports</h2>
          <p className="text-xs text-[#666b70]">
            Station totals and incidents entered outside stations. Never record individual voters.
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-[#666b70]">Reported Municipal Turnout</p>
          <p className="text-xl font-semibold font-mono text-[#111315]">
            {turnoutPct}% <span className="text-xs font-normal text-[#666b70]">({totalTurnout.toLocaleString()} / {totalRegistered.toLocaleString()})</span>
          </p>
        </div>
      </div>

      <div className="bg-white border border-[#e5e3dc] rounded-lg grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 divide-y sm:divide-y-0 sm:divide-x divide-[#eceae3] text-xs">
        {[
          ['Mayor', ballotTotals.mayor],
          ['Deputy Mayor', ballotTotals.deputy],
          ['Ward Chair', ballotTotals.wardChair],
          ['Woman Member', ballotTotals.woman],
          ['Dalit Woman', ballotTotals.dalitWoman],
          ['Open Member 1', ballotTotals.open1],
          ['Open Member 2', ballotTotals.open2],
        ].map(([label, val]) => (
          <div key={label} className="p-3">
            <p className="text-[11px] text-[#666b70] truncate">{label}</p>
            <p className="text-base font-semibold font-mono text-[#111315] mt-0.5">{val.toLocaleString()}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white border border-[#e5e3dc] rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-[#eceae3]">
            <h3 className="text-sm font-semibold text-[#111315]">Polling Stations</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#faf9f5] text-[#666b70] border-b border-[#e5e3dc]">
                <tr>
                  <th className="px-4 py-2 font-medium">Code</th>
                  <th className="px-4 py-2 font-medium">Station</th>
                  <th className="px-4 py-2 font-medium">Ward</th>
                  <th className="px-4 py-2 font-medium">Turnout</th>
                  <th className="px-4 py-2 font-medium">Mayor Tally</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eceae3]">
                {state.pollingStations.map((ps) => {
                  const pct = Math.round((ps.turnoutReported / ps.registeredVoters) * 100);
                  return (
                    <tr
                      key={ps.id}
                      onClick={() => handleStationSelect(ps.id)}
                      className={`cursor-pointer hover:bg-[#faf9f5] ${selectedStationId === ps.id ? 'bg-[#f4f3ef]' : ''}`}
                    >
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#19232f]">{ps.code}</td>
                      <td className="px-4 py-2.5 font-semibold text-[#111315]">{lang === 'ne' ? ps.nameNe : ps.nameEn}</td>
                      <td className="px-4 py-2.5 font-mono text-[#666b70]">{ps.wardId}</td>
                      <td className="px-4 py-2.5 font-mono">{pct}% ({ps.turnoutReported}/{ps.registeredVoters})</td>
                      <td className="px-4 py-2.5 font-mono font-semibold">{ps.counts.mayor}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                            ps.status === 'normal'
                              ? 'bg-[#edf5f0] text-[#155739]'
                              : ps.status === 'attention'
                              ? 'bg-[#fdf5e6] text-[#78490c]'
                              : 'bg-[#fdf2f2] text-[#82141c]'
                          }`}
                        >
                          {ps.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-4 space-y-4">
          <form onSubmit={handleUpdateStation} className="bg-white border border-[#e5e3dc] rounded-lg p-4 space-y-3">
            <h3 className="text-xs font-semibold text-[#111315] uppercase tracking-wider">Update Station Turnout</h3>
            <select value={selectedStationId} onChange={(e) => handleStationSelect(e.target.value)} className="w-full px-2.5 py-2 text-xs border border-[#d4d2c9] rounded bg-white">
              {state.pollingStations.map((ps) => (
                <option key={ps.id} value={ps.id}>{ps.code} · {lang === 'ne' ? ps.nameNe : ps.nameEn}</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min="0" value={turnoutInput} onChange={(e) => setTurnoutInput(e.target.value)} className="px-2.5 py-2 text-xs border border-[#d4d2c9] rounded font-mono" />
              <select value={statusInput} onChange={(e) => setStatusInput(e.target.value)} className="px-2.5 py-2 text-xs border border-[#d4d2c9] rounded bg-white">
                <option value="normal">Normal</option>
                <option value="attention">Needs Attention</option>
                <option value="incident">Active Incident</option>
              </select>
            </div>
            <button type="submit" className="w-full py-2 rounded bg-[#19232f] text-white text-xs font-semibold cursor-pointer">
              Save Turnout
            </button>
          </form>

          <div className="bg-white border border-[#e5e3dc] rounded-lg p-4 space-y-3">
            <h3 className="text-sm font-semibold text-[#111315]">
              Station Incidents ({state.incidents.filter((i) => i.status !== 'resolved').length} Open)
            </h3>
            <form onSubmit={handleAddIncident} className="space-y-2 pb-2 border-b border-[#eceae3]">
              <div className="grid grid-cols-2 gap-2">
                <select value={incStationId} onChange={(e) => setIncStationId(e.target.value)} className="px-2 py-1.5 text-xs border border-[#d4d2c9] rounded bg-white">
                  {state.pollingStations.map((ps) => <option key={ps.id} value={ps.id}>{ps.code} ({ps.wardId})</option>)}
                </select>
                <select value={incSeverity} onChange={(e) => setIncSeverity(e.target.value)} className="px-2 py-1.5 text-xs border border-[#d4d2c9] rounded bg-white">
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
              <div className="flex gap-2">
                <input type="text" required placeholder="Report incident outside station..." value={incTitle} onChange={(e) => setIncTitle(e.target.value)} className="flex-1 px-2.5 py-1.5 text-xs border border-[#d4d2c9] rounded" />
                <button type="submit" className="px-2.5 py-1.5 rounded bg-[#9e1b24] text-white text-xs cursor-pointer">
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </form>

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {state.incidents.map((inc) => (
                <div key={inc.id} className="bg-[#faf9f5] border border-[#e5e3dc] rounded p-2.5 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-[#111315]">{inc.stationId} · {inc.time}</span>
                    <select
                      aria-label="Incident status"
                      value={inc.status}
                      onChange={(e) => updateIncidentStatus(inc.id, e.target.value)}
                      className="px-2 py-0.5 rounded text-[11px] border border-[#d4d2c9] bg-white"
                    >
                      <option value="open">Open</option>
                      <option value="dispatched">Observer Sent</option>
                      <option value="resolved">Resolved</option>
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
