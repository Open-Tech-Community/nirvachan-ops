import { describe, it, expect } from 'vitest';
import { buildDashboardSummary } from '../dashboardMetrics';
import {
  ROLES,
  INITIAL_CAMPAIGN_CONFIG,
  INITIAL_WARDS,
  INITIAL_TOLES,
  INITIAL_POLLING_STATIONS,
  INITIAL_VISITS,
  INITIAL_ISSUES,
  INITIAL_FOLLOWUPS,
  INITIAL_TRANSACTIONS,
  INITIAL_ADS,
  INITIAL_EVENTS,
  INITIAL_VOLUNTEERS,
  INITIAL_SHIFTS,
  INITIAL_INCIDENTS,
} from '../../data/demoData';

const baseState = {
  config: INITIAL_CAMPAIGN_CONFIG,
  wards: INITIAL_WARDS,
  toles: INITIAL_TOLES,
  pollingStations: INITIAL_POLLING_STATIONS,
  visits: INITIAL_VISITS,
  rejectedVisits: [
    {
      id: 'REJ-1',
      wardId: 'W3',
      toleId: 'T302',
      houseLabel: 'KC-999',
      status: 'met',
      volunteerId: 'VOL-02',
      volunteerName: 'Rohan Shrestha',
      timestamp: '2027-04-18T20:15:00',
      isTraining: false,
      synced: false,
      rejectionReason: 'Outside 7:00 AM – 7:00 PM door-to-door hours',
    },
  ],
  issues: INITIAL_ISSUES,
  followUps: INITIAL_FOLLOWUPS,
  transactions: INITIAL_TRANSACTIONS,
  ads: INITIAL_ADS,
  events: INITIAL_EVENTS,
  volunteers: INITIAL_VOLUNTEERS,
  shifts: INITIAL_SHIFTS,
  incidents: INITIAL_INCIDENTS,
  pendingDeviceWipes: [
    { id: 'WIPE-01', kind: 'volunteer_token', target: 'VOL-06', queuedAt: '2027-04-18 19:05' },
  ],
};

const activeClock = { dateAd: '2027-04-19', time: '10:30' };
const managerRole = ROLES.find((r) => r.id === 'campaign_manager');
const ward3Role = ROLES.find((r) => r.id === 'ward_coordinator');
const financeRole = ROLES.find((r) => r.id === 'finance_officer');
const sysAdminRole = ROLES.find((r) => r.id === 'system_admin');

describe('Dashboard Metrics Utility (buildDashboardSummary)', () => {
  it('fills daily series gaps and filters 7d, 14d, and window timeframes accurately', () => {
    const s7 = buildDashboardSummary(baseState, { timeframe: '7d' }, activeClock, managerRole);
    expect(s7.dailySeries).toHaveLength(7);
    expect(s7.dailySeries[0].date).toBe('2027-04-13');
    expect(s7.dailySeries[6].date).toBe('2027-04-19');

    const s14 = buildDashboardSummary(baseState, { timeframe: '14d' }, activeClock, managerRole);
    expect(s14.dailySeries).toHaveLength(14);
    expect(s14.kpis.visitsCount).toBeGreaterThanOrEqual(s7.kpis.visitsCount);

    const sWin = buildDashboardSummary(baseState, { timeframe: 'window' }, activeClock, managerRole);
    expect(sWin.dailySeries[0].date).toBe('2027-04-11');
    expect(sWin.dailySeries[sWin.dailySeries.length - 1].date).toBe('2027-04-19');
    expect(sWin.dailySeries).toHaveLength(9);
  });

  it('computes period-over-period deltas and contact rate accurately', () => {
    const customState = {
      ...baseState,
      visits: [
        // Current 7d (2027-04-13..2027-04-19): 4 visits, 3 met -> 75% contact rate
        { id: 'V1', wardId: 'W3', toleId: 'T301', status: 'met', timestamp: '2027-04-19T10:00:00', isTraining: false },
        { id: 'V2', wardId: 'W3', toleId: 'T301', status: 'met', timestamp: '2027-04-18T10:00:00', isTraining: false },
        { id: 'V3', wardId: 'W3', toleId: 'T301', status: 'met', timestamp: '2027-04-15T10:00:00', isTraining: false },
        { id: 'V4', wardId: 'W3', toleId: 'T301', status: 'not_home', timestamp: '2027-04-14T10:00:00', isTraining: false },
        // Prior 7d (2027-04-06..2027-04-12): 2 visits, 1 met -> +100% visits delta, +200% met delta
        { id: 'V5', wardId: 'W3', toleId: 'T301', status: 'met', timestamp: '2027-04-12T10:00:00', isTraining: false },
        { id: 'V6', wardId: 'W3', toleId: 'T301', status: 'not_home', timestamp: '2027-04-11T10:00:00', isTraining: false },
      ],
    };

    const res = buildDashboardSummary(customState, { timeframe: '7d' }, activeClock, managerRole);
    expect(res.kpis.visitsCount).toBe(4);
    expect(res.kpis.metCount).toBe(3);
    expect(res.kpis.contactRatePct).toBe(75);
    expect(res.kpis.visitsDeltaPct).toBe(100);
    expect(res.kpis.metDeltaPct).toBe(200);
  });

  it('calculates disposition split percentages including rejected visits and handles zero-division', () => {
    const res = buildDashboardSummary(baseState, { timeframe: '14d' }, activeClock, managerRole);
    const { met, notHome, doNotVisit, rejected, totalInteractions } = res.dispositionSplit;
    expect(rejected.count).toBe(1);
    expect(totalInteractions).toBe(met.count + notHome.count + doNotVisit.count + rejected.count);
    expect(met.pct + notHome.pct + doNotVisit.pct + rejected.pct).toBeCloseTo(100, 0);

    const emptyRes = buildDashboardSummary(
      { ...baseState, visits: [], rejectedVisits: [] },
      { timeframe: '14d' },
      activeClock,
      managerRole
    );
    expect(emptyRes.dispositionSplit.totalInteractions).toBe(0);
    expect(emptyRes.dispositionSplit.met.pct).toBe(0);
    expect(emptyRes.kpis.contactRatePct).toBe(0);
  });

  it('computes silence period countdown and pace status (on_track vs behind vs silence)', () => {
    const behindRes = buildDashboardSummary(baseState, { timeframe: '14d' }, activeClock, managerRole);
    expect(behindRes.goalProgress.daysToPolling).toBe(9);
    expect(behindRes.goalProgress.daysToSilence).toBe(7);
    expect(behindRes.goalProgress.silenceStartsDateAd).toBe('2027-04-26');
    expect(behindRes.goalProgress.paceStatus).toBe('behind');

    const smallTargetState = {
      ...baseState,
      toles: [
        {
          ...INITIAL_TOLES[0],
          householdsEst: 130,
          met: 126,
          doNotVisit: 0,
        },
      ],
    };
    const onTrackRes = buildDashboardSummary(smallTargetState, { timeframe: '14d' }, activeClock, managerRole);
    expect(onTrackRes.goalProgress.requiredDailyPace).toBeLessThanOrEqual(onTrackRes.goalProgress.recentDailyAvg);
    expect(onTrackRes.goalProgress.paceStatus).toBe('on_track');

    const silenceRes = buildDashboardSummary(
      baseState,
      { timeframe: '14d' },
      { dateAd: '2027-04-26', time: '11:00' },
      managerRole
    );
    expect(silenceRes.goalProgress.daysToSilence).toBe(0);
    expect(silenceRes.goalProgress.paceStatus).toBe('silence');
  });

  it('enforces ward scoping and role-based alert filtering', () => {
    const w3Res = buildDashboardSummary(
      baseState,
      { timeframe: '14d', wardId: 'W1' },
      activeClock,
      ward3Role
    );
    expect(w3Res.topVolunteers.every((v) => v.wardId === 'W3')).toBe(true);
    expect(w3Res.recentVisits.every((v) => v.wardId === 'W3')).toBe(true);
    expect(w3Res.alerts.some((a) => a.category === 'finance')).toBe(false);
    expect(w3Res.alerts.some((a) => a.id === 'ALT-PENDING-WIPES')).toBe(false);

    const finRes = buildDashboardSummary(baseState, { timeframe: '14d' }, activeClock, financeRole);
    expect(finRes.alerts.every((a) => a.category === 'finance')).toBe(true);

    const sysRes = buildDashboardSummary(baseState, { timeframe: '14d' }, activeClock, sysAdminRole);
    expect(sysRes.alerts.some((a) => a.id === 'ALT-PENDING-WIPES')).toBe(true);
    expect(sysRes.alerts.some((a) => a.category === 'finance')).toBe(false);
  });
});
