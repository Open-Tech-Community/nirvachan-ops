import React, { useState, useMemo } from 'react';
import { Search, MapPin, Lock } from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';

export default function VoterLookupScreen() {
  const { state, activeRole, logAudit } = useCampaign();
  const lang = state.lang;

  const [query, setQuery] = useState('');
  const [wardFilter, setWardFilter] = useState(
    activeRole.wardRestricted ? activeRole.assignedWardId : 'ALL'
  );
  const [lastLoggedQuery, setLastLoggedQuery] = useState('');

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
      logAudit('VOTER_LOOKUP_SEARCH', `Query "${trimmed}" (${wardFilter})`);
    }
  };

  if (state.roleId === 'system_admin') {
    return (
      <div className="bg-white border border-[#e5e3dc] rounded-lg p-8 text-center space-y-2">
        <Lock className="w-6 h-6 text-[#767b80] mx-auto" />
        <h2 className="text-sm font-semibold text-[#111315]">Voter list restricted for System Admin</h2>
        <p className="text-xs text-[#666b70]">System Admins manage accounts and backups without voter roll access.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#111315]">Find Voter’s Polling Station</h2>
            <p className="text-xs text-[#666b70]">
              Offline index of Name, Voter Number, and Polling Station only. Lookups are logged.
            </p>
          </div>
          <select
            aria-label="Voter ward filter"
            value={wardFilter}
            disabled={activeRole.wardRestricted}
            onChange={(e) => setWardFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium border border-[#d4d2c9] rounded bg-white disabled:bg-[#f4f3ef]"
          >
            {!activeRole.wardRestricted && <option value="ALL">All Wards</option>}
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
            placeholder={
              lang === 'ne'
                ? 'नाम (राम / Ram) वा मतदाता नम्बर (04512891) लेख्नुहोस्...'
                : 'Type name in Nepali/English or voter number (e.g. राम, Maharjan, 04512891)...'
            }
            className="w-full pl-9 pr-3 py-2.5 text-sm border border-[#d4d2c9] rounded bg-[#faf9f5] focus:bg-white focus:outline-none focus:border-[#19232f]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[#666b70]">Try:</span>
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
          <div className="p-8 text-center text-xs text-[#666b70]">
            Voter roll records have been cleared per the 30-day post-results retention schedule.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#faf9f5] text-[#666b70] border-b border-[#e5e3dc]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Voter Number</th>
                  <th className="px-4 py-2.5 font-medium">Nepali Name</th>
                  <th className="px-4 py-2.5 font-medium">English Name</th>
                  <th className="px-4 py-2.5 font-medium">Ward</th>
                  <th className="px-4 py-2.5 font-medium">Polling Station</th>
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
                    </tr>
                  );
                })}
                {results.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-[#666b70]">
                      No voter matched "{query}".
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
