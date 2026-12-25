import React, { useState } from 'react';
import { UserX, UserCheck, Trash2, DatabaseBackup, Plus, Upload } from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';
import { LEVEL_LIMIT_PRESETS } from '../data/demoData';

export default function AdminSetupScreen() {
  const {
    state,
    updateCampaignConfig,
    addWardOrTole,
    importVoterRollCsv,
    importGeoJsonToles,
    addVolunteer,
    toggleVolunteerStatus,
    executePostResultsErasure,
    triggerManualBackup,
  } = useCampaign();

  const lang = state.lang;

  const [localLevelType, setLocalLevelType] = useState(state.config.localLevelType);
  const [localLevelNameEn, setLocalLevelNameEn] = useState(state.config.localLevelNameEn);
  const [partyNameOptional, setPartyNameOptional] = useState(state.config.partyNameOptional);
  const [mayorLimit, setMayorLimit] = useState(String(state.config.mayorLimit));
  const [wardLimit, setWardLimit] = useState(String(state.config.wardLimit));

  const [newToleWard, setNewToleWard] = useState('W1');
  const [newToleName, setNewToleName] = useState('');
  const [newToleHH, setNewToleHH] = useState('160');
  const [newToleLat, setNewToleLat] = useState('');
  const [newToleLng, setNewToleLng] = useState('');
  const [replaceGeoJson, setReplaceGeoJson] = useState(false);

  const [volName, setVolName] = useState('');
  const [volPhone, setVolPhone] = useState('');
  const [volWard, setVolWard] = useState('W3');
  const [volTurf, setVolTurf] = useState('Turf A');

  const handleLevelChange = (type) => {
    setLocalLevelType(type);
    const preset = LEVEL_LIMIT_PRESETS[type];
    if (preset) {
      setMayorLimit(String(preset.mayorLimit));
      setWardLimit(String(preset.wardLimit));
    }
  };

  const handleSaveSetup = (e) => {
    e.preventDefault();
    updateCampaignConfig({
      localLevelType,
      localLevelNameEn,
      partyNameOptional,
      mayorLimit: Number(mayorLimit),
      wardLimit: Number(wardLimit),
    });
  };

  const handleAddTole = (e) => {
    e.preventDefault();
    if (!newToleName.trim()) return;
    addWardOrTole({
      wardId: newToleWard,
      nameEn: newToleName.trim(),
      householdsEst: Number(newToleHH),
      lat: newToleLat.trim() || undefined,
      lng: newToleLng.trim() || undefined,
    });
    setNewToleName('');
    setNewToleLat('');
    setNewToleLng('');
  };

  const handleVoterCsvUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    importVoterRollCsv(text);
    e.target.value = '';
  };

  const handleGeoJsonUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    importGeoJsonToles(text, { replaceExisting: replaceGeoJson });
    e.target.value = '';
  };

  const handleAddVolunteer = (e) => {
    e.preventDefault();
    if (!volName.trim() || !volPhone.trim()) return;
    addVolunteer({ name: volName.trim(), phone: volPhone.trim(), wardId: volWard, turfName: volTurf.trim() });
    setVolName('');
    setVolPhone('');
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#111315] border-b border-[#eceae3] pb-2.5">
            Local Level & Spending Limits
          </h2>
          <form onSubmit={handleSaveSetup} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-[#2d3136] mb-1">Local Level Tier</label>
                <select value={localLevelType} onChange={(e) => handleLevelChange(e.target.value)} className="w-full px-2.5 py-2 border border-[#d4d2c9] rounded bg-white">
                  {Object.entries(LEVEL_LIMIT_PRESETS).map(([k, v]) => (
                    <option key={k} value={k}>{lang === 'ne' ? v.labelNe : v.labelEn}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#2d3136] mb-1">Municipality Name</label>
                <input type="text" value={localLevelNameEn} onChange={(e) => setLocalLevelNameEn(e.target.value)} className="w-full px-2.5 py-2 border border-[#d4d2c9] rounded" />
              </div>
            </div>

            <div>
              <label className="block font-medium text-[#2d3136] mb-1">Slate / Party Name (Optional)</label>
              <input type="text" value={partyNameOptional} onChange={(e) => setPartyNameOptional(e.target.value)} className="w-full px-2.5 py-2 border border-[#d4d2c9] rounded" />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-[#2d3136] mb-1">Mayor Ceiling (NPR)</label>
                <input type="number" value={mayorLimit} onChange={(e) => setMayorLimit(e.target.value)} className="w-full px-2.5 py-2 border border-[#d4d2c9] rounded font-mono" />
              </div>
              <div>
                <label className="block font-medium text-[#2d3136] mb-1">Ward Chair Ceiling (NPR)</label>
                <input type="number" value={wardLimit} onChange={(e) => setWardLimit(e.target.value)} className="w-full px-2.5 py-2 border border-[#d4d2c9] rounded font-mono" />
              </div>
            </div>

            <button type="submit" className="px-4 py-2 rounded bg-[#19232f] text-white font-semibold cursor-pointer">
              Save Setup
            </button>
          </form>

          <form onSubmit={handleAddTole} className="pt-3 border-t border-[#eceae3] space-y-2 text-xs">
            <p className="font-semibold text-[#111315]">Add Tole to Ward Map</p>
            <div className="grid grid-cols-3 gap-2">
              <select value={newToleWard} onChange={(e) => setNewToleWard(e.target.value)} className="px-2 py-1.5 border border-[#d4d2c9] rounded bg-white">
                {state.wards.map((w) => <option key={w.id} value={w.id}>{w.id}</option>)}
              </select>
              <input type="text" required placeholder="Tole Name" value={newToleName} onChange={(e) => setNewToleName(e.target.value)} className="px-2.5 py-1.5 border border-[#d4d2c9] rounded" />
              <input type="number" min="10" placeholder="Est. HH" value={newToleHH} onChange={(e) => setNewToleHH(e.target.value)} className="px-2.5 py-1.5 border border-[#d4d2c9] rounded font-mono" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" step="0.0001" placeholder="Lat (optional, e.g. 27.674)" value={newToleLat} onChange={(e) => setNewToleLat(e.target.value)} className="px-2.5 py-1.5 border border-[#d4d2c9] rounded font-mono" />
              <input type="number" step="0.0001" placeholder="Lng (optional, e.g. 85.276)" value={newToleLng} onChange={(e) => setNewToleLng(e.target.value)} className="px-2.5 py-1.5 border border-[#d4d2c9] rounded font-mono" />
            </div>
            <button type="submit" className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-[#d4d2c9] bg-[#faf9f5] font-semibold cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Add Tole
            </button>
          </form>

          <div className="pt-3 border-t border-[#eceae3] space-y-2.5 text-xs">
            <p className="font-semibold text-[#111315]">Bulk Import (GeoJSON Boundaries & Voter Roll CSV)</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="p-2.5 rounded bg-[#faf9f5] border border-[#e5e3dc] space-y-1.5">
                <p className="font-medium text-[#181a1c]">Import GeoJSON Toles</p>
                <p className="text-[11px] text-[#666b70]">
                  Polygon FeatureCollection (<code className="font-mono">nameEn, wardId, householdsEst</code>)
                </p>
                <label className="flex items-center gap-1.5 text-[11px] text-[#4a4f55] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={replaceGeoJson}
                    onChange={(e) => setReplaceGeoJson(e.target.checked)}
                    className="rounded"
                  />
                  Replace existing map toles
                </label>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#d4d2c9] bg-white hover:bg-[#f4f3ef] font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" /> Upload .geojson
                  <input type="file" accept=".geojson,.json,application/geo+json,application/json" onChange={handleGeoJsonUpload} className="hidden" />
                </label>
              </div>

              <div className="p-2.5 rounded bg-[#faf9f5] border border-[#e5e3dc] space-y-1.5">
                <p className="font-medium text-[#181a1c]">Import Voter Roll CSV</p>
                <p className="text-[11px] text-[#666b70]">
                  Only <code className="font-mono">name, voterNumber, wardId, pollingStationId</code> kept; PII columns stripped.
                </p>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#d4d2c9] bg-white hover:bg-[#f4f3ef] font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" /> Upload .csv
                  <input type="file" accept=".csv,text/csv" onChange={handleVoterCsvUpload} className="hidden" />
                </label>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#111315] border-b border-[#eceae3] pb-2.5">
            Security, Backups & Post-Election Data Erasure
          </h2>

          <div className="bg-[#faf9f5] border border-[#e5e3dc] rounded p-3 text-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[#181a1c]">Require 2FA for Managers & Finance</span>
              <button
                type="button"
                onClick={() => updateCampaignConfig({ twoFactorEnforced: !state.config.twoFactorEnforced })}
                className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                  state.config.twoFactorEnforced ? 'bg-[#edf5f0] text-[#155739]' : 'bg-[#fdf2f2] text-[#82141c]'
                }`}
              >
                {state.config.twoFactorEnforced ? 'Enforced' : 'Optional'}
              </button>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-[#181a1c]">Encrypted Backup Snapshot</p>
                <p className="text-[11px] font-mono text-[#666b70]">Last: {state.config.lastBackupAt}</p>
              </div>
              <button type="button" onClick={triggerManualBackup} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#19232f] text-white font-semibold cursor-pointer">
                <DatabaseBackup className="w-3.5 h-3.5" /> Back Up Now
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#111315]">Pending Device Wipes ({state.pendingDeviceWipes.length})</p>
            {state.pendingDeviceWipes.length === 0 ? (
              <p className="text-xs text-[#666b70]">No pending device wipes.</p>
            ) : (
              state.pendingDeviceWipes.map((w) => (
                <div key={w.id} className="px-2.5 py-1.5 rounded bg-[#fdf5e6] border border-[#ebd7b0] text-[11px] text-[#78490c] flex justify-between">
                  <span>{w.target}</span>
                  <span className="font-mono">{w.queuedAt}</span>
                </div>
              ))
            )}
          </div>

          <div className="p-3.5 rounded bg-[#fdf2f2] border border-[#f2c4c4] space-y-2 text-xs">
            <p className="font-semibold text-[#82141c]">30-Day Post-Results Data Erasure</p>
            <p className="text-[#4a4f55]">
              Erases voter roll ({state.voters.length}), household visits ({state.visits.length}), and resident callbacks ({state.followUps.length}), while retaining statutory finance ledgers.
            </p>
            <button type="button" onClick={executePostResultsErasure} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#9e1b24] text-white font-semibold cursor-pointer">
              <Trash2 className="w-3.5 h-3.5" /> Erase Post-Results Personal Data
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-4">
        <div className="border-b border-[#eceae3] pb-2.5">
          <h2 className="text-sm font-semibold text-[#111315]">Field Team & Remote Sign-Out</h2>
          <p className="text-xs text-[#666b70]">Deactivating a volunteer signs them out and wipes local data on next sync.</p>
        </div>

        <form onSubmit={handleAddVolunteer} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs">
          <input type="text" required placeholder="Full Name" value={volName} onChange={(e) => setVolName(e.target.value)} className="px-2.5 py-2 border border-[#d4d2c9] rounded" />
          <input type="text" required placeholder="Phone (9841-...)" value={volPhone} onChange={(e) => setVolPhone(e.target.value)} className="px-2.5 py-2 border border-[#d4d2c9] rounded font-mono" />
          <select value={volWard} onChange={(e) => setVolWard(e.target.value)} className="px-2.5 py-2 border border-[#d4d2c9] rounded bg-white">
            {state.wards.map((w) => <option key={w.id} value={w.id}>{w.id}</option>)}
          </select>
          <input type="text" placeholder="Turf" value={volTurf} onChange={(e) => setVolTurf(e.target.value)} className="px-2.5 py-2 border border-[#d4d2c9] rounded" />
          <button type="submit" className="px-3 py-2 rounded bg-[#19232f] text-white font-semibold cursor-pointer">Add Volunteer</button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#faf9f5] text-[#666b70] border-b border-[#e5e3dc]">
              <tr>
                <th className="px-4 py-2 font-medium">Name & Phone</th>
                <th className="px-4 py-2 font-medium">Ward / Turf</th>
                <th className="px-4 py-2 font-medium">Last Sync</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eceae3]">
              {state.volunteers.map((v) => (
                <tr key={v.id} className="hover:bg-[#faf9f5]">
                  <td className="px-4 py-2">
                    <div className="font-semibold text-[#111315]">{v.name}</div>
                    <div className="text-[11px] font-mono text-[#666b70]">{v.phone}</div>
                  </td>
                  <td className="px-4 py-2">{v.wardId} · {v.turfName}</td>
                  <td className="px-4 py-2 font-mono text-[11px] text-[#666b70]">{v.lastSync}</td>
                  <td className="px-4 py-2">
                    {v.status === 'active' ? (
                      <span className="px-2 py-0.5 rounded bg-[#edf5f0] text-[#155739] text-[11px] font-medium">Active</span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-[#fdf2f2] text-[#82141c] text-[11px] font-medium">
                        Deactivated {v.devicePendingWipe ? '· Wipe Queued' : '· Wiped'}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => toggleVolunteerStatus(v.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        v.status === 'active'
                          ? 'bg-[#fdf2f2] text-[#82141c] border border-[#f2c4c4]'
                          : 'bg-[#edf5f0] text-[#155739] border border-[#c6dfd0]'
                      }`}
                    >
                      {v.status === 'active' ? <><UserX className="w-3.5 h-3.5" /> Deactivate</> : <><UserCheck className="w-3.5 h-3.5" /> Reactivate</>}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white border border-[#e5e3dc] rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-[#eceae3]">
          <h3 className="text-sm font-semibold text-[#111315]">Activity & Export Audit Log ({state.auditLogs.length})</h3>
        </div>
        <div className="overflow-x-auto max-h-60 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#faf9f5] text-[#666b70] border-b border-[#e5e3dc] sticky top-0">
              <tr>
                <th className="px-4 py-2 font-medium">Time</th>
                <th className="px-4 py-2 font-medium">User</th>
                <th className="px-4 py-2 font-medium">Action</th>
                <th className="px-4 py-2 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eceae3]">
              {state.auditLogs.map((a) => (
                <tr key={a.id} className="hover:bg-[#faf9f5]">
                  <td className="px-4 py-2 font-mono text-[11px] text-[#666b70]">{a.time}</td>
                  <td className="px-4 py-2 font-medium text-[#111315]">{a.user}</td>
                  <td className="px-4 py-2 font-mono text-[11px] text-[#19232f]">{a.action}</td>
                  <td className="px-4 py-2 text-[#4a4f55]">{a.record}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
