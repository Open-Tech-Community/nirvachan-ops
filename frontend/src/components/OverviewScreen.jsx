import React, { useState, useMemo } from 'react';
import {
  ArrowRight,
  AlertTriangle,
  FileBarChart2,
  Clock,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  Users,
  Activity,
} from 'lucide-react';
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

const PACE_BADGE = {
  on_track: 'bg-[#edf5f0] text-[#155739]',
  behind: 'bg-[#fdf5e6] text-[#78490c]',
  silence: 'bg-[#fdf2f2] text-[#82141c]',
  pre_window: 'bg-[#f4f3ef] text-[#4a4f55]',
  completed: 'bg-[#edf5f0] text-[#155739]',
};

const CHECK_STYLE = {
  pass: 'bg-[#edf5f0] text-[#155739]',
  warn: 'bg-[#fdf5e6] text-[#78490c]',
  fail: 'bg-[#fdf2f2] text-[#82141c]',
};

function buildSmoothPath(points) {
  if (!points || points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

function DailyActivityChart({ series, lang, t }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const ot = t.overview;

  const width = 640;
  const height = 220;
  const padL = 34;
  const padR = 14;
  const padT = 16;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(4, ...series.map((d) => d.visits || 0));
  const yTicks = [0, Math.round(maxVal / 2), maxVal];

  const coords = useMemo(() => {
    const n = series.length;
    return series.map((pt, idx) => {
      const x = n <= 1 ? padL + plotW / 2 : padL + (idx / (n - 1)) * plotW;
      const yVisits = padT + plotH - (pt.visits / maxVal) * plotH;
      const yMet = padT + plotH - (pt.met / maxVal) * plotH;
      return { ...pt, x, yVisits, yMet };
    });
  }, [series, maxVal, plotW, plotH]);

  const visitsPts = coords.map((c) => ({ x: c.x, y: c.yVisits }));
  const metPts = coords.map((c) => ({ x: c.x, y: c.yMet }));
  const visitsLine = buildSmoothPath(visitsPts);
  const metLine = buildSmoothPath(metPts);
  const baseY = (padT + plotH).toFixed(1);
  const visitsArea =
    visitsPts.length > 0
      ? `${visitsLine} L ${visitsPts[visitsPts.length - 1].x.toFixed(1)} ${baseY} L ${visitsPts[0].x.toFixed(1)} ${baseY} Z`
      : '';
  const metArea =
    metPts.length > 0
      ? `${metLine} L ${metPts[metPts.length - 1].x.toFixed(1)} ${baseY} L ${metPts[0].x.toFixed(1)} ${baseY} Z`
      : '';

  const labelStep = Math.max(1, Math.ceil(coords.length / 6));
  const activePt = hoveredIdx !== null && coords[hoveredIdx] ? coords[hoveredIdx] : null;
  const activeRate =
    activePt && activePt.visits > 0 ? Math.round((activePt.met / activePt.visits) * 100) : 0;

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-4 text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-[#19232f] font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-[#9a5b13]" />
            {ot.seriesTotalVisits}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#155739] font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-[#155739]" />
            {ot.seriesMet}
          </span>
        </div>
        {activePt && (
          <div className="text-[11px] font-mono bg-[#faf9f5] border border-[#e5e3dc] rounded px-2 py-0.5 text-[#19232f]">
            {formatDualDate(activePt.date, lang)} · {ot.seriesTotalVisits}:{' '}
            <strong>{activePt.visits}</strong> · {ot.seriesMet}:{' '}
            <strong className="text-[#155739]">{activePt.met}</strong> ({activeRate}%)
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-52 select-none overflow-visible"
        role="img"
        aria-label={ot.dailyActivityTitle}
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <defs>
          <linearGradient id="nirvVisitsFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#9a5b13" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#9a5b13" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="nirvMetFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#155739" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#155739" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {yTicks.map((tick) => {
          const ty = padT + plotH - (tick / maxVal) * plotH;
          return (
            <g key={tick}>
              <line
                x1={padL}
                x2={width - padR}
                y1={ty}
                y2={ty}
                stroke="#eceae3"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 6}
                y={ty + 3}
                textAnchor="end"
                className="fill-[#767b80] text-[10px] font-mono"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {visitsArea && <path d={visitsArea} fill="url(#nirvVisitsFill)" />}
        {metArea && <path d={metArea} fill="url(#nirvMetFill)" />}

        {visitsLine && (
          <path d={visitsLine} fill="none" stroke="#9a5b13" strokeWidth="2.2" />
        )}
        {metLine && (
          <path d={metLine} fill="none" stroke="#155739" strokeWidth="2.2" />
        )}

        {activePt && (
          <line
            x1={activePt.x}
            x2={activePt.x}
            y1={padT}
            y2={padT + plotH}
            stroke="#19232f"
            strokeOpacity="0.25"
            strokeDasharray="2 2"
          />
        )}

        {coords.map((pt, idx) => {
          const isHov = hoveredIdx === idx;
          const showXTick = idx % labelStep === 0 || idx === coords.length - 1;
          const colW = coords.length > 1 ? plotW / (coords.length - 1) : plotW;
          return (
            <g key={pt.date}>
              {showXTick && (
                <text
                  x={pt.x}
                  y={height - 6}
                  textAnchor="middle"
                  className="fill-[#666b70] text-[10px] font-mono"
                >
                  {pt.label}
                </text>
              )}
              <circle
                cx={pt.x}
                cy={pt.yVisits}
                r={isHov ? 4.5 : 2.5}
                fill="#9a5b13"
                stroke="#ffffff"
                strokeWidth="1.2"
              />
              <circle
                cx={pt.x}
                cy={pt.yMet}
                r={isHov ? 4.5 : 2.5}
                fill="#155739"
                stroke="#ffffff"
                strokeWidth="1.2"
              />
              <rect
                x={pt.x - colW / 2}
                y={padT}
                width={colW}
                height={plotH + padB}
                fill="transparent"
                onMouseEnter={() => setHoveredIdx(idx)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function OutcomeDonutChart({ split, t }) {
  const ot = t.overview;
  const total = split?.totalInteractions || 0;
  const segments = [
    { key: 'met', label: ot.outcomeMet, color: '#155739', ...split.met },
    { key: 'notHome', label: ot.outcomeNotHome, color: '#9a5b13', ...split.notHome },
    { key: 'doNotVisit', label: ot.outcomeDoNotVisit, color: '#9e1b24', ...split.doNotVisit },
    { key: 'rejected', label: ot.outcomeRejected, color: '#64748b', ...split.rejected },
  ];

  const r = 46;
  const c = 2 * Math.PI * r;
  let offsetAcc = 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-center py-1">
        <svg viewBox="0 0 130 130" className="w-32 h-32" role="img" aria-label={ot.outcomeSplitTitle}>
          <circle cx="65" cy="65" r={r} fill="none" stroke="#eceae3" strokeWidth="16" />
          {total > 0 &&
            segments.map((seg) => {
              if (seg.count <= 0) return null;
              const segLen = (seg.count / total) * c;
              const dashOffset = -offsetAcc;
              offsetAcc += segLen;
              return (
                <circle
                  key={seg.key}
                  cx="65"
                  cy="65"
                  r={r}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="16"
                  strokeDasharray={`${segLen} ${c - segLen}`}
                  strokeDashoffset={dashOffset}
                  transform="rotate(-90 65 65)"
                />
              );
            })}
          <text
            x="65"
            y="62"
            textAnchor="middle"
            className="fill-[#111315] text-[16px] font-mono font-semibold"
          >
            {total}
          </text>
          <text
            x="65"
            y="77"
            textAnchor="middle"
            className="fill-[#666b70] text-[9px]"
          >
            {ot.totalInteractions}
          </text>
        </svg>
      </div>

      <div className="divide-y divide-[#eceae3] text-xs">
        {segments.map((seg) => (
          <div key={seg.key} className="py-1.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-[#2d3136]">
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: seg.color }} />
              {seg.label}
            </span>
            <span className="font-mono tabular-nums text-[#111315]">
              {seg.count} <span className="text-[#767b80]">({seg.pct}%)</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function OverviewScreen() {
  const {
    state,
    t,
    activeRole,
    metrics,
    dashboardSummary,
    dashboardFilters,
    setDashboardFilters,
    setActiveTab,
    updateWardTarget,
  } = useCampaign();
  const lang = state.lang;
  const ot = t.overview;

  const [editingWard, setEditingWard] = useState(null);
  const [targetDraft, setTargetDraft] = useState('');

  const effectiveWard = activeRole.wardRestricted
    ? activeRole.assignedWardId
    : dashboardFilters.wardId || 'ALL';
  const ratingFilter = dashboardFilters.rating || 'ALL';
  const timeframe = dashboardFilters.timeframe || '14d';
  const includeTraining = Boolean(dashboardFilters.includeTraining);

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

  const canFinance = ['campaign_manager', 'candidate', 'finance_officer'].includes(activeRole.id);
  const mayorAlert80 = canFinance && metrics.mayorLimitPct >= 80;

  const {
    goalProgress,
    kpis,
    dailySeries,
    dispositionSplit,
    topVolunteers,
    recentVisits,
    readiness,
  } = dashboardSummary;

  const formatDelta = (delta) => {
    if (delta === null || delta === undefined) return ot.kpiNoPriorBaseline;
    const sign = delta > 0 ? '+' : '';
    return `${sign}${delta}% ${ot.kpiVsPrior}`;
  };

  return (
    <div className="space-y-5">
      {/* Top Filter Bar */}
      <div className="bg-white border border-[#e5e3dc] rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t.common.ward}
            value={effectiveWard}
            disabled={activeRole.wardRestricted}
            onChange={(e) =>
              setDashboardFilters((prev) => ({ ...prev, wardId: e.target.value }))
            }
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
            onChange={(e) =>
              setDashboardFilters((prev) => ({ ...prev, rating: e.target.value }))
            }
            className="px-2.5 py-1.5 border border-[#d4d2c9] rounded bg-white"
          >
            <option value="ALL">{t.map.allRatings}</option>
            <option value="contested">{t.ratings.contested}</option>
            <option value="strong">{t.ratings.strong}</option>
            <option value="weak">{t.ratings.weak}</option>
          </select>

          {/* Timeframe Segmented Toggle */}
          <div className="inline-flex rounded border border-[#d4d2c9] overflow-hidden bg-[#faf9f5]">
            {[
              { id: '7d', label: ot.timeframe7d },
              { id: '14d', label: ot.timeframe14d },
              { id: '30d', label: ot.timeframe30d },
              { id: 'window', label: ot.timeframeWindow },
            ].map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() =>
                  setDashboardFilters((prev) => ({ ...prev, timeframe: tf.id }))
                }
                className={`px-2.5 py-1.5 text-xs font-medium cursor-pointer transition ${
                  timeframe === tf.id
                    ? 'bg-[#19232f] text-white'
                    : 'text-[#4a4f55] hover:bg-white'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-1.5 px-2 py-1 text-xs text-[#4a4f55] cursor-pointer">
            <input
              type="checkbox"
              checked={includeTraining}
              onChange={(e) =>
                setDashboardFilters((prev) => ({
                  ...prev,
                  includeTraining: e.target.checked,
                }))
              }
              className="rounded border-[#d4d2c9]"
            />
            {ot.includeTrainingLabel}
          </label>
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

      {/* Campaign Goal & 48h Silence Period Banner */}
      <div className="bg-white border border-[#e5e3dc] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#19232f] text-white text-[11px] font-semibold">
              <Clock className="w-3 h-3 text-[#f3d078]" />
              {ot.phaseBadges[goalProgress.windowState] || goalProgress.windowState}
            </span>
            <h2 className="text-sm font-semibold text-[#111315]">{ot.goalBannerTitle}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono text-[#4a4f55]">
              <strong>{goalProgress.daysToSilence}</strong> {t.common.days}{' '}
              {ot.daysToSilenceLabel} ·{' '}
              <strong>{Math.max(0, goalProgress.daysToPolling)}</strong> {t.common.days}{' '}
              {ot.daysToPollingLabel}
            </span>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                PACE_BADGE[goalProgress.paceStatus] || PACE_BADGE.behind
              }`}
            >
              {ot.paceStatuses[goalProgress.paceStatus] || goalProgress.paceStatus}
            </span>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="h-2.5 w-full rounded-full bg-[#eceae3] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#155739] transition-all duration-300"
              style={{ width: `${Math.min(100, goalProgress.coveragePct)}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4a4f55]">
            <span className="font-mono tabular-nums">
              <strong className="text-[#111315]">{goalProgress.coveragePct}%</strong> (
              {goalProgress.totalMet.toLocaleString()} /{' '}
              {goalProgress.totalHouseholdsEst.toLocaleString()} {t.common.households} ·{' '}
              {goalProgress.remainingHouseholds.toLocaleString()} {t.common.left})
            </span>
            <span className="font-mono tabular-nums">
              {ot.paceRecent}: <strong>{goalProgress.recentDailyAvg}</strong> {ot.perDayUnit} ·{' '}
              {ot.paceNeeded}: <strong>{goalProgress.requiredDailyPace}</strong> {ot.perDayUnit} ·{' '}
              {ot.silenceLabel}: {formatDualDate(goalProgress.silenceStartsDateAd, lang)}
            </span>
          </div>
        </div>
      </div>

      {/* Unified 4-KPI Ledger Strip */}
      <div className="bg-white border border-[#e5e3dc] rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#eceae3]">
        <div className="p-4">
          <p className="text-[11px] font-medium text-[#666b70]">{ot.kpiVisitsLogged}</p>
          <p className="text-2xl font-semibold text-[#111315] font-mono mt-1 tabular-nums">
            {kpis.visitsCount.toLocaleString()}
          </p>
          <p
            className={`text-[11px] mt-1 font-mono ${
              kpis.visitsDeltaPct > 0
                ? 'text-[#155739]'
                : kpis.visitsDeltaPct < 0
                ? 'text-[#9e1b24]'
                : 'text-[#666b70]'
            }`}
          >
            {formatDelta(kpis.visitsDeltaPct)}
          </p>
        </div>

        <div className="p-4">
          <p className="text-[11px] font-medium text-[#666b70]">{ot.kpiHouseholdsReached}</p>
          <p className="text-2xl font-semibold text-[#155739] font-mono mt-1 tabular-nums">
            {kpis.metCount.toLocaleString()}
            <span className="text-xs font-sans font-normal text-[#666b70] ml-1.5">
              ({kpis.contactRatePct}% {ot.kpiContactRate})
            </span>
          </p>
          <p className="text-[11px] text-[#666b70] mt-1 font-mono">
            {formatDelta(kpis.metDeltaPct)}
          </p>
        </div>

        <div className="p-4">
          <p className="text-[11px] font-medium text-[#666b70]">{ot.kpiActiveTeam}</p>
          <p className="text-2xl font-semibold text-[#111315] font-mono mt-1 tabular-nums">
            {kpis.activeVolunteersCount}
          </p>
          <p className="text-[11px] text-[#155739] mt-1 font-mono">
            {kpis.onlineNowCount} {ot.kpiOnlineNow}
          </p>
        </div>

        <div className="p-4">
          <p className="text-[11px] font-medium text-[#666b70]">
            {ot.kpiVolunteerHours}
            {canFinance ? ` · ${t.limitUsed}` : ''}
          </p>
          <p className="text-2xl font-semibold text-[#111315] font-mono mt-1 tabular-nums">
            {kpis.volunteerHours}h
            {canFinance && (
              <span
                className={`text-xs ml-2 ${
                  mayorAlert80 ? 'text-[#9e1b24]' : 'text-[#4a4f55]'
                }`}
              >
                ({metrics.mayorLimitPct}%)
              </span>
            )}
          </p>
          <p className="text-[11px] text-[#666b70] mt-1 font-mono">
            {canFinance
              ? `${t.common.left}: ${formatNPR(
                  Math.max(0, state.config.mayorLimit - metrics.spendByPost.Mayor),
                  lang
                )}`
              : formatDelta(kpis.volunteerHoursDeltaPct)}
          </p>
        </div>
      </div>

      {/* Finance Compliance Alert Banner (Authorized Roles Only) */}
      {canFinance && (metrics.cashAlerts.length > 0 || metrics.missingReceipts > 0) && (
        <div className="bg-[#fdf5e6] border border-[#ebd7b0] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6b420b]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {metrics.missingReceipts > 0 && `${metrics.missingReceipts} ${ot.missingReceiptAlert} `}
              {metrics.cashAlerts.length > 0 && `${metrics.cashAlerts.length} ${ot.cashAlert}`}
            </span>
          </div>
          {activeRole.allowedTabs.includes('finance') && (
            <button
              type="button"
              onClick={() => setActiveTab('finance')}
              className="font-semibold underline cursor-pointer"
            >
              {ot.fixInFinance}
            </button>
          )}
        </div>
      )}

      {/* Analytics Row: Daily Door-Knock SVG Chart (8 cols) + Outcome Donut (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white border border-[#e5e3dc] rounded-lg p-4">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-[#111315]">{ot.dailyActivityTitle}</h2>
            <p className="text-[11px] text-[#666b70]">{ot.dailyActivitySub}</p>
          </div>
          <DailyActivityChart series={dailySeries} lang={lang} t={t} />
        </div>

        <div className="lg:col-span-4 bg-white border border-[#e5e3dc] rounded-lg p-4">
          <div className="mb-2">
            <h2 className="text-sm font-semibold text-[#111315]">{ot.outcomeSplitTitle}</h2>
            <p className="text-[11px] text-[#666b70]">{ot.outcomeSplitSub}</p>
          </div>
          <OutcomeDonutChart split={dispositionSplit} t={t} />
        </div>
      </div>

      {/* Operations & Readiness Row: Next Toles to Walk (7 cols) + Pre-Silence Readiness (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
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
                {ot.walkSheets} <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#faf9f5] text-[#666b70] border-b border-[#e5e3dc]">
                <tr>
                  <th className="px-4 py-2 font-medium">{ot.tole}</th>
                  <th className="px-4 py-2 font-medium">{t.common.status}</th>
                  <th className="px-4 py-2 font-medium">{ot.reached}</th>
                  <th className="px-4 py-2 font-medium">{ot.teamAssigned}</th>
                  <th className="px-4 py-2 font-medium text-right">{t.common.left}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eceae3]">
                {visiblePriorityToles.slice(0, 8).map((tl) => {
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

        {/* Pre-Silence & Sync Health Readiness Card (5 cols) */}
        <div className="lg:col-span-5 bg-white border border-[#e5e3dc] rounded-lg overflow-hidden h-fit">
          <div className="px-4 py-3 border-b border-[#eceae3]">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#155739]" />
              <h2 className="text-sm font-semibold text-[#111315]">{ot.readinessTitle}</h2>
            </div>
            <p className="text-[11px] text-[#666b70] mt-0.5">{ot.readinessSub}</p>
          </div>
          <div className="divide-y divide-[#eceae3]">
            {(readiness.checklist || []).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (activeRole.allowedTabs.includes(item.targetTab)) {
                    setActiveTab(item.targetTab);
                  }
                }}
                className="w-full px-4 py-2.5 flex items-center justify-between text-xs hover:bg-[#faf9f5] cursor-pointer text-left"
              >
                <span className="flex items-center gap-2 font-medium text-[#111315]">
                  {item.status === 'pass' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#155739] shrink-0" />
                  ) : item.status === 'warn' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-[#9a5b13] shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-[#9e1b24] shrink-0" />
                  )}
                  {lang === 'ne' ? item.labelNe : item.labelEn}
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-mono text-[#4a4f55] tabular-nums">{item.valueText}</span>
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${CHECK_STYLE[item.status]}`}>
                    {item.status === 'pass'
                      ? ot.statusPass
                      : item.status === 'warn'
                      ? ot.statusWarn
                      : ot.statusFail}
                  </span>
                </span>
              </button>
            ))}
          </div>
          <div className="px-4 py-2.5 bg-[#faf9f5] border-t border-[#eceae3] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#666b70] font-mono">
            <span>
              {readiness.openPollingIncidents} {ot.readinessOpenIncidents}
            </span>
            <span>
              {readiness.eventsNearSilenceCount} {ot.readinessEventsSilence}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Row: Top Volunteers, Recent Field Feed, Ground Issues & Ward Targets */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Top Active Volunteers / Turfs (4 cols) */}
        <div className="lg:col-span-4 bg-white border border-[#e5e3dc] rounded-lg overflow-hidden h-fit">
          <div className="px-4 py-3 border-b border-[#eceae3] flex items-center gap-2">
            <Users className="w-4 h-4 text-[#19232f]" />
            <div>
              <h2 className="text-sm font-semibold text-[#111315]">{ot.topVolunteersTitle}</h2>
              <p className="text-[11px] text-[#666b70]">{ot.topVolunteersSub}</p>
            </div>
          </div>
          <div className="divide-y divide-[#eceae3]">
            {topVolunteers.length === 0 ? (
              <p className="px-4 py-5 text-xs text-[#666b70]">{ot.noVolunteerActivity}</p>
            ) : (
              topVolunteers.slice(0, 6).map((vol) => (
                <div key={vol.id} className="px-4 py-2.5 flex items-center justify-between text-xs gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#111315] truncate">{vol.name}</p>
                    <p className="text-[11px] text-[#666b70] font-mono truncate">
                      {vol.wardId} · {vol.turfName}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        vol.cleanCompliance
                          ? 'bg-[#edf5f0] text-[#155739]'
                          : 'bg-[#fdf2f2] text-[#82141c]'
                      }`}
                    >
                      {vol.cleanCompliance ? ot.cleanBadge : `${vol.rejectedCount} ${ot.rejectedBadge}`}
                    </span>
                    <span className="font-mono font-semibold text-[#111315] tabular-nums">
                      {vol.metCount}/{vol.visitsCount}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Field Activity Feed (4 cols) */}
        <div className="lg:col-span-4 bg-white border border-[#e5e3dc] rounded-lg overflow-hidden h-fit">
          <div className="px-4 py-3 border-b border-[#eceae3] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#155739]" />
              <div>
                <h2 className="text-sm font-semibold text-[#111315]">{ot.recentFeedTitle}</h2>
                <p className="text-[11px] text-[#666b70]">{ot.recentFeedSub}</p>
              </div>
            </div>
            {activeRole.allowedTabs.includes('field') && (
              <button
                type="button"
                onClick={() => setActiveTab('field')}
                className="text-xs font-medium text-[#162a45] hover:underline cursor-pointer"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="divide-y divide-[#eceae3]">
            {recentVisits.length === 0 ? (
              <p className="px-4 py-5 text-xs text-[#666b70]">{ot.noRecentFeed}</p>
            ) : (
              recentVisits.slice(0, 7).map((v) => (
                <div key={v.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-[#111315] truncate">{v.houseLabel}</p>
                    <p className="text-[11px] text-[#666b70] font-mono truncate">
                      {v.wardId} · {v.toleId} · {v.volunteerName}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-medium ${
                        v.status === 'met'
                          ? 'bg-[#edf5f0] text-[#155739]'
                          : v.status === 'not_home'
                          ? 'bg-[#fdf5e6] text-[#78490c]'
                          : 'bg-[#fdf2f2] text-[#82141c]'
                      }`}
                    >
                      {t.visitStatuses[v.status] || v.status}
                    </span>
                    <p className="text-[10px] font-mono text-[#767b80] mt-0.5">
                      {(v.timestamp || '').slice(5, 16).replace('T', ' ')}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Ground Issues & Ward 2084 Vote Targets (4 cols) */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-white border border-[#e5e3dc] rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[#eceae3] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#111315]">{ot.groundIssuesWorked}</h2>
              {activeRole.allowedTabs.includes('issues') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('issues')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#162a45] hover:underline cursor-pointer"
                >
                  {ot.openDesk} <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="divide-y divide-[#eceae3]">
              {urgentIssues.slice(0, 3).map((iss) => (
                <div key={iss.id} className="px-4 py-2.5 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#111315] truncate">
                      {iss.wardId} · {lang === 'ne' ? iss.topicNe : iss.topicEn}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-medium shrink-0 ${ISSUE_BADGE[iss.status]}`}>
                      {t.issues.stages[iss.status] || iss.status}
                    </span>
                  </div>
                  <p className="text-[#4a4f55] line-clamp-2">{iss.summaryEn}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#e5e3dc] rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[#eceae3]">
              <h2 className="text-sm font-semibold text-[#111315]">{ot.marginTargetsTitle}</h2>
            </div>
            <div className="divide-y divide-[#eceae3]">
              {visibleWards.map((w) => (
                <div key={w.id} className="px-4 py-2 flex items-center justify-between text-xs">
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
