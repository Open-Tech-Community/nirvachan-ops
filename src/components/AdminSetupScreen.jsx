import React, { useState, useMemo } from 'react';
import { UserX, UserCheck, Trash2, DatabaseBackup, Plus, Upload, Search } from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';
import { LEVEL_LIMIT_PRESETS } from '../data/demoData';

export default function AdminSetupScreen() {
  const {
    state,
    t,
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
  const at = t.admin;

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

  const [teamWardFilter, setTeamWardFilter] = useState('ALL');
  const [teamStatusFilter, setTeamStatusFilter] = useState('ALL');
  const [teamQuery, setTeamQuery] = useState('');
  const [auditQuery, setAuditQuery] = useState('');

  const filteredVolunteers = useMemo(() => {
    return state.volunteers.filter((v) => {
      if (teamWardFilter !== 'ALL' && v.wardId !== teamWardFilter) return false;
      if (teamStatusFilter !== 'ALL' && v.status !== teamStatusFilter) return false;
      if (teamQuery.trim()) {
        const q = teamQuery.trim().toLowerCase();
        if (
          !v.name.toLowerCase().includes(q) &&
          !v.phone.toLowerCase().includes(q) &&
          !v.turfName.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [state.volunteers, teamWardFilter, teamStatusFilter, teamQuery]);

  const filteredAuditLogs = useMemo(() => {
    if (!auditQuery.trim()) return state.auditLogs;
    const q = auditQuery.trim().toLowerCase();
    return state.auditLogs.filter(
      (a) =>
        a.user.toLowerCase().includes(q) ||
        a.action.toLowerCase().includes(q) ||
        a.record.toLowerCase().includes(q)
    );
  }, [state.auditLogs, auditQuery]);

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
            {at.setupTitle}
          </h2>
          <form onSubmit={handleSaveSetup} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-[#2d3136] mb-1">{at.tierLabel}</label>
                <select value={localLevelType} onChange={(e) => handleLevelChange(e.target.value)} className="w-full px-2.5 py-2 border border-[#d4d2c9] rounded bg-white">
                  {Object.entries(LEVEL_LIMIT_PRESETS).map(([k, v]) => (
                    <option key={k} value={k}>{lang === 'ne' ? v.labelNe : v.labelEn}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#2d3136] mb-1">{at.municipalityLabel}</label>
                <input type="text" value={localLevelNameEn} onChange={(e) => setLocalLevelNameEn(e.target.value)} className="w-full px-2.5 py-2 border border-[#d4d2c9] rounded" />
              </div>
            </div>

            <div>
              <label className="block font-medium text-[#2d3136] mb-1">{at.slateLabel}</label>
              <input type="text" value={partyNameOptional} onChange={(e) => setPartyNameOptional(e.target.value)} className="w-full px-2.5 py-2 border border-[#d4d2c9] rounded" />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-[#2d3136] mb-1">{at.mayorCeilingLabel}</label>
                <input type="number" value={mayorLimit} onChange={(e) => setMayorLimit(e.target.value)} className="w-full px-2.5 py-2 border border-[#d4d2c9] rounded font-mono" />
              </div>
              <div>
                <label className="block font-medium text-[#2d3136] mb-1">{at.wardCeilingLabel}</label>
                <input type="number" value={wardLimit} onChange={(e) => setWardLimit(e.target.value)} className="w-full px-2.5 py-2 border border-[#d4d2c9] rounded font-mono" />
              </div>
            </div>

            <button type="submit" className="px-4 py-2 rounded bg-[#19232f] text-white font-semibold cursor-pointer">
              {at.saveSetup}
            </button>
          </form>

          <form onSubmit={handleAddTole} className="pt-3 border-t border-[#eceae3] space-y-2 text-xs">
            <p className="font-semibold text-[#111315]">{at.addToleTitle}</p>
            <div className="grid grid-cols-3 gap-2">
              <select value={newToleWard} onChange={(e) => setNewToleWard(e.target.value)} className="px-2 py-1.5 border border-[#d4d2c9] rounded bg-white">
                {state.wards.map((w) => <option key={w.id} value={w.id}>{w.id}</option>)}
              </select>
              <input type="text" required placeholder={at.toleNamePh} value={newToleName} onChange={(e) => setNewToleName(e.target.value)} className="px-2.5 py-1.5 border border-[#d4d2c9] rounded" />
              <input type="number" min="10" placeholder={at.estHhPh} value={newToleHH} onChange={(e) => setNewToleHH(e.target.value)} className="px-2.5 py-1.5 border border-[#d4d2c9] rounded font-mono" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" step="0.0001" placeholder={at.latPh} value={newToleLat} onChange={(e) => setNewToleLat(e.target.value)} className="px-2.5 py-1.5 border border-[#d4d2c9] rounded font-mono" />
              <input type="number" step="0.0001" placeholder={at.lngPh} value={newToleLng} onChange={(e) => setNewToleLng(e.target.value)} className="px-2.5 py-1.5 border border-[#d4d2c9] rounded font-mono" />
            </div>
            <button type="submit" className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-[#d4d2c9] bg-[#faf9f5] font-semibold cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> {at.addToleBtn}
            </button>
          </form>

          <div className="pt-3 border-t border-[#eceae3] space-y-2.5 text-xs">
            <p className="font-semibold text-[#111315]">{at.bulkImportTitle}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="p-2.5 rounded bg-[#faf9f5] border border-[#e5e3dc] space-y-1.5">
                <p className="font-medium text-[#181a1c]">{at.importGeoTitle}</p>
                <p className="text-[11px] text-[#666b70]">{at.importGeoHint}</p>
                <label className="flex items-center gap-1.5 text-[11px] text-[#4a4f55] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={replaceGeoJson}
                    onChange={(e) => setReplaceGeoJson(e.target.checked)}
                    className="rounded"
                  />
                  {at.replaceExistingGeo}
                </label>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#d4d2c9] bg-white hover:bg-[#f4f3ef] font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" /> {at.uploadGeoBtn}
                  <input type="file" accept=".geojson,.json,application/geo+json,application/json" onChange={handleGeoJsonUpload} className="hidden" />
                </label>
              </div>

              <div className="p-2.5 rounded bg-[#faf9f5] border border-[#e5e3dc] space-y-1.5">
                <p className="font-medium text-[#181a1c]">{at.importVoterTitle}</p>
                <p className="text-[11px] text-[#666b70]">{at.importVoterHint}</p>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#d4d2c9] bg-white hover:bg-[#f4f3ef] font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" /> {at.uploadCsvBtn}
                  <input type="file" accept=".csv,text/csv" onChange={handleVoterCsvUpload} className="hidden" />
                </label>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#111315] border-b border-[#eceae3] pb-2.5">
            {at.securityTitle}
          </h2>

          <div className="bg-[#faf9f5] border border-[#e5e3dc] rounded p-3 text-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[#181a1c]">{at.require2fa}</span>
              <button
                type="button"
                onClick={() => updateCampaignConfig({ twoFactorEnforced: !state.config.twoFactorEnforced })}
                className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                  state.config.twoFactorEnforced ? 'bg-[#edf5f0] text-[#155739]' : 'bg-[#fdf2f2] text-[#82141c]'
                }`}
              >
                {state.config.twoFactorEnforced ? at.enforced : at.optional}
              </button>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-[#181a1c]">{at.backupSnapshot}</p>
                <p className="text-[11px] font-mono text-[#666b70]">{at.lastPrefix} {state.config.lastBackupAt}</p>
              </div>
              <button type="button" onClick={triggerManualBackup} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#19232f] text-white font-semibold cursor-pointer">
                <DatabaseBackup className="w-3.5 h-3.5" /> {at.backupNow}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#111315]">{at.pendingWipes} ({state.pendingDeviceWipes.length})</p>
            {state.pendingDeviceWipes.length === 0 ? (
              <p className="text-xs text-[#666b70]">{at.noPendingWipes}</p>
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
            <p className="font-semibold text-[#82141c]">{at.erasureTitle}</p>
            <p className="text-[#4a4f55]">
              Erases voter roll ({state.voters.length}), household visits ({state.visits.length}), and resident callbacks ({state.followUps.length}), while retaining statutory finance ledgers.
            </p>
            <button type="button" onClick={executePostResultsErasure} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#9e1b24] text-white font-semibold cursor-pointer">
              <Trash2 className="w-3.5 h-3.5" /> {at.erasureBtn}
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-4">
        <div className="border-b border-[#eceae3] pb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#111315]">{at.teamTitle} ({filteredVolunteers.length})</h2>
            <p className="text-xs text-[#666b70]">{at.teamSubtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#767b80] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={teamQuery}
                onChange={(e) => setTeamQuery(e.target.value)}
                placeholder={t.filters.searchVolunteersPh}
                className="pl-7 pr-2.5 py-1 border border-[#d4d2c9] rounded bg-[#faf9f5] focus:bg-white w-44"
              />
            </div>
            <select aria-label={t.common.ward} value={teamWardFilter} onChange={(e) => setTeamWardFilter(e.target.value)} className="px-2 py-1 border border-[#d4d2c9] rounded bg-white">
              <option value="ALL">{t.common.allWards}</option>
              {state.wards.map((w) => <option key={w.id} value={w.id}>{w.id}</option>)}
            </select>
            <select aria-label={t.common.status} value={teamStatusFilter} onChange={(e) => setTeamStatusFilter(e.target.value)} className="px-2 py-1 border border-[#d4d2c9] rounded bg-white">
              <option value="ALL">{t.filters.allStaffStatuses}</option>
              <option value="active">{at.activeStatus}</option>
              <option value="deactivated">{at.deactivatedStatus}</option>
            </select>
          </div>
        </div>

        <form onSubmit={handleAddVolunteer} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs">
          <input type="text" required placeholder={at.fullNamePh} value={volName} onChange={(e) => setVolName(e.target.value)} className="px-2.5 py-2 border border-[#d4d2c9] rounded" />
          <input type="text" required placeholder={at.phonePh} value={volPhone} onChange={(e) => setVolPhone(e.target.value)} className="px-2.5 py-2 border border-[#d4d2c9] rounded font-mono" />
          <select value={volWard} onChange={(e) => setVolWard(e.target.value)} className="px-2.5 py-2 border border-[#d4d2c9] rounded bg-white">
            {state.wards.map((w) => <option key={w.id} value={w.id}>{w.id}</option>)}
          </select>
          <input type="text" placeholder={at.turfPh} value={volTurf} onChange={(e) => setVolTurf(e.target.value)} className="px-2.5 py-2 border border-[#d4d2c9] rounded" />
          <button type="submit" className="px-3 py-2 rounded bg-[#19232f] text-white font-semibold cursor-pointer">{at.addVolBtn}</button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#faf9f5] text-[#666b70] border-b border-[#e5e3dc]">
              <tr>
                <th className="px-4 py-2 font-medium">{at.namePhoneCol}</th>
                <th className="px-4 py-2 font-medium">{at.wardTurfCol}</th>
                <th className="px-4 py-2 font-medium">{at.lastSyncCol}</th>
                <th className="px-4 py-2 font-medium">{t.common.status}</th>
                <th className="px-4 py-2 font-medium text-right">{at.actionCol}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eceae3]">
              {filteredVolunteers.map((v) => (
                <tr key={v.id} className="hover:bg-[#faf9f5]">
                  <td className="px-4 py-2">
                    <div className="font-semibold text-[#111315]">{v.name}</div>
                    <div className="text-[11px] font-mono text-[#666b70]">{v.phone}</div>
                  </td>
                  <td className="px-4 py-2">{v.wardId} · {v.turfName}</td>
                  <td className="px-4 py-2 font-mono text-[11px] text-[#666b70]">{v.lastSync}</td>
                  <td className="px-4 py-2">
                    {v.status === 'active' ? (
                      <span className="px-2 py-0.5 rounded bg-[#edf5f0] text-[#155739] text-[11px] font-medium">{at.activeStatus}</span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-[#fdf2f2] text-[#82141c] text-[11px] font-medium">
                        {at.deactivatedStatus} {v.devicePendingWipe ? `· ${at.wipeQueued}` : `· ${at.wiped}`}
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
                      {v.status === 'active' ? <><UserX className="w-3.5 h-3.5" /> {at.deactivate}</> : <><UserCheck className="w-3.5 h-3.5" /> {at.reactivate}</>}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white border border-[#e5e3dc] rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-[#eceae3] flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#111315]">{at.auditLogTitle} ({filteredAuditLogs.length})</h3>
          <div className="relative text-xs">
            <Search className="w-3.5 h-3.5 text-[#767b80] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={auditQuery}
              onChange={(e) => setAuditQuery(e.target.value)}
              placeholder={t.filters.searchAuditPh}
              className="pl-7 pr-2.5 py-1 border border-[#d4d2c9] rounded bg-[#faf9f5] focus:bg-white w-56"
            />
          </div>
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
              {filteredAuditLogs.map((a) => (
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
