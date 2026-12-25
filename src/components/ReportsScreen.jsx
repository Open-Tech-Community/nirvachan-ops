import React, { useState, useMemo, useEffect } from 'react';
import {
  Download,
  Printer,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  Info,
  TrendingUp,
} from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';
import { buildCampaignInsights } from '../utils/reportInsights';
import { downloadCampaignReportPdf } from '../utils/reportPdf';
import { formatDualDate, formatNPR } from '../utils/bsDate';

const SEVERITY_CARD = {
  critical: 'bg-[#fdf2f2] border-[#f2c4c4] text-[#82141c]',
  warning: 'bg-[#fdf5e6] border-[#ebd7b0] text-[#78490c]',
  positive: 'bg-[#edf5f0] border-[#c6dfd0] text-[#155739]',
  info: 'bg-[#edf1f6] border-[#cfd9e6] text-[#162a45]',
};

export default function ReportsScreen() {
  const { state, t, activeRole, activeClock, logAudit, notify } = useCampaign();
  const lang = state.lang;
  const rt = t.reports;

  const [reportType, setReportType] = useState('all'); // 'all' | 'field' | 'issues' | 'finance' | 'polling'
  const [wardFilter, setWardFilter] = useState(
    activeRole.wardRestricted ? activeRole.assignedWardId : 'ALL'
  );
  const [ratingFilter, setRatingFilter] = useState('ALL');
  const [issueStatusFilter, setIssueStatusFilter] = useState('ALL');
  const [postFilter, setPostFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [includeTraining, setIncludeTraining] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    const cleanPrintClass = () => document.body.classList.remove('printing-campaign-report');
    window.addEventListener('afterprint', cleanPrintClass);
    return () => {
      cleanPrintClass();
      window.removeEventListener('afterprint', cleanPrintClass);
    };
  }, []);

  const effectiveWard = activeRole.wardRestricted ? activeRole.assignedWardId : wardFilter;

  const reportData = useMemo(
    () =>
      buildCampaignInsights(
        state,
        {
          wardId: effectiveWard,
          rating: ratingFilter,
          issueStatus: issueStatusFilter,
          post: postFilter,
          dateFrom,
          dateTo,
          includeTraining,
        },
        activeClock
      ),
    [
      state,
      effectiveWard,
      ratingFilter,
      issueStatusFilter,
      postFilter,
      dateFrom,
      dateTo,
      includeTraining,
      activeClock,
    ]
  );

  const visibleInsights = useMemo(() => {
    if (reportType === 'all') return reportData.insights;
    return reportData.insights.filter((ins) => ins.category === reportType);
  }, [reportData.insights, reportType]);

  const handleResetFilters = () => {
    setReportType('all');
    if (!activeRole.wardRestricted) setWardFilter('ALL');
    setRatingFilter('ALL');
    setIssueStatusFilter('ALL');
    setPostFilter('ALL');
    setDateFrom('');
    setDateTo('');
    setIncludeTraining(false);
  };

  const applyDatePreset = (preset) => {
    if (preset === 'all') {
      setDateFrom('');
      setDateTo('');
    } else if (preset === '7d') {
      setDateFrom('2027-04-13');
      setDateTo(activeClock.dateAd || '2027-04-19');
    } else if (preset === 'window') {
      setDateFrom('2027-04-11');
      setDateTo('2027-04-26');
    }
  };

  const filterSummary = [
    rt.types[reportType],
    effectiveWard === 'ALL' ? t.common.allWards : effectiveWard,
    ratingFilter === 'ALL' ? null : t.ratings[ratingFilter],
    postFilter === 'ALL' ? null : postFilter,
    dateFrom || dateTo ? `${dateFrom || '…'} → ${dateTo || '…'}` : rt.allDates,
  ]
    .filter(Boolean)
    .join(' · ');

  const handleDownloadPdf = () => {
    setDownloading(true);
    try {
      const filename = downloadCampaignReportPdf({
        config: state.config,
        lang,
        activeClock,
        reportType,
        filterSummary,
        reportData: {
          ...reportData,
          insights: visibleInsights.length > 0 ? visibleInsights : reportData.insights,
        },
      });
      logAudit('EXPORT_REPORT_PDF', `Downloaded ${filename} (${filterSummary})`);
      notify(`${rt.downloadPdf}: ${filename}`, 'success');
    } finally {
      setDownloading(false);
    }
  };

  const handlePrintReport = () => {
    logAudit('PRINT_REPORT_PDF', `Printed ${filterSummary}`);
    document.body.classList.add('printing-campaign-report');
    window.print();
  };

  const { summary, wardRows, priorityToles, topTopics, filtered } = reportData;

  return (
    <div className="space-y-5">
      {/* Filter & Export Toolbar */}
      <div className="no-print bg-white border border-[#e5e3dc] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#eceae3] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[#111315]">{rt.title}</h2>
            <p className="text-xs text-[#666b70]">{rt.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#d4d2c9] bg-white hover:bg-[#faf9f5] text-xs font-medium text-[#2d3136] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> {rt.resetFilters}
            </button>
            <button
              type="button"
              onClick={handlePrintReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#d4d2c9] bg-white hover:bg-[#faf9f5] text-xs font-semibold text-[#181a1c] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> {rt.printPdf}
            </button>
            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#19232f] hover:bg-[#101720] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              {downloading ? rt.generating : rt.downloadPdf}
            </button>
          </div>
        </div>

        {/* Essential Filters Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
          <div>
            <label className="block text-[11px] font-medium text-[#5b6168] mb-1">{rt.reportScopeLabel}</label>
            <select
              aria-label={rt.reportScopeLabel}
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-[#d4d2c9] rounded bg-white font-medium"
            >
              {Object.entries(rt.types).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#5b6168] mb-1">{t.common.ward}</label>
            <select
              aria-label={t.common.ward}
              value={effectiveWard}
              disabled={activeRole.wardRestricted}
              onChange={(e) => setWardFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-[#d4d2c9] rounded bg-white disabled:bg-[#f4f3ef]"
            >
              {!activeRole.wardRestricted && <option value="ALL">{t.common.allWards}</option>}
              {state.wards.map((w) => (
                <option key={w.id} value={w.id}>
                  {lang === 'ne' ? w.nameNe : w.nameEn}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#5b6168] mb-1">{t.map.rating}</label>
            <select
              aria-label={t.map.rating}
              value={ratingFilter}
              onChange={(e) => setRatingFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-[#d4d2c9] rounded bg-white"
            >
              <option value="ALL">{t.map.allRatings}</option>
              <option value="contested">{t.ratings.contested}</option>
              <option value="strong">{t.ratings.strong}</option>
              <option value="weak">{t.ratings.weak}</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#5b6168] mb-1">{t.issues.resolutionStage}</label>
            <select
              aria-label={t.issues.resolutionStage}
              value={issueStatusFilter}
              onChange={(e) => setIssueStatusFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-[#d4d2c9] rounded bg-white"
            >
              <option value="ALL">{t.issues.allStages}</option>
              {Object.entries(t.issues.stages).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#5b6168] mb-1">{t.finance.post}</label>
            <select
              aria-label={t.finance.post}
              value={postFilter}
              onChange={(e) => setPostFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-[#d4d2c9] rounded bg-white"
            >
              <option value="ALL">{rt.allPosts}</option>
              <option value="Mayor">Mayor</option>
              <option value="Deputy Mayor">Deputy Mayor</option>
              <option value="Ward Chair">Ward Chair</option>
            </select>
          </div>

          <div className="flex flex-col justify-end">
            <label className="inline-flex items-center gap-2 py-1.5 text-xs text-[#2d3136] cursor-pointer">
              <input
                type="checkbox"
                checked={includeTraining}
                onChange={(e) => setIncludeTraining(e.target.checked)}
                className="rounded border-[#d4d2c9]"
              />
              {rt.includePractice}
            </label>
          </div>
        </div>

        {/* Date Range + Quick Presets */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs">
          <span className="text-[11px] font-medium text-[#5b6168]">{rt.dateFrom}:</span>
          <input
            type="date"
            aria-label={rt.dateFrom}
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-2.5 py-1 border border-[#d4d2c9] rounded font-mono text-xs"
          />
          <span className="text-[11px] font-medium text-[#5b6168]">{rt.dateTo}:</span>
          <input
            type="date"
            aria-label={rt.dateTo}
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-2.5 py-1 border border-[#d4d2c9] rounded font-mono text-xs"
          />
          <div className="flex items-center gap-1.5 ml-auto">
            <button
              type="button"
              onClick={() => applyDatePreset('all')}
              className="px-2.5 py-1 rounded bg-[#f4f3ef] hover:bg-[#eae8e1] text-[11px] font-medium cursor-pointer"
            >
              {rt.allDates}
            </button>
            <button
              type="button"
              onClick={() => applyDatePreset('7d')}
              className="px-2.5 py-1 rounded bg-[#f4f3ef] hover:bg-[#eae8e1] text-[11px] font-medium cursor-pointer"
            >
              {rt.last7Days}
            </button>
            <button
              type="button"
              onClick={() => applyDatePreset('window')}
              className="px-2.5 py-1 rounded bg-[#f4f3ef] hover:bg-[#eae8e1] text-[11px] font-medium cursor-pointer"
            >
              {rt.campaignWindowPreset}
            </button>
          </div>
        </div>
      </div>

      {/* Printable Report Canvas */}
      <div className="report-printable space-y-5">
        {/* Report Banner (shown cleanly on screen & PDF print) */}
        <div className="bg-[#19232f] text-white rounded-lg px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-mono text-[#f3d078]">
              {lang === 'ne' ? state.config.localLevelNameNe : state.config.localLevelNameEn} · {state.config.campaignId}
            </p>
            <h3 className="font-editorial text-xl font-semibold mt-0.5">{rt.types[reportType]}</h3>
            <p className="text-[11px] text-[#cbd5e1] mt-0.5">
              {formatDualDate(activeClock.dateAd, lang)} · {filterSummary}
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-right font-mono">
            <div>
              <p className="text-[10px] text-[#9aa8b8] font-sans">{t.coverage}</p>
              <p className="text-lg font-bold">{summary.coveragePct}%</p>
            </div>
            <div>
              <p className="text-[10px] text-[#9aa8b8] font-sans">{t.limitUsed}</p>
              <p className="text-lg font-bold">{summary.mayorLimitPct}%</p>
            </div>
            <div>
              <p className="text-[10px] text-[#9aa8b8] font-sans">{t.overview.openGroundIssues}</p>
              <p className="text-lg font-bold">{filtered.issues.length}</p>
            </div>
            <div>
              <p className="text-[10px] text-[#9aa8b8] font-sans">{t.polling.municipalTurnout}</p>
              <p className="text-lg font-bold">{summary.turnoutPct}%</p>
            </div>
          </div>
        </div>

        {/* Automated Operational Insights */}
        <div className="bg-white border border-[#e5e3dc] rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#eceae3] pb-2">
            <h3 className="text-sm font-semibold text-[#111315] flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-[#19232f]" />
              {rt.insightsHeading} ({visibleInsights.length})
            </h3>
          </div>
          {visibleInsights.length === 0 ? (
            <p className="text-xs text-[#666b70] py-4 text-center">{rt.noInsightsMatch}</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {visibleInsights.map((ins) => (
                <div
                  key={ins.id}
                  className={`p-3.5 rounded border text-xs space-y-1 ${SEVERITY_CARD[ins.severity] || SEVERITY_CARD.info}`}
                >
                  <div className="flex items-start gap-2 font-semibold">
                    {ins.severity === 'critical' || ins.severity === 'warning' ? (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : ins.severity === 'positive' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <Info className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{lang === 'ne' ? ins.titleNe : ins.titleEn}</span>
                  </div>
                  <p className="text-[11px] leading-relaxed pl-6 opacity-90">
                    {lang === 'ne' ? ins.detailNe : ins.detailEn}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Ward Breakdown */}
        {(reportType === 'all' || reportType === 'field' || reportType === 'polling') && (
          <div className="bg-white border border-[#e5e3dc] rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[#eceae3]">
              <h3 className="text-sm font-semibold text-[#111315]">{rt.wardBreakdownHeading}</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#faf9f5] text-[#666b70] border-b border-[#e5e3dc]">
                  <tr>
                    <th className="px-4 py-2 font-medium">{t.common.ward}</th>
                    <th className="px-4 py-2 font-medium">{t.overview.reached}</th>
                    <th className="px-4 py-2 font-medium">2022</th>
                    <th className="px-4 py-2 font-medium">2084 Target</th>
                    <th className="px-4 py-2 font-medium">{t.overview.openGroundIssues}</th>
                    <th className="px-4 py-2 font-medium text-right">{t.polling.turnout}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eceae3]">
                  {wardRows.map((w) => (
                    <tr key={w.id} className="hover:bg-[#faf9f5]">
                      <td className="px-4 py-2.5 font-semibold text-[#111315]">
                        {lang === 'ne' ? w.nameNe : w.nameEn}
                      </td>
                      <td className="px-4 py-2.5 font-mono">
                        <div className="flex items-center gap-2">
                          <span>{w.coveragePct}%</span>
                          <div className="w-20 h-1.5 bg-[#eceae3] rounded overflow-hidden">
                            <div
                              className="h-full bg-[#155739]"
                              style={{ width: `${Math.min(100, w.coveragePct)}%` }}
                            />
                          </div>
                          <span className="text-[11px] text-[#666b70]">
                            ({w.householdsMet}/{w.householdsEst})
                          </span>
                        </div>
                      </td>
                      <td
                        className={`px-4 py-2.5 font-mono font-semibold ${
                          w.margin2022 >= 0 ? 'text-[#155739]' : 'text-[#9e1b24]'
                        }`}
                      >
                        {w.margin2022 >= 0 ? `+${w.margin2022}` : w.margin2022}
                      </td>
                      <td className="px-4 py-2.5 font-mono">{w.target2084Votes.toLocaleString()}</td>
                      <td className="px-4 py-2.5 font-mono">{w.openIssues}</td>
                      <td className="px-4 py-2.5 text-right font-mono">{w.turnoutPct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Secondary Detail Splits */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {(reportType === 'all' || reportType === 'field') && (
            <div className="bg-white border border-[#e5e3dc] rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-[#eceae3]">
                <h3 className="text-sm font-semibold text-[#111315]">{rt.priorityTolesHeading}</h3>
              </div>
              <div className="divide-y divide-[#eceae3]">
                {priorityToles.slice(0, 6).map((tl) => (
                  <div key={tl.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-semibold text-[#111315]">
                        {tl.wardId} · {lang === 'ne' ? tl.nameNe : tl.nameEn}
                      </span>
                      <span className="ml-2 text-[11px] text-[#666b70]">{tl.turfTeamName}</span>
                    </div>
                    <span className="font-mono font-semibold text-[#111315]">
                      {tl.covPct}% · {t.ratings[tl.rating]}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(reportType === 'all' || reportType === 'issues') && (
            <div className="bg-white border border-[#e5e3dc] rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-[#eceae3]">
                <h3 className="text-sm font-semibold text-[#111315]">{rt.issueTopicsHeading}</h3>
              </div>
              <div className="p-4 space-y-2.5 text-xs">
                {topTopics.length === 0 ? (
                  <p className="text-[#666b70] text-center py-4">{rt.noInsightsMatch}</p>
                ) : (
                  topTopics.slice(0, 6).map((tp) => {
                    const maxMentions = topTopics[0]?.mentions || 1;
                    const widthPct = Math.round((tp.mentions / maxMentions) * 100);
                    return (
                      <div key={tp.topicEn} className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-[#111315]">
                            {lang === 'ne' ? tp.topicNe : tp.topicEn}
                          </span>
                          <span className="font-mono text-[11px] text-[#5b6168]">
                            {tp.mentions} {rt.mentions} · {tp.cases} {rt.cases}
                          </span>
                        </div>
                        <div className="h-1.5 bg-[#f4f3ef] rounded overflow-hidden">
                          <div className="h-full bg-[#19232f]" style={{ width: `${widthPct}%` }} />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {(reportType === 'all' || reportType === 'finance') && (
            <div className="bg-white border border-[#e5e3dc] rounded-lg p-4 space-y-3 text-xs">
              <h3 className="text-sm font-semibold text-[#111315] border-b border-[#eceae3] pb-2">
                {rt.financeHeading}
              </h3>
              {[
                { name: 'Mayor', spent: summary.spendByPost.Mayor, pct: summary.mayorLimitPct },
                { name: 'Deputy Mayor', spent: summary.spendByPost['Deputy Mayor'], pct: summary.deputyLimitPct },
                { name: 'Ward Chair', spent: summary.spendByPost['Ward Chair'], pct: summary.wardLimitPct },
              ].map((row) => (
                <div key={row.name} className="space-y-1">
                  <div className="flex justify-between">
                    <span className="font-medium text-[#111315]">{row.name}</span>
                    <span className="font-mono">
                      {formatNPR(row.spent, lang)} ({row.pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 bg-[#f4f3ef] rounded overflow-hidden">
                    <div
                      className={`h-full ${row.pct >= 80 ? 'bg-[#9e1b24]' : 'bg-[#155739]'}`}
                      style={{ width: `${Math.min(100, row.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
              <p className="text-[11px] text-[#666b70] pt-1 border-t border-[#eceae3]">
                {t.finance.adsTitle}: {formatNPR(summary.totalAdsSpend, lang)} ({filtered.ads.length}) ·{' '}
                {t.finance.missingReceipts}: {summary.missingReceiptsCount}
              </p>
            </div>
          )}

          {(reportType === 'all' || reportType === 'polling') && (
            <div className="bg-white border border-[#e5e3dc] rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-[#eceae3]">
                <h3 className="text-sm font-semibold text-[#111315]">{rt.pollingHeading}</h3>
              </div>
              <div className="divide-y divide-[#eceae3]">
                {filtered.pollingStations.map((ps) => (
                  <div key={ps.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-mono font-semibold text-[#19232f]">{ps.code}</span>{' '}
                      <span className="font-medium text-[#111315]">
                        {lang === 'ne' ? ps.nameNe : ps.nameEn}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span>{ps.agentName || '—'}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-sans font-medium ${
                          ps.agentCheckedIn
                            ? 'bg-[#edf5f0] text-[#155739]'
                            : 'bg-[#fdf5e6] text-[#78490c]'
                        }`}
                      >
                        {ps.agentCheckedIn ? t.polling.checkedIn : t.polling.pendingCheckIn}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
