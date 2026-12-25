import { daysBetween } from './bsDate';

function inDateRange(dateStr, dateFrom, dateTo) {
  if (!dateStr) return true;
  const clean = dateStr.slice(0, 10);
  if (dateFrom && clean < dateFrom) return false;
  if (dateTo && clean > dateTo) return false;
  return true;
}

/**
 * Filter campaign state and generate deterministic, actionable operational insights
 * for the Reports & Insights page and PDF exports.
 */
export function buildCampaignInsights(state, filters = {}, activeClock = {}) {
  const {
    wardId = 'ALL',
    rating = 'ALL',
    issueStatus = 'ALL',
    post = 'ALL',
    dateFrom = '',
    dateTo = '',
    includeTraining = false,
  } = filters;

  const wards = (state.wards || []).filter((w) => wardId === 'ALL' || w.id === wardId);

  const toles = (state.toles || []).filter((tl) => {
    if (wardId !== 'ALL' && tl.wardId !== wardId) return false;
    if (rating !== 'ALL' && tl.rating !== rating) return false;
    return true;
  });

  const visits = (state.visits || []).filter((v) => {
    if (!includeTraining && v.isTraining) return false;
    if (wardId !== 'ALL' && v.wardId !== wardId) return false;
    if (!inDateRange(v.timestamp, dateFrom, dateTo)) return false;
    return true;
  });

  const issues = (state.issues || []).filter((iss) => {
    if (wardId !== 'ALL' && iss.wardId !== wardId) return false;
    if (issueStatus !== 'ALL' && iss.status !== issueStatus) return false;
    if (!inDateRange(iss.date, dateFrom, dateTo)) return false;
    return true;
  });

  const followUps = (state.followUps || []).filter((f) => {
    if (wardId !== 'ALL' && f.wardId !== wardId) return false;
    if (!inDateRange(f.date, dateFrom, dateTo)) return false;
    return true;
  });

  const transactions = (state.transactions || []).filter((tx) => {
    if (post !== 'ALL' && tx.candidatePost !== post) return false;
    if (!inDateRange(tx.date, dateFrom, dateTo)) return false;
    return true;
  });

  const ads = (state.ads || []).filter((ad) => {
    if (post !== 'ALL' && ad.candidatePost !== post) return false;
    if (!inDateRange(ad.date, dateFrom, dateTo)) return false;
    return true;
  });

  const events = (state.events || []).filter((ev) => {
    if (wardId !== 'ALL' && ev.wardId !== wardId) return false;
    if (!inDateRange(ev.date, dateFrom, dateTo)) return false;
    return true;
  });

  const pollingStations = (state.pollingStations || []).filter(
    (ps) => wardId === 'ALL' || ps.wardId === wardId
  );

  const incidents = (state.incidents || []).filter(
    (inc) => wardId === 'ALL' || inc.wardId === wardId
  );

  // Aggregate coverage
  const totalEst = toles.reduce((s, tl) => s + (tl.householdsEst || 0), 0);
  const totalMet = toles.reduce((s, tl) => s + (tl.met || 0), 0);
  const totalNotHome = toles.reduce((s, tl) => s + (tl.notHome || 0), 0);
  const totalDoNotVisit = toles.reduce((s, tl) => s + (tl.doNotVisit || 0), 0);
  const coveragePct = totalEst > 0 ? Math.round((totalMet / totalEst) * 100) : 0;
  const remainingHouseholds = Math.max(0, totalEst - totalMet - totalDoNotVisit);

  // Priority toles sorted: contested -> strong -> weak, lowest coverage first
  const ratingRank = { contested: 0, strong: 1, weak: 2 };
  const priorityToles = [...toles]
    .map((tl) => ({
      ...tl,
      covPct: tl.householdsEst > 0 ? Math.round((tl.met / tl.householdsEst) * 100) : 0,
    }))
    .sort((a, b) => {
      if (ratingRank[a.rating] !== ratingRank[b.rating]) {
        return ratingRank[a.rating] - ratingRank[b.rating];
      }
      return a.covPct - b.covPct;
    });

  // Finance aggregations
  const totalIncome = transactions
    .filter((tx) => tx.type === 'income')
    .reduce((s, tx) => s + tx.amount, 0);
  const ledgerExpense = transactions
    .filter((tx) => tx.type === 'expense')
    .reduce((s, tx) => s + tx.amount, 0);
  const totalAdsSpend = ads.reduce((s, ad) => s + ad.cost, 0);
  const totalExpense = ledgerExpense + totalAdsSpend;
  const missingReceipts = transactions.filter((tx) => tx.type === 'expense' && !tx.hasReceipt);
  const cashViolations = transactions.filter(
    (tx) => tx.type === 'income' && tx.method === 'cash' && tx.amount > 25000
  );

  const spendByPost = { Mayor: 0, 'Deputy Mayor': 0, 'Ward Chair': 0 };
  for (const tx of transactions) {
    if (tx.type === 'expense' && spendByPost[tx.candidatePost] !== undefined) {
      spendByPost[tx.candidatePost] += tx.amount;
    }
  }
  for (const ad of ads) {
    if (spendByPost[ad.candidatePost] !== undefined) {
      spendByPost[ad.candidatePost] += ad.cost;
    }
  }
  const mayorLimit = state.config?.mayorLimit || 450000;
  const wardLimit = state.config?.wardLimit || 200000;
  const mayorLimitPct = Math.round((spendByPost.Mayor / mayorLimit) * 100);
  const deputyLimitPct = Math.round((spendByPost['Deputy Mayor'] / mayorLimit) * 100);
  const wardLimitPct = Math.round((spendByPost['Ward Chair'] / wardLimit) * 100);

  // Polling aggregations
  const totalRegistered = pollingStations.reduce((s, ps) => s + (ps.registeredVoters || 0), 0);
  const totalTurnout = pollingStations.reduce((s, ps) => s + (ps.turnoutReported || 0), 0);
  const turnoutPct = totalRegistered > 0 ? Math.round((totalTurnout / totalRegistered) * 1000) / 10 : 0;
  const checkedInAgents = pollingStations.filter((ps) => ps.agentCheckedIn).length;
  const muchulkaCount = pollingStations.filter((ps) => ps.muchulkaSigned).length;
  const openIncidents = incidents.filter((inc) => inc.status !== 'resolved');

  // Ward summary rows
  const wardRows = wards.map((w) => {
    const wToles = toles.filter((tl) => tl.wardId === w.id);
    const wEst = wToles.reduce((s, tl) => s + tl.householdsEst, 0);
    const wMet = wToles.reduce((s, tl) => s + tl.met, 0);
    const wCov = wEst > 0 ? Math.round((wMet / wEst) * 100) : 0;
    const wIssuesOpen = issues.filter((iss) => iss.wardId === w.id && iss.status !== 'resolved').length;
    const wStations = pollingStations.filter((ps) => ps.wardId === w.id);
    const wReg = wStations.reduce((s, ps) => s + ps.registeredVoters, 0);
    const wTurn = wStations.reduce((s, ps) => s + ps.turnoutReported, 0);
    const wTurnPct = wReg > 0 ? Math.round((wTurn / wReg) * 100) : 0;
    return {
      ...w,
      toleCount: wToles.length,
      householdsEst: wEst,
      householdsMet: wMet,
      coveragePct: wCov,
      openIssues: wIssuesOpen,
      turnoutPct: wTurnPct,
    };
  });

  // Top issue topics
  const topicMap = new Map();
  for (const iss of issues) {
    const prev = topicMap.get(iss.topicEn) || {
      topicEn: iss.topicEn,
      topicNe: iss.topicNe || iss.topicEn,
      mentions: 0,
      cases: 0,
      urgent: 0,
    };
    prev.mentions += iss.countCurrent || 0;
    prev.cases += 1;
    if (iss.priority === 'urgent' && iss.status !== 'resolved') prev.urgent += 1;
    topicMap.set(iss.topicEn, prev);
  }
  const topTopics = [...topicMap.values()].sort((a, b) => b.mentions - a.mentions);

  // Days left before 48h silence period
  const electionDate = state.config?.electionDateAd || '2027-04-28';
  const currentDate = activeClock?.dateAd || '2027-04-19';
  const daysToPolling = daysBetween(currentDate, electionDate);
  const canvassingDaysLeft = Math.max(0, daysToPolling - 2);
  const neededDailyPace =
    canvassingDaysLeft > 0 ? Math.ceil(remainingHouseholds / canvassingDaysLeft) : remainingHouseholds;

  // Build structured insights
  const insights = [];

  const lowestContested = priorityToles.find((tl) => tl.rating === 'contested');
  if (lowestContested) {
    insights.push({
      id: 'INS-CONTESTED',
      category: 'field',
      severity: lowestContested.covPct < 50 ? 'warning' : 'info',
      titleEn: `Top Contested Priority: ${lowestContested.nameEn} (${lowestContested.wardId})`,
      titleNe: `प्रमुख प्रतिस्पर्धी प्राथमिकता: ${lowestContested.nameNe} (${lowestContested.wardId})`,
      detailEn: `Only ${lowestContested.covPct}% reached (${lowestContested.met}/${lowestContested.householdsEst} houses). Assigned to ${lowestContested.turfTeamName}; ${Math.max(0, lowestContested.householdsEst - lowestContested.met - lowestContested.doNotVisit)} households remain.`,
      detailNe: `अहिलेसम्म ${lowestContested.covPct}% घर मात्र समेटिएको (${lowestContested.met}/${lowestContested.householdsEst})। ${lowestContested.turfTeamName} खटिएको छ; ${Math.max(0, lowestContested.householdsEst - lowestContested.met - lowestContested.doNotVisit)} घर बाँकी छन्।`,
    });
  }

  if (totalEst > 0) {
    insights.push({
      id: 'INS-PACE',
      category: 'field',
      severity: canvassingDaysLeft <= 3 && coveragePct < 70 ? 'critical' : 'positive',
      titleEn: `Canvassing Pace: ${neededDailyPace} households/day needed`,
      titleNe: `घरदैलो गति: दैनिक ${neededDailyPace} घरधुरी आवश्यक`,
      detailEn: `${coveragePct}% overall coverage (${totalMet.toLocaleString()}/${totalEst.toLocaleString()}). With ${canvassingDaysLeft} canvassing day(s) before the 48h silence period, ${remainingHouseholds.toLocaleString()} reachable households remain.`,
      detailNe: `समग्र पहुँच ${coveragePct}% (${totalMet.toLocaleString()}/${totalEst.toLocaleString()}) छ। मौन अवधि सुरु हुन ${canvassingDaysLeft} दिन बाँकी हुँदा ${remainingHouseholds.toLocaleString()} घरधुरी बाँकी छन्।`,
    });
  }

  const urgentOpenIssues = issues.filter((i) => i.priority === 'urgent' && i.status !== 'resolved');
  if (topTopics.length > 0) {
    const top = topTopics[0];
    insights.push({
      id: 'INS-ISSUES',
      category: 'issues',
      severity: urgentOpenIssues.length > 0 ? 'warning' : 'positive',
      titleEn: `Top Resident Issue: ${top.topicEn} (${top.mentions} mentions)`,
      titleNe: `प्रमुख नागरिक समस्या: ${top.topicNe} (${top.mentions} उल्लेख)`,
      detailEn: `${urgentOpenIssues.length} urgent unresolved issue(s) across ${issues.length} filtered case(s); ${followUps.filter((f) => f.status !== 'resolved').length} resident callback(s) remain open.`,
      detailNe: `${issues.length} मुद्दामा ${urgentOpenIssues.length} अत्यावश्यक समस्या समाधान हुन बाँकी छन्; ${followUps.filter((f) => f.status !== 'resolved').length} नागरिक फलो-अप बाँकी छन्।`,
    });
  }

  if (cashViolations.length > 0 || missingReceipts.length > 0 || mayorLimitPct >= 80) {
    insights.push({
      id: 'INS-FINANCE-ALERT',
      category: 'finance',
      severity: cashViolations.length > 0 || mayorLimitPct >= 95 ? 'critical' : 'warning',
      titleEn: `Finance Compliance Watch: Mayor ceiling at ${mayorLimitPct}%`,
      titleNe: `आर्थिक आचारसंहिता निगरानी: प्रमुख खर्च सीमा ${mayorLimitPct}%`,
      detailEn: `${missingReceipts.length} expense(s) missing receipt, ${cashViolations.length} cash donation(s) > NPR 25,000, and ${ads.length} disclosed paid online ad(s) totaling NPR ${totalAdsSpend.toLocaleString('en-IN')}.`,
      detailNe: `${missingReceipts.length} खर्चमा बिल/रसिद छुटेको छ, रु. २५,००० भन्दा बढीका ${cashViolations.length} नगद प्रविष्टि छन् र ${ads.length} अनलाइन विज्ञापनमा रु. ${totalAdsSpend.toLocaleString('en-IN')} खर्च भएको छ।`,
    });
  } else {
    insights.push({
      id: 'INS-FINANCE-OK',
      category: 'finance',
      severity: 'positive',
      titleEn: `Finance & Receipt Compliance Healthy (${mayorLimitPct}% Mayor limit)`,
      titleNe: `आर्थिक तथा रसिद अनुपालन ठीक छ (प्रमुख सीमा ${mayorLimitPct}%)`,
      detailEn: `No > NPR 25,000 cash violations or missing expense receipts in the selected scope. Total spend is NPR ${totalExpense.toLocaleString('en-IN')}.`,
      detailNe: `छानिएको दायरामा रु. २५,००० भन्दा माथिको नगद उल्लङ्घन वा बिल छुटेको प्रविष्टि छैन। कुल खर्च रु. ${totalExpense.toLocaleString('en-IN')} छ।`,
    });
  }

  const pendingAgentStations = pollingStations.filter((ps) => !ps.agentCheckedIn);
  if (pollingStations.length > 0) {
    insights.push({
      id: 'INS-POLLING',
      category: 'polling',
      severity: pendingAgentStations.length > 0 || openIncidents.length > 0 ? 'warning' : 'positive',
      titleEn: `Polling Readiness: ${checkedInAgents}/${pollingStations.length} booth agents checked in`,
      titleNe: `मतदान तयारी: ${checkedInAgents}/${pollingStations.length} केन्द्रमा प्रतिनिधि उपस्थित`,
      detailEn: `Reported turnout ${turnoutPct}% (${totalTurnout.toLocaleString()}/${totalRegistered.toLocaleString()}); ${muchulkaCount} Muchulka signed; ${openIncidents.length} open station incident(s).`,
      detailNe: `कुल मतदान ${turnoutPct}% (${totalTurnout.toLocaleString()}/${totalRegistered.toLocaleString()}); ${muchulkaCount} मुचुल्का हस्ताक्षर; ${openIncidents.length} सक्रिय घटना छन्।`,
    });
  }

  return {
    filtered: {
      wards,
      toles,
      visits,
      issues,
      followUps,
      transactions,
      ads,
      events,
      pollingStations,
      incidents,
    },
    summary: {
      totalEst,
      totalMet,
      totalNotHome,
      totalDoNotVisit,
      coveragePct,
      remainingHouseholds,
      daysToPolling,
      canvassingDaysLeft,
      neededDailyPace,
      totalIncome,
      totalExpense,
      totalAdsSpend,
      missingReceiptsCount: missingReceipts.length,
      cashViolationsCount: cashViolations.length,
      mayorLimitPct,
      deputyLimitPct,
      wardLimitPct,
      spendByPost,
      turnoutPct,
      totalTurnout,
      totalRegistered,
      checkedInAgents,
      muchulkaCount,
      openIncidentsCount: openIncidents.length,
    },
    wardRows,
    priorityToles,
    topTopics,
    insights,
  };
}
