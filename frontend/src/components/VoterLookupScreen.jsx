import React, { useState, useMemo, useEffect } from 'react';
import { Search, MapPin, Lock, Printer, X } from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';
import { formatDualDate } from '../utils/bsDate';
import { apiClient } from '../api/client';

export default function VoterLookupScreen() {
  const { state, t, isDemoMode, activeRole, logAudit } = useCampaign();
  const lang = state.lang;
  const vt = t.voters;

  const [query, setQuery] = useState('');
  const [wardFilter, setWardFilter] = useState(
    activeRole.wardRestricted ? activeRole.assignedWardId : 'ALL'
  );
  const [lastLoggedQuery, setLastLoggedQuery] = useState('');
  const [slipVoter, setSlipVoter] = useState(null);

  useEffect(() => {
    const cleanPrintClass = () => document.body.classList.remove('printing-voter-slip');
    window.addEventListener('afterprint', cleanPrintClass);
    return () => {
      cleanPrintClass();
      window.removeEventListener('afterprint', cleanPrintClass);
    };
  }, []);

  const scopedVoters = useMemo(() => {
    return state.voters.filter((v) => {
      if (activeRole.wardRestricted && v.wardId !== activeRole.assignedWardId) return false;
      if (wardFilter !== 'ALL' && v.wardId !== wardFilter) return false;
      return true;
    });
  }, [state.voters, activeRole, wardFilter]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return scopedVoters.slice(0, 15);
    return scopedVoters.filter(
      (v) =>
        v.nameEn.toLowerCase().includes(q) ||
        v.nameNe.includes(query.trim()) ||
        v.voterNumber.includes(q)
    );
  }, [scopedVoters, query]);

  const handleSearchAudit = (val) => {
    setQuery(val);
    const trimmed = val.trim();
    if (trimmed.length >= 3 && trimmed !== lastLoggedQuery) {
      setLastLoggedQuery(trimmed);
      if (!isDemoMode) {
        apiClient.get(`/voters?wardId=${encodeURIComponent(wardFilter)}&q=${encodeURIComponent(trimmed)}`).catch(() => {});
      } else {
        logAudit('VOTER_LOOKUP_SEARCH', `Query "${trimmed}" (${wardFilter})`);
      }
    }
  };

  const handlePrintSlip = () => {
    if (!slipVoter) return;
    if (!isDemoMode) {
      apiClient.post(`/voters/${slipVoter.id}/slip-audit`, {}).catch(() => {});
    } else {
      logAudit('PRINT_VOTER_SLIP', `Voter ${slipVoter.voterNumber} (${slipVoter.wardId})`);
    }
    document.body.classList.add('printing-voter-slip');
    window.print();
  };

  if (state.roleId === 'system_admin') {
    return (
      <div className="bg-white border border-[#e5e3dc] rounded-lg p-8 text-center space-y-2">
        <Lock className="w-6 h-6 text-[#767b80] mx-auto" />
        <h2 className="text-sm font-semibold text-[#111315]">{vt.restrictedTitle}</h2>
        <p className="text-xs text-[#666b70]">{vt.restrictedBody}</p>
      </div>
    );
  }

  const slipStation = slipVoter
    ? state.pollingStations.find((ps) => ps.id === slipVoter.pollingStationId)
    : null;
  const slipWard = slipVoter ? state.wards.find((w) => w.id === slipVoter.wardId) : null;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#111315]">{vt.title}</h2>
            <p className="text-xs text-[#666b70]">{vt.subtitle}</p>
          </div>
          <select
            aria-label="Voter ward filter"
            value={wardFilter}
            disabled={activeRole.wardRestricted}
            onChange={(e) => setWardFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium border border-[#d4d2c9] rounded bg-white disabled:bg-[#f4f3ef]"
          >
            {!activeRole.wardRestricted && <option value="ALL">{t.common.allWards}</option>}
            {state.wards.map((w) => (
              <option key={w.id} value={w.id}>
                {lang === 'ne' ? w.nameNe : w.nameEn}
              </option>
            ))}
          </select>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#767b80] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => handleSearchAudit(e.target.value)}
            placeholder={vt.searchPlaceholder}
            className="w-full pl-9 pr-3 py-2.5 text-sm border border-[#d4d2c9] rounded bg-[#faf9f5] focus:bg-white focus:outline-none focus:border-[#19232f]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[#666b70]">{vt.tryLabel}</span>
          {['राम', 'Maharjan', 'सीता', '04513011'].map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => handleSearchAudit(chip)}
              className="px-2.5 py-1 rounded bg-[#f4f3ef] hover:bg-[#eae8e1] text-[#181a1c] font-medium cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-[#e5e3dc] rounded-lg overflow-hidden">
        {state.voters.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#666b70]">{vt.clearedNotice}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#faf9f5] text-[#666b70] border-b border-[#e5e3dc]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">{vt.voterNumber}</th>
                  <th className="px-4 py-2.5 font-medium">{vt.nepaliName}</th>
                  <th className="px-4 py-2.5 font-medium">{vt.englishName}</th>
                  <th className="px-4 py-2.5 font-medium">{t.common.ward}</th>
                  <th className="px-4 py-2.5 font-medium">{vt.pollingStation}</th>
                  <th className="px-4 py-2.5 font-medium text-right">{vt.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eceae3]">
                {results.map((v) => {
                  const station = state.pollingStations.find((ps) => ps.id === v.pollingStationId);
                  return (
                    <tr key={v.id} className="hover:bg-[#faf9f5]">
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#19232f]">{v.voterNumber}</td>
                      <td className="px-4 py-2.5 font-semibold text-[#111315]">{v.nameNe}</td>
                      <td className="px-4 py-2.5 text-[#2d3136]">{v.nameEn}</td>
                      <td className="px-4 py-2.5 font-mono text-[#666b70]">{v.wardId}</td>
                      <td className="px-4 py-2.5">
                        <span className="inline-flex items-center gap-1 font-medium text-[#111315]">
                          <MapPin className="w-3.5 h-3.5 text-[#155739]" />
                          {station ? (lang === 'ne' ? station.nameNe : station.nameEn) : v.pollingStationId}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setSlipVoter(v)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#d4d2c9] bg-white hover:bg-[#faf9f5] text-[11px] font-semibold text-[#19232f] cursor-pointer"
                        >
                          <Printer className="w-3 h-3" /> {vt.printSlipBtn}
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {results.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-[#666b70]">
                      {vt.noMatch} "{query}".
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Neutral Printable Voter Polling Station Slip Modal */}
      {slipVoter && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="voter-slip-printable bg-white border border-[#19232f] rounded-lg shadow-xl max-w-md w-full p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between border-b border-[#e5e3dc] pb-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#19232f]">
                  {lang === 'ne' ? state.config.localLevelNameNe : state.config.localLevelNameEn} · {vt.slipMunicipality}
                </p>
                <h3 className="font-editorial text-lg font-semibold text-[#111315] mt-0.5">
                  {vt.slipHeader}
                </h3>
                <p className="text-[11px] text-[#666b70]">
                  {formatDualDate(state.config.electionDateAd, lang)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSlipVoter(null)}
                className="no-print text-[#666b70] hover:text-[#111315] cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-[#faf9f5] border border-[#e5e3dc] rounded p-3">
              <div>
                <p className="text-[11px] text-[#666b70]">{vt.voterNumber}</p>
                <p className="text-base font-mono font-bold text-[#111315]">{slipVoter.voterNumber}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#666b70]">{t.common.ward}</p>
                <p className="text-sm font-semibold text-[#111315]">
                  {slipWard ? (lang === 'ne' ? slipWard.nameNe : slipWard.nameEn) : slipVoter.wardId}
                </p>
              </div>
              <div className="col-span-2 border-t border-[#e5e3dc] pt-2">
                <p className="text-[11px] text-[#666b70]">{vt.nepaliName} / {vt.englishName}</p>
                <p className="text-sm font-semibold text-[#111315]">{slipVoter.nameNe}</p>
                <p className="text-xs text-[#4a4f55]">{slipVoter.nameEn}</p>
              </div>
            </div>

            <div className="border border-[#e5e3dc] rounded p-3 space-y-1">
              <p className="text-[11px] text-[#666b70]">{vt.pollingStation}</p>
              <p className="text-sm font-semibold text-[#155739] flex items-center gap-1.5">
                <MapPin className="w-4 h-4 shrink-0" />
                {slipStation ? (lang === 'ne' ? slipStation.nameNe : slipStation.nameEn) : slipVoter.pollingStationId}
              </p>
              {slipStation && (
                <p className="text-[11px] font-mono text-[#666b70]">
                  {vt.slipStationCode}: {slipStation.code}
                  {typeof slipStation.lat === 'number' && ` · ${vt.slipCoords}: ${slipStation.lat.toFixed(4)}, ${slipStation.lng.toFixed(4)}`}
                </p>
              )}
            </div>

            <p className="text-[11px] text-[#4a4f55] bg-[#fdf5e6] border border-[#ebd7b0] rounded p-2.5 leading-relaxed">
              {vt.slipComplianceNote}
            </p>

            <div className="no-print flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSlipVoter(null)}
                className="px-3 py-1.5 rounded border border-[#d4d2c9] text-xs font-medium cursor-pointer"
              >
                {t.common.close}
              </button>
              <button
                type="button"
                onClick={handlePrintSlip}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-[#19232f] text-white text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> {vt.printNow}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
