import React, { useState } from 'react';
import { ArrowRight, AlertTriangle, FileBarChart2 } from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';
import { formatDualDate, formatNPR } from '../utils/bsDate';

const RATING_STYLE = {
  contested: 'bg-[#fdf2f2] text-[#82141c]',
  strong: 'bg-[#edf5f0] text-[#155739]',
  weak: 'bg-[#fdf5e6] text-[#78490c]',
};

const ISSUE_BADGE = {
  reported: 'bg-[#f4f3ef] text-[#5b6168]',
  verified: 'bg-[#fdf5e6] text-[#78490c]',
  escalated: 'bg-[#edf1f6] text-[#162a45]',
  resolved: 'bg-[#edf5f0] text-[#155739]',
};

export default function OverviewScreen() {
  const { state, t, activeRole, activeClock, metrics, setActiveTab, updateWardTarget } = useCampaign();
  const lang = state.lang;
  const [editingWard, setEditingWard] = useState(null);
  const [targetDraft, setTargetDraft] = useState('');
  const [wardFilter, setWardFilter] = useState(
    activeRole.wardRestricted ? activeRole.assignedWardId : 'ALL'
  );
  const [ratingFilter, setRatingFilter] = useState('ALL');

  const effectiveWard = activeRole.wardRestricted ? activeRole.assignedWardId : wardFilter;

  const visibleWards = state.wards.filter(
    (w) => effectiveWard === 'ALL' || w.id === effectiveWard
  );

  const visiblePriorityToles = metrics.priorityToles.filter((tl) => {
    if (effectiveWard !== 'ALL' && tl.wardId !== effectiveWard) return false;
    if (ratingFilter !== 'ALL' && tl.rating !== ratingFilter) return false;
    return true;
  });

  const urgentIssues = state.issues.filter((i) => {
    if (effectiveWard !== 'ALL' && i.wardId !== effectiveWard) return false;
    return i.status !== 'resolved';
  });

  const mayorAlert80 = metrics.mayorLimitPct >= 80;

  return (
    <div className="space-y-6">
      {/* Briefing Scope Filters + Quick Report Link */}
      <div className="bg-white border border-[#e5e3dc] rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t.common.ward}
            value={effectiveWard}
            disabled={activeRole.wardRestricted}
            onChange={(e) => setWardFilter(e.target.value)}
            className="px-2.5 py-1.5 border border-[#d4d2c9] rounded bg-white disabled:bg-[#f4f3ef] font-medium"
          >
            {!activeRole.wardRestricted && <option value="ALL">{t.common.allWards}</option>}
            {state.wards.map((w) => (
              <option key={w.id} value={w.id}>
                {lang === 'ne' ? w.nameNe : w.nameEn}
              </option>
            ))}
          </select>

          <select
            aria-label={t.map.rating}
            value={ratingFilter}
            onChange={(e) => setRatingFilter(e.target.value)}
            className="px-2.5 py-1.5 border border-[#d4d2c9] rounded bg-white"
          >
            <option value="ALL">{t.map.allRatings}</option>
            <option value="contested">{t.ratings.contested}</option>
            <option value="strong">{t.ratings.strong}</option>
            <option value="weak">{t.ratings.weak}</option>
          </select>
        </div>

        {activeRole.allowedTabs.includes('reports') && (
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#19232f] hover:bg-[#101720] text-white text-xs font-semibold cursor-pointer"
          >
            <FileBarChart2 className="w-3.5 h-3.5" /> {t.nav.reports}
          </button>
        )}
      </div>

      {/* Unified Ledger Summary Strip (not 4 boxy AI KPI cards) */}
      <div className="bg-white border border-[#e5e3dc] rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#eceae3]">
        <div className="p-4">
          <p className="text-[11px] font-medium text-[#666b70]">{t.daysToPolling}</p>
          <p className="text-2xl font-semibold text-[#111315] font-mono mt-1 tabular-nums">
            {activeClock.daysToPolling > 0 ? activeClock.daysToPolling : 0}
            <span className="text-xs font-sans font-normal text-[#666b70] ml-1.5">
              {activeClock.daysToPolling === 0 ? t.common.pollingDay : t.common.days}
            </span>
          </p>
          <p className="text-[11px] text-[#666b70] mt-1">{formatDualDate(state.config.electionDateAd, lang)}</p>
        </div>

        <div className="p-4">
          <p className="text-[11px] font-medium text-[#666b70]">{t.coverage}</p>
          <p className="text-2xl font-semibold text-[#111315] font-mono mt-1 tabular-nums">
            {metrics.coveragePct}%
          </p>
          <p className="text-[11px] text-[#666b70] mt-1 font-mono">
            {metrics.totalMet.toLocaleString()} / {metrics.totalEst.toLocaleString()} {t.common.households}
          </p>
        </div>

        <div className="p-4">
          <p className="text-[11px] font-medium text-[#666b70]">{t.overview.openGroundIssues}</p>
          <p className="text-2xl font-semibold text-[#111315] font-mono mt-1 tabular-nums">
            {urgentIssues.length}
            <span className="text-xs font-sans font-normal text-[#666b70] ml-1.5">
              ({urgentIssues.filter((i) => i.priority === 'urgent').length} {t.overview.urgent})
            </span>
          </p>
          <p className="text-[11px] text-[#666b70] mt-1">{metrics.openFollowUpsCount} {t.overview.residentFollowUps}</p>
        </div>

        <div className="p-4">
          <p className="text-[11px] font-medium text-[#666b70]">{t.limitUsed}</p>
          <p
            className={`text-2xl font-semibold font-mono mt-1 tabular-nums ${
              mayorAlert80 ? 'text-[#9e1b24]' : 'text-[#111315]'
            }`}
          >
            {metrics.mayorLimitPct}%
          </p>
          <p className="text-[11px] text-[#666b70] mt-1">
            {t.common.left}: {formatNPR(Math.max(0, state.config.mayorLimit - metrics.spendByPost.Mayor), lang)}
          </p>
        </div>
      </div>

      {/* Attention Notice (only if actionable items exist) */}
      {(metrics.cashAlerts.length > 0 || metrics.missingReceipts > 0) && (
        <div className="bg-[#fdf5e6] border border-[#ebd7b0] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6b420b]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {metrics.missingReceipts > 0 && `${metrics.missingReceipts} ${t.overview.missingReceiptAlert} `}
              {metrics.cashAlerts.length > 0 &&
                `${metrics.cashAlerts.length} ${t.overview.cashAlert}`}
            </span>
          </div>
          {activeRole.allowedTabs.includes('finance') && (
            <button
              type="button"
              onClick={() => setActiveTab('finance')}
              className="font-semibold underline cursor-pointer"
            >
              {t.overview.fixInFinance}
            </button>
          )}
        </div>
      )}

      {/* Main Split: Walk Priority Table + Ground Issues & Ward Targets */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Next Toles to Walk (7 cols) */}
        <div className="lg:col-span-7 bg-white border border-[#e5e3dc] rounded-lg overflow-hidden h-fit">
          <div className="px-4 py-3 border-b border-[#eceae3] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#111315]">{t.priorityQueue}</h2>
              <p className="text-[11px] text-[#666b70]">{t.priorityFormula}</p>
            </div>
            {activeRole.allowedTabs.includes('map') && (
              <button
                type="button"
                onClick={() => setActiveTab('map')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#162a45] hover:underline cursor-pointer"
              >
                {t.overview.walkSheets} <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#faf9f5] text-[#666b70] border-b border-[#e5e3dc]">
                <tr>
                  <th className="px-4 py-2 font-medium">{t.overview.tole}</th>
                  <th className="px-4 py-2 font-medium">{t.common.status}</th>
                  <th className="px-4 py-2 font-medium">{t.overview.reached}</th>
                  <th className="px-4 py-2 font-medium">{t.overview.teamAssigned}</th>
                  <th className="px-4 py-2 font-medium text-right">{t.common.left}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eceae3]">
                {visiblePriorityToles.slice(0, 9).map((tl) => {
                  const pct = Math.round(tl.coverage * 100);
                  const left = Math.max(0, tl.householdsEst - tl.met - tl.doNotVisit);
                  return (
                    <tr key={tl.id} className="hover:bg-[#faf9f5]">
                      <td className="px-4 py-2.5">
                        <span className="font-semibold text-[#111315]">
                          {lang === 'ne' ? tl.nameNe : tl.nameEn}
                        </span>
                        <span className="ml-1.5 font-mono text-[11px] text-[#666b70]">{tl.wardId}</span>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${RATING_STYLE[tl.rating]}`}>
                          {t.ratings[tl.rating]}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-[#2d3136]">
                        {pct}% <span className="text-[#767b80]">({tl.met}/{tl.householdsEst})</span>
                      </td>
                      <td className="px-4 py-2.5 text-[#4a4f55]">{tl.turfTeamName}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[#111315]">
                        {left}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column (5 cols): Active Ground Issues + Ward Vote Targets */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-[#e5e3dc] rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[#eceae3] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#111315]">{t.overview.groundIssuesWorked}</h2>
              {activeRole.allowedTabs.includes('issues') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('issues')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#162a45] hover:underline cursor-pointer"
                >
                  {t.overview.openDesk} <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="divide-y divide-[#eceae3]">
              {urgentIssues.slice(0, 4).map((iss) => (
                <div key={iss.id} className="px-4 py-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#111315]">
                      {iss.wardId} · {lang === 'ne' ? iss.topicNe : iss.topicEn}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${ISSUE_BADGE[iss.status]}`}>
                      {t.issues.stages[iss.status] || iss.status}
                    </span>
                  </div>
                  <p className="text-[#4a4f55] line-clamp-2">{iss.summaryEn}</p>
                  <p className="text-[11px] text-[#666b70]">
                    {iss.assignedTo} · {iss.escalatedAgency}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#e5e3dc] rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[#eceae3]">
              <h2 className="text-sm font-semibold text-[#111315]">{t.overview.marginTargetsTitle}</h2>
            </div>
            <div className="divide-y divide-[#eceae3]">
              {visibleWards.map((w) => (
                <div key={w.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-medium text-[#111315]">{lang === 'ne' ? w.nameNe : w.nameEn}</p>
                    <p className="text-[11px] text-[#666b70]">
                      2022:{' '}
                      <span className={`font-mono font-semibold ${w.margin2022 >= 0 ? 'text-[#155739]' : 'text-[#9e1b24]'}`}>
                        {w.margin2022 >= 0 ? `+${w.margin2022}` : w.margin2022}
                      </span>
                    </p>
                  </div>
                  <div>
                    {editingWard === w.id ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          value={targetDraft}
                          onChange={(e) => setTargetDraft(e.target.value)}
                          className="w-20 px-1.5 py-0.5 border border-[#19232f] rounded font-mono text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            updateWardTarget(w.id, targetDraft);
                            setEditingWard(null);
                          }}
                          className="px-2 py-0.5 bg-[#19232f] text-white rounded text-[11px] cursor-pointer"
                        >
                          {t.common.save}
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-[#111315] tabular-nums">
                          {w.target2084Votes.toLocaleString()}
                        </span>
                        {state.roleId === 'campaign_manager' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingWard(w.id);
                              setTargetDraft(String(w.target2084Votes));
                            }}
                            className="text-[11px] text-[#666b70] hover:text-[#111315] underline cursor-pointer"
                          >
                            {t.common.edit}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
