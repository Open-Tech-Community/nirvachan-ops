// Mirrors backend/app/services/dashboard_metrics.py for Live API vs Demo Mode parity.

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseDateStr(val) {
  if (!val) return null;
  const s = String(val).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function toIsoDate(d) {
  return d.toISOString().slice(0, 10);
}

function addDays(d, delta) {
  const next = new Date(d.getTime());
  next.setUTCDate(next.getUTCDate() + delta);
  return next;
}

function diffDays(fromDate, toDate) {
  return Math.round((toDate.getTime() - fromDate.getTime()) / 86400000);
}

function formatDayLabel(isoDate) {
  const [, mm, dd] = isoDate.split('-');
  const mIdx = Number(mm) - 1;
  return `${MONTH_ABBR[mIdx] || mm} ${dd}`;
}

function parseDateTimeMs(val) {
  if (!val || val === 'Never') return null;
  let s = String(val).trim().replace('Z', '');
  if (s.length >= 19 && (s[19] === '+' || s[19] === '-')) {
    s = s.slice(0, 19);
  }
  if (s.includes(' ') && !s.includes('T')) {
    s = s.replace(' ', 'T');
  }
  if (s.length === 16) {
    s = `${s}:00`;
  }
  const ms = Date.parse(`${s.slice(0, 19)}Z`);
  return Number.isNaN(ms) ? null : ms;
}

function pctDelta(curr, prev) {
  if (prev <= 0) return null;
  return Math.round(((curr - prev) / prev) * 1000) / 10;
}

function computeWindowState(clockDate, clockTime, electionDate) {
  const daysToPolling = diffDays(clockDate, electionDate);
  const [hh, mm] = (clockTime || '12:00').split(':').map(Number);
  const mins = (Number.isFinite(hh) ? hh : 12) * 60 + (Number.isFinite(mm) ? mm : 0);
  if (daysToPolling > 17) return 'PRE_WINDOW';
  if (daysToPolling === 0) return 'POLLING_DAY';
  if (daysToPolling < 0) return 'POST_RESULTS';
  if (daysToPolling <= 2) return 'SILENCE';
  if (mins < 7 * 60 || mins > 19 * 60) return 'AFTER_HOURS';
  return 'ACTIVE';
}

function resolvePeriodBounds(timeframe, endDate, electionDate) {
  const tf = (timeframe || '14d').toLowerCase();
  if (tf === '7d') {
    const startDate = addDays(endDate, -6);
    const prevEnd = addDays(startDate, -1);
    const prevStart = addDays(prevEnd, -6);
    return { startDate, endDate, prevStart, prevEnd };
  }
  if (tf === '30d') {
    const startDate = addDays(endDate, -29);
    const prevEnd = addDays(startDate, -1);
    const prevStart = addDays(prevEnd, -29);
    return { startDate, endDate, prevStart, prevEnd };
  }
  if (tf === 'window') {
    const windowStart = addDays(electionDate, -17);
    if (endDate.getTime() < windowStart.getTime()) {
      return {
        startDate: windowStart,
        endDate: addDays(electionDate, -3),
        prevStart: null,
        prevEnd: null,
      };
    }
    const windowEnd = endDate.getTime() <= electionDate.getTime() ? endDate : electionDate;
    return {
      startDate: windowStart,
      endDate: windowEnd.getTime() >= windowStart.getTime() ? windowEnd : windowStart,
      prevStart: null,
      prevEnd: null,
    };
  }
  const startDate = addDays(endDate, -13);
  const prevEnd = addDays(startDate, -1);
  const prevStart = addDays(prevEnd, -13);
  return { startDate, endDate, prevStart, prevEnd };
}

function shiftHoursInRange(shifts, startDate, endDate, clockMs, includeTraining) {
  let totalMinutes = 0;
  const startMs = startDate.getTime();
  const endMs = endDate.getTime();

  for (const sh of shifts) {
    if (!includeTraining && sh.isTraining) continue;
    const sDate = parseDateStr(sh.startedAt);
    if (!sDate) continue;
    const dMs = sDate.getTime();
    if (dMs < startMs || dMs > endMs) continue;

    if (sh.endedAt) {
      totalMinutes += Math.max(0, Number(sh.durationMinutes || 0));
    } else {
      const startedMs = parseDateTimeMs(sh.startedAt);
      if (startedMs !== null && clockMs >= startedMs) {
        totalMinutes += Math.max(1, Math.floor((clockMs - startedMs) / 60000));
      }
    }
  }
  return Math.round((totalMinutes / 60) * 10) / 10;
}

function visitMatchesVolunteer(visit, vol) {
  const vVid = visit.volunteerId || '';
  if (vVid && (vVid === vol.id || (vol.userId && vVid === vol.userId))) {
    return true;
  }
  const vName = (visit.volunteerName || '').trim().toLowerCase();
  const volName = (vol.name || '').trim().toLowerCase();
  if (volName && vName && (vName === volName || vName.startsWith(`${volName} (`))) {
    return true;
  }
  return false;
}

export function buildDashboardSummary(state, filters = {}, activeClock = {}, activeRole = {}) {
  const timeframe = (filters.timeframe || '14d').toLowerCase();
  const wardRestricted = Boolean(activeRole.wardRestricted);
  const wardId = wardRestricted
    ? activeRole.assignedWardId || 'W3'
    : filters.wardId || 'ALL';
  const rating = filters.rating || 'ALL';
  const includeTraining = Boolean(filters.includeTraining);
  const roleId = activeRole.id || state.roleId || 'campaign_manager';
  const allowedTabs = activeRole.allowedTabs || [];

  const config = state.config || {};
  const electionDate = parseDateStr(config.electionDateAd) || parseDateStr('2027-04-28');
  const clockDateStr = activeClock.dateAd || '2027-04-19';
  const clockTimeStr = activeClock.time || '10:30';
  const clockDate = parseDateStr(clockDateStr) || parseDateStr('2027-04-19');
  const clockMs = parseDateTimeMs(`${clockDateStr}T${clockTimeStr}:00`) ?? Date.parse('2027-04-19T10:30:00Z');

  const silenceStart = addDays(electionDate, -2);
  const daysToPolling = diffDays(clockDate, electionDate);
  const daysToSilence = Math.max(0, daysToPolling - 2);
  const windowState = computeWindowState(clockDate, clockTimeStr, electionDate);

  const toles = (state.toles || []).filter(
    (tl) =>
      (wardId === 'ALL' || tl.wardId === wardId) &&
      (rating === 'ALL' || tl.rating === rating)
  );
  const matchingToleIds = new Set(toles.map((tl) => tl.id));

  const totalHouseholdsEst = toles.reduce((s, tl) => s + Number(tl.householdsEst || 0), 0);
  const totalMet = toles.reduce((s, tl) => s + Number(tl.met || 0), 0);
  const totalNotHome = toles.reduce((s, tl) => s + Number(tl.notHome || 0), 0);
  const totalDoNotVisit = toles.reduce((s, tl) => s + Number(tl.doNotVisit || 0), 0);
  const remainingHouseholds = Math.max(0, totalHouseholdsEst - totalMet - totalDoNotVisit);
  const coveragePct =
    totalHouseholdsEst > 0 ? Math.round((totalMet / totalHouseholdsEst) * 1000) / 10 : 0;

  const requiredDailyPace =
    remainingHouseholds > 0
      ? Math.round((remainingHouseholds / Math.max(1, daysToSilence)) * 10) / 10
      : 0;

  const allVisits = (state.visits || []).filter(
    (v) =>
      (includeTraining || !v.isTraining) &&
      (wardId === 'ALL' || v.wardId === wardId) &&
      (rating === 'ALL' || matchingToleIds.has(v.toleId))
  );
  const allRejected = (state.rejectedVisits || []).filter(
    (rv) =>
      (wardId === 'ALL' || rv.wardId === wardId) &&
      (rating === 'ALL' || matchingToleIds.has(rv.toleId))
  );

  // Recent 7-day active average
  const sevenStartMs = addDays(clockDate, -6).getTime();
  const clockDateMs = clockDate.getTime();
  let recentMetCount = 0;
  const recentActiveDays = new Set();
  for (const v of allVisits) {
    const vd = parseDateStr(v.timestamp);
    if (!vd) continue;
    const vdMs = vd.getTime();
    if (vdMs >= sevenStartMs && vdMs <= clockDateMs) {
      recentActiveDays.add(toIsoDate(vd));
      if (v.status === 'met') recentMetCount += 1;
    }
  }
  const recentDailyAvg =
    recentActiveDays.size > 0
      ? Math.round((recentMetCount / recentActiveDays.size) * 10) / 10
      : 0;

  let paceStatus = 'behind';
  if (totalHouseholdsEst > 0 && remainingHouseholds <= 0) {
    paceStatus = 'completed';
  } else if (['SILENCE', 'POLLING_DAY', 'POST_RESULTS'].includes(windowState)) {
    paceStatus = 'silence';
  } else if (windowState === 'PRE_WINDOW') {
    paceStatus = 'pre_window';
  } else if (recentDailyAvg >= requiredDailyPace) {
    paceStatus = 'on_track';
  }

  const goalProgress = {
    totalHouseholdsEst,
    totalMet,
    totalNotHome,
    totalDoNotVisit,
    remainingHouseholds,
    coveragePct,
    daysToPolling,
    daysToSilence,
    windowState,
    silenceStartsDateAd: toIsoDate(silenceStart),
    requiredDailyPace,
    recentDailyAvg,
    paceStatus,
  };

  const { startDate, endDate, prevStart, prevEnd } = resolvePeriodBounds(
    timeframe,
    clockDate,
    electionDate
  );

  const dayBuckets = {};
  let cur = startDate;
  while (cur.getTime() <= endDate.getTime()) {
    dayBuckets[toIsoDate(cur)] = { visits: 0, met: 0, notHome: 0, doNotVisit: 0 };
    cur = addDays(cur, 1);
  }

  const periodVisits = [];
  let prevVisitsCount = 0;
  let prevMetCount = 0;
  const startMs = startDate.getTime();
  const endMs = endDate.getTime();
  const prevStartMs = prevStart ? prevStart.getTime() : null;
  const prevEndMs = prevEnd ? prevEnd.getTime() : null;

  for (const v of allVisits) {
    const vd = parseDateStr(v.timestamp);
    if (!vd) continue;
    const vdMs = vd.getTime();
    if (vdMs >= startMs && vdMs <= endMs) {
      periodVisits.push(v);
      const key = toIsoDate(vd);
      if (dayBuckets[key]) {
        dayBuckets[key].visits += 1;
        if (v.status === 'met') dayBuckets[key].met += 1;
        else if (v.status === 'not_home') dayBuckets[key].notHome += 1;
        else if (v.status === 'do_not_visit') dayBuckets[key].doNotVisit += 1;
      }
    } else if (prevStartMs !== null && prevEndMs !== null && vdMs >= prevStartMs && vdMs <= prevEndMs) {
      prevVisitsCount += 1;
      if (v.status === 'met') prevMetCount += 1;
    }
  }

  const dailySeries = Object.entries(dayBuckets).map(([isoDate, counts]) => ({
    date: isoDate,
    label: formatDayLabel(isoDate),
    ...counts,
  }));

  const visitsCount = periodVisits.length;
  const metCount = periodVisits.filter((v) => v.status === 'met').length;
  const notHomeCount = periodVisits.filter((v) => v.status === 'not_home').length;
  const dnvCount = periodVisits.filter((v) => v.status === 'do_not_visit').length;
  const contactRatePct = visitsCount > 0 ? Math.round((metCount / visitsCount) * 1000) / 10 : 0;

  const periodRejected = allRejected.filter((rv) => {
    const d = parseDateStr(rv.timestamp);
    return d && d.getTime() >= startMs && d.getTime() <= endMs;
  });
  const rejectedCount = periodRejected.length;
  const totalInteractions = metCount + notHomeCount + dnvCount + rejectedCount;

  const splitItem = (c) => ({
    count: c,
    pct: totalInteractions > 0 ? Math.round((c / totalInteractions) * 1000) / 10 : 0,
  });

  const dispositionSplit = {
    met: splitItem(metCount),
    notHome: splitItem(notHomeCount),
    doNotVisit: splitItem(dnvCount),
    rejected: splitItem(rejectedCount),
    totalInteractions,
  };

  const volunteers = (state.volunteers || []).filter(
    (vol) => wardId === 'ALL' || vol.wardId === wardId
  );
  const activeVolunteers = volunteers.filter((vol) => vol.status === 'active');

  const shifts = (state.shifts || []).filter(
    (sh) => wardId === 'ALL' || sh.wardId === wardId
  );
  const openShiftVolIds = new Set(shifts.filter((sh) => !sh.endedAt).map((sh) => sh.volunteerId));

  let onlineNowCount = 0;
  let staleVolunteersCount = 0;
  for (const vol of activeVolunteers) {
    const lastSyncMs = parseDateTimeMs(vol.lastSync || vol.lastSyncAt);
    let isRecentSync = false;
    if (lastSyncMs !== null) {
      const diffSec = (clockMs - lastSyncMs) / 1000;
      if (diffSec >= 0 && diffSec <= 2 * 3600) {
        isRecentSync = true;
      }
      if (diffSec > 24 * 3600) {
        staleVolunteersCount += 1;
      }
    } else {
      staleVolunteersCount += 1;
    }
    if (openShiftVolIds.has(vol.id) || isRecentSync) {
      onlineNowCount += 1;
    }
  }

  const volunteerHours = shiftHoursInRange(shifts, startDate, endDate, clockMs, includeTraining);
  const prevVolunteerHours =
    prevStart && prevEnd
      ? shiftHoursInRange(shifts, prevStart, prevEnd, clockMs, includeTraining)
      : 0;

  const kpis = {
    visitsCount,
    visitsDeltaPct: prevStart ? pctDelta(visitsCount, prevVisitsCount) : null,
    metCount,
    metDeltaPct: prevStart ? pctDelta(metCount, prevMetCount) : null,
    contactRatePct,
    activeVolunteersCount: activeVolunteers.length,
    onlineNowCount,
    volunteerHours,
    volunteerHoursDeltaPct: prevStart ? pctDelta(volunteerHours, prevVolunteerHours) : null,
  };

  const topVolunteers = activeVolunteers
    .map((vol) => {
      const vList = periodVisits.filter((v) => visitMatchesVolunteer(v, vol));
      const rList = periodRejected.filter((rv) => visitMatchesVolunteer(rv, vol));
      const vMet = vList.filter((v) => v.status === 'met').length;
      return {
        id: vol.id,
        name: vol.name,
        wardId: vol.wardId,
        turfName: vol.turfName,
        visitsCount: vList.length,
        metCount: vMet,
        rejectedCount: rList.length,
        cleanCompliance: rList.length === 0,
        lastSyncAt: vol.lastSync || 'Never',
      };
    })
    .sort((a, b) => {
      if (b.metCount !== a.metCount) return b.metCount - a.metCount;
      if (a.rejectedCount !== b.rejectedCount) return a.rejectedCount - b.rejectedCount;
      if (b.visitsCount !== a.visitsCount) return b.visitsCount - a.visitsCount;
      return a.name.localeCompare(b.name);
    })
    .slice(0, 8);

  const recentVisits = [...allVisits]
    .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''))
    .slice(0, 10);

  const pendingWipesCount = (state.pendingDeviceWipes || []).length;
  const followUps = (state.followUps || []).filter(
    (fu) => wardId === 'ALL' || fu.wardId === wardId
  );
  const overdueFollowUps = followUps.filter((fu) => {
    if (fu.status === 'resolved') return false;
    const d = parseDateStr(fu.date);
    return d && diffDays(d, clockDate) >= 2;
  });

  const issues = (state.issues || []).filter(
    (iss) => wardId === 'ALL' || iss.wardId === wardId
  );
  const urgentIssues = issues.filter(
    (iss) => iss.priority === 'urgent' && iss.status !== 'resolved'
  );

  const stations = (state.pollingStations || []).filter(
    (ps) => wardId === 'ALL' || ps.wardId === wardId
  );
  const stationsTotal = stations.length;
  const stationsWithAgent = stations.filter((ps) => (ps.agentName || '').trim()).length;
  const stationsCheckedIn = stations.filter((ps) => ps.agentCheckedIn).length;
  const stationsMuchulkaSigned = stations.filter((ps) => ps.muchulkaSigned).length;

  const incidents = (state.incidents || []).filter(
    (inc) => wardId === 'ALL' || inc.wardId === wardId
  );
  const openIncidents = incidents.filter((inc) => inc.status !== 'resolved');

  const events = (state.events || []).filter(
    (ev) => wardId === 'ALL' || ev.wardId === wardId
  );
  const nearSilenceFloorMs = addDays(silenceStart, -1).getTime();
  const electionDateMs = electionDate.getTime();
  const eventsNearSilenceCount = events.filter((ev) => {
    const d = parseDateStr(ev.date);
    return d && d.getTime() >= nearSilenceFloorMs && d.getTime() <= electionDateMs;
  }).length;

  const canFinance = ['campaign_manager', 'candidate', 'finance_officer'].includes(roleId);
  const transactions = canFinance ? state.transactions || [] : [];
  const ads = canFinance ? state.ads || [] : [];
  const missingReceipts = transactions.filter((tx) => tx.type === 'expense' && !tx.hasReceipt);
  const cashViolations = transactions.filter(
    (tx) => tx.type === 'income' && tx.method === 'cash' && Number(tx.amount || 0) > 25000
  );
  const mayorSpend =
    transactions
      .filter((tx) => tx.type === 'expense' && tx.candidatePost === 'Mayor')
      .reduce((s, tx) => s + Number(tx.amount || 0), 0) +
    ads
      .filter((ad) => ad.candidatePost === 'Mayor')
      .reduce((s, ad) => s + Number(ad.cost || 0), 0);
  const mayorLimit = Number(config.mayorLimit || 450000);
  const mayorLimitPct = mayorLimit > 0 ? Math.round((mayorSpend / mayorLimit) * 1000) / 10 : 0;

  const alerts = [];
  const canField = ['campaign_manager', 'ward_coordinator', 'volunteer'].includes(roleId);
  const canIssues = allowedTabs.includes('issues');
  const canAdmin = ['campaign_manager', 'system_admin'].includes(roleId);
  const canPolling = ['campaign_manager', 'candidate', 'polling_desk'].includes(roleId);

  if (canField && allRejected.length > 0) {
    alerts.push({
      id: 'ALT-REJECTED-VISITS',
      severity: 'warning',
      category: 'field',
      titleEn: `${allRejected.length} visit(s) rejected by Window Lock`,
      titleNe: `${allRejected.length} भेटघाट समय-सीमा नियमले अस्वीकृत`,
      detailEn: 'Logged outside 7 AM–7 PM or during silence period; review in Field Log.',
      detailNe: 'बिहान ७–बेलुका ७ बाहिर वा मौन अवधिमा दर्ता भएका प्रविष्टि जाँच गर्नुहोस्।',
      targetTab: 'field',
      count: allRejected.length,
    });
  }

  if (canFinance) {
    if (cashViolations.length > 0) {
      alerts.push({
        id: 'ALT-CASH-VIOLATION',
        severity: 'critical',
        category: 'finance',
        titleEn: `${cashViolations.length} cash contribution(s) > NPR 25,000`,
        titleNe: `रु. २५,००० भन्दा बढीका ${cashViolations.length} नगद चन्दा`,
        detailEn: 'Contributions above NPR 25,000 must route through the campaign bank account.',
        detailNe: 'रु. २५,००० माथिको सहयोग अभियान बैंक खातामा जम्मा गर्नुपर्छ।',
        targetTab: 'finance',
        count: cashViolations.length,
      });
    }
    if (missingReceipts.length > 0) {
      alerts.push({
        id: 'ALT-MISSING-RECEIPTS',
        severity: 'warning',
        category: 'finance',
        titleEn: `${missingReceipts.length} expense(s) missing receipt`,
        titleNe: `${missingReceipts.length} खर्चमा बिल/रसिद छुटेको`,
        detailEn: 'Attach vendor bills or voucher numbers to maintain audit readiness.',
        detailNe: 'लेखापरीक्षण तयारीका लागि बिल वा भौचर नम्बर अद्यावधिक गर्नुहोस्।',
        targetTab: 'finance',
        count: missingReceipts.length,
      });
    }
    if (mayorLimitPct >= 80) {
      alerts.push({
        id: 'ALT-SPEND-CEILING',
        severity: mayorLimitPct >= 95 ? 'critical' : 'warning',
        category: 'finance',
        titleEn: `Mayor spend ceiling at ${mayorLimitPct}%`,
        titleNe: `प्रमुख खर्च सीमा ${mayorLimitPct}% पुग्यो`,
        detailEn: 'Statutory campaign expenditure limit watch triggered (>= 80%).',
        detailNe: 'निर्वाचन आचारसंहिता खर्च सीमाको ८०% नाघेको छ।',
        targetTab: 'finance',
        count: 1,
      });
    }
  }

  if (canIssues) {
    if (urgentIssues.length > 0) {
      alerts.push({
        id: 'ALT-URGENT-ISSUES',
        severity: 'critical',
        category: 'issues',
        titleEn: `${urgentIssues.length} urgent unresolved ground issue(s)`,
        titleNe: `${urgentIssues.length} अत्यावश्यक नागरिक समस्या बाँकी`,
        detailEn: 'Prioritize ward triage or agency escalation before silence period.',
        detailNe: 'मौन अवधि अघि वडा समन्वय वा निकायमा पठाउन प्राथमिकता दिनुहोस्।',
        targetTab: 'issues',
        count: urgentIssues.length,
      });
    }
    if (overdueFollowUps.length > 0) {
      alerts.push({
        id: 'ALT-OVERDUE-FOLLOWUPS',
        severity: 'warning',
        category: 'issues',
        titleEn: `${overdueFollowUps.length} resident callback(s) > 48h open`,
        titleNe: `${overdueFollowUps.length} नागरिक फलो-अप ४८ घण्टा नाघे`,
        detailEn: 'Consented resident callbacks awaiting ward coordinator response.',
        detailNe: 'मञ्जुरी प्राप्त नागरिक फलो-अप कल प्रतीक्षामा छन्।',
        targetTab: 'issues',
        count: overdueFollowUps.length,
      });
    }
  }

  if (canAdmin && pendingWipesCount > 0) {
    alerts.push({
      id: 'ALT-PENDING-WIPES',
      severity: 'critical',
      category: 'admin',
      titleEn: `${pendingWipesCount} pending offline device wipe(s)`,
      titleNe: `${pendingWipesCount} डिभाइस डाटा वाइप प्रतीक्षारत`,
      detailEn: 'Deactivated volunteer or erasure wipes queued for next device sync.',
      detailNe: 'निष्क्रिय स्वयंसेवक वा डाटा मेटाउने आदेश अर्को सिंकमा लागू हुनेछ।',
      targetTab: 'admin',
      count: pendingWipesCount,
    });
  }

  if ((canAdmin || roleId === 'ward_coordinator') && staleVolunteersCount > 0) {
    alerts.push({
      id: 'ALT-STALE-SYNC',
      severity: 'info',
      category: 'admin',
      titleEn: `${staleVolunteersCount} volunteer(s) > 24h without sync`,
      titleNe: `${staleVolunteersCount} स्वयंसेवकले २४ घण्टादेखि सिंक गरेका छैनन्`,
      detailEn: 'Check offline device connectivity to flush queued household visits.',
      detailNe: 'अफलाइन घरदैलो विवरण सिंक गर्न डिभाइस जडान जाँच गर्नुहोस्।',
      targetTab: canAdmin ? 'admin' : 'field',
      count: staleVolunteersCount,
    });
  }

  if (canPolling && openIncidents.length > 0) {
    alerts.push({
      id: 'ALT-POLLING-INCIDENTS',
      severity: 'warning',
      category: 'polling',
      titleEn: `${openIncidents.length} open polling station incident(s)`,
      titleNe: `${openIncidents.length} मतदान केन्द्र घटना सक्रिय छन्`,
      detailEn: 'Monitor booth escalations and agent check-ins in Polling Desk.',
      detailNe: 'मतदान डेस्कमा केन्द्र घटना र प्रतिनिधि उपस्थिति निगरानी गर्नुहोस्।',
      targetTab: 'polling',
      count: openIncidents.length,
    });
  }

  const checklist = [];
  if (roleId !== 'system_admin') {
    checklist.push({
      id: 'CHK-AGENTS',
      labelEn: 'Booth Agents Checked In',
      labelNe: 'मतदान प्रतिनिधि उपस्थित',
      status:
        stationsTotal > 0 && stationsCheckedIn === stationsTotal
          ? 'pass'
          : stationsCheckedIn > 0
          ? 'warn'
          : 'fail',
      valueText: `${stationsCheckedIn}/${stationsTotal}`,
      targetTab: allowedTabs.includes('polling') ? 'polling' : 'overview',
    });
    checklist.push({
      id: 'CHK-MUCHULKA',
      labelEn: 'Muchulka Readiness Signed',
      labelNe: 'मुचुल्का हस्ताक्षर तयारी',
      status:
        stationsTotal > 0 && stationsMuchulkaSigned === stationsTotal
          ? 'pass'
          : stationsMuchulkaSigned > 0
          ? 'warn'
          : 'fail',
      valueText: `${stationsMuchulkaSigned}/${stationsTotal}`,
      targetTab: allowedTabs.includes('polling') ? 'polling' : 'overview',
    });
  }
  checklist.push({
    id: 'CHK-STALE-SYNC',
    labelEn: 'Volunteer Sync Freshness (>24h)',
    labelNe: 'स्वयंसेवक सिंक अवस्था (>२४ घण्टा)',
    status: staleVolunteersCount === 0 ? 'pass' : 'warn',
    valueText: `${staleVolunteersCount} stale`,
    targetTab: allowedTabs.includes('admin')
      ? 'admin'
      : allowedTabs.includes('field')
      ? 'field'
      : 'overview',
  });
  if (canAdmin) {
    checklist.push({
      id: 'CHK-WIPES',
      labelEn: 'Pending Remote Device Wipes',
      labelNe: 'प्रतीक्षारत रिमोट डिभाइस वाइप',
      status: pendingWipesCount === 0 ? 'pass' : 'fail',
      valueText: `${pendingWipesCount} queued`,
      targetTab: 'admin',
    });
  }
  if (canIssues) {
    checklist.push({
      id: 'CHK-FOLLOWUPS',
      labelEn: 'Overdue Callbacks (>48h)',
      labelNe: 'ढिला भएका नागरिक फलो-अप (>४८ घण्टा)',
      status: overdueFollowUps.length === 0 ? 'pass' : 'warn',
      valueText: `${overdueFollowUps.length} open`,
      targetTab: 'issues',
    });
  }

  return {
    goalProgress,
    kpis,
    dailySeries,
    dispositionSplit,
    topVolunteers,
    recentVisits,
    alerts,
    readiness: {
      staleVolunteersCount,
      pendingWipesCount,
      overdueFollowUpsCount: overdueFollowUps.length,
      stationsTotal,
      stationsWithAgent,
      stationsCheckedIn,
      stationsMuchulkaSigned,
      openPollingIncidents: openIncidents.length,
      eventsNearSilenceCount,
      checklist,
    },
  };
}
