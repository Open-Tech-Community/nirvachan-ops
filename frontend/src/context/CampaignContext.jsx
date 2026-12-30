import React, { createContext, useContext, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  ROLES,
  CLOCK_SCENARIOS,
  INITIAL_CAMPAIGN_CONFIG,
  INITIAL_WARDS,
  INITIAL_TOLES,
  INITIAL_POLLING_STATIONS,
  INITIAL_VOTERS,
  INITIAL_VISITS,
  INITIAL_ISSUES,
  INITIAL_FOLLOWUPS,
  INITIAL_TRANSACTIONS,
  INITIAL_ADS,
  INITIAL_EVENTS,
  INITIAL_VOLUNTEERS,
  INITIAL_SHIFTS,
  INITIAL_NOTICES,
  INITIAL_INCIDENTS,
  INITIAL_AUDIT_LOGS,
  DEMO_ACCOUNTS,
  PLATFORM_PLANS,
  INITIAL_PLATFORM_TENANTS,
  INITIAL_PLATFORM_INVOICES,
  CANDIDATE_PUBLIC_PROFILE,
  CONSENT_TEXT_NE,
  buildGeoPolygonRing,
  KIRTIPUR_MAP_CENTER,
} from '../data/demoData';
import { TRANSLATIONS } from '../i18n/translations';
import { parseSanitizedVoterCsv, parseGeoJsonToles } from '../utils/importers';
import { buildDashboardSummary } from '../utils/dashboardMetrics';
import {
  apiClient,
  getAuthToken,
  setAuthToken,
  setOnUnauthorized,
  IS_DEMO_MODE,
  OFFLINE_QUEUE_STORAGE_KEY,
} from '../api/client';

const STORAGE_KEY = 'nirvachan_ops_demo_v4';

// Locked for operator only until enabled by developer
export const PLATFORM_CONSOLE_ENABLED = import.meta.env.VITE_PLATFORM_CONSOLE_ENABLED === 'true';

const BASE_PATH = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
const VALID_APP_TABS = ['overview', 'map', 'field', 'voters', 'issues', 'finance', 'events', 'polling', 'reports', 'admin'];
const VALID_PLATFORM_TABS = ['customers', 'billing', 'plans', 'audit'];

function stripBase(pathname) {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';
  if (BASE_PATH && (clean === BASE_PATH || clean.startsWith(`${BASE_PATH}/`))) {
    return clean.slice(BASE_PATH.length) || '/';
  }
  return clean;
}

function withBase(routePath) {
  const normalized = routePath.startsWith('/') ? routePath : `/${routePath}`;
  if (!BASE_PATH) return normalized;
  return normalized === '/' ? `${BASE_PATH}/` : `${BASE_PATH}${normalized}`;
}

function parsePathToRoute(pathname) {
  const clean = stripBase(pathname);
  const parts = clean.split('/').filter(Boolean);

  if (parts[0] === 'public') {
    return { portalView: 'public' };
  }
  if (parts[0] === 'login') {
    return { portalView: 'private', activeTab: 'overview' };
  }
  if (parts[0] === 'platform') {
    const sub = VALID_PLATFORM_TABS.includes(parts[1]) ? parts[1] : 'customers';
    return { portalView: 'platform', platformSubTab: sub };
  }
  if (parts[0] === 'app') {
    const tab = VALID_APP_TABS.includes(parts[1]) ? parts[1] : 'overview';
    return { portalView: 'private', activeTab: tab };
  }
  return { portalView: 'private', activeTab: 'overview', platformSubTab: 'customers' };
}

function getCanonicalPath(state, currentPathname) {
  const stripped = stripBase(currentPathname);
  if (state.portalView === 'public') return withBase('/public');
  if (state.portalView === 'platform') {
    if (!PLATFORM_CONSOLE_ENABLED) return withBase('/platform');
    if (!state.authUser) return withBase('/login');
    return withBase(`/platform/${state.platformSubTab || 'customers'}`);
  }
  if (!state.authUser) {
    return stripped === '/' ? withBase('/') : withBase('/login');
  }
  if (stripped === '/' && state.activeTab === 'overview') {
    return withBase('/');
  }
  return withBase(`/app/${state.activeTab || 'overview'}`);
}

const CampaignContext = createContext(null);

function loadPersistedOfflineQueue() {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function computeLiveNepalClock(electionDateAd = '2027-04-28') {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kathmandu',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  const dateAd = `${parts.year}-${parts.month}-${parts.day}`;
  const hh = Number(parts.hour === '24' ? '00' : parts.hour);
  const mm = Number(parts.minute);
  const time = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const mins = hh * 60 + mm;

  const dNow = new Date(`${dateAd}T00:00:00Z`);
  const dPoll = new Date(`${(electionDateAd || '2027-04-28').slice(0, 10)}T00:00:00Z`);
  const daysToPolling = Math.round((dPoll - dNow) / 86400000);

  let windowState = 'ACTIVE';
  if (daysToPolling > 17) windowState = 'PRE_WINDOW';
  else if (daysToPolling === 0) windowState = 'POLLING_DAY';
  else if (daysToPolling < 0) windowState = 'POST_RESULTS';
  else if (daysToPolling <= 2) windowState = 'SILENCE';
  else if (mins < 7 * 60 || mins > 19 * 60) windowState = 'AFTER_HOURS';

  const allowsEvents = daysToPolling <= 17 && daysToPolling > 2;
  const allowsRealVisits = allowsEvents && mins >= 7 * 60 && mins <= 19 * 60;
  return {
    id: 'LIVE',
    labelEn: `Nepal Time · ${dateAd} ${time}`,
    labelNe: `नेपाल समय · ${dateAd} ${time}`,
    dateAd,
    time,
    daysToPolling,
    windowState,
    allowsRealVisits,
    allowsEvents,
  };
}

function buildInitialState() {
  if (!IS_DEMO_MODE) {
    return {
      lang: 'en',
      authUser: null,
      portalView: 'private',
      platformSubTab: 'customers',
      roleId: 'campaign_manager',
      activeTab: 'overview',
      clockId: 'ACTIVE',
      trainingMode: false,
      offlineMode: false,
      config: {
        campaignId: '',
        campaignNameEn: 'NirvachanOps Campaign Desk',
        campaignNameNe: 'निर्वाचनअप्स अभियान डेस्क',
        localLevelType: 'municipality',
        localLevelNameEn: 'Local Level',
        localLevelNameNe: 'स्थानीय तह',
        districtEn: '',
        districtNe: '',
        partyNameOptional: '',
        electionDateAd: '2027-04-28',
        resultsDateAd: null,
        mayorLimit: 450000,
        wardLimit: 200000,
        twoFactorEnforced: true,
        lastBackupAt: null,
        postsContested: INITIAL_CAMPAIGN_CONFIG.postsContested,
      },
      publicCandidateProfile: null,
      publicFinanceSummary: null,
      publicConsentTextNe: CONSENT_TEXT_NE,
      platformPlans: [],
      platformTenants: [],
      platformInvoices: [],
      wards: [],
      toles: [],
      pollingStations: [],
      voters: [],
      visits: [],
      offlineQueue: loadPersistedOfflineQueue(),
      rejectedVisits: [],
      issues: [],
      followUps: [],
      pendingDeviceWipes: [],
      transactions: [],
      ads: [],
      events: [],
      volunteers: [],
      shifts: [],
      notices: [],
      incidents: [],
      auditLogs: [],
    };
  }

  return {
    lang: 'en',
    authUser: null,
    portalView: 'private',
    platformSubTab: 'customers',
    roleId: 'campaign_manager',
    activeTab: 'overview',
    clockId: 'ACTIVE',
    trainingMode: false,
    offlineMode: false,
    config: INITIAL_CAMPAIGN_CONFIG,
    publicCandidateProfile: CANDIDATE_PUBLIC_PROFILE,
    publicFinanceSummary: null,
    publicConsentTextNe: CONSENT_TEXT_NE,
    platformPlans: PLATFORM_PLANS,
    platformTenants: INITIAL_PLATFORM_TENANTS,
    platformInvoices: INITIAL_PLATFORM_INVOICES,
    wards: INITIAL_WARDS,
    toles: INITIAL_TOLES,
    pollingStations: INITIAL_POLLING_STATIONS,
    voters: INITIAL_VOTERS,
    visits: INITIAL_VISITS,
    offlineQueue: [
      {
        id: 'VIS-Q-01',
        kind: 'visit',
        wardId: 'W3',
        toleId: 'T301',
        houseLabel: 'NG-118 (Offline Day -2)',
        status: 'met',
        volunteerId: 'VOL-01',
        volunteerName: 'Asha Maharjan',
        timestamp: '2027-04-17T14:20:00',
        isTraining: false,
        synced: false,
      },
      {
        id: 'VIS-Q-02',
        kind: 'visit',
        wardId: 'W3',
        toleId: 'T302',
        houseLabel: 'KC-089 (Offline Day -1 · 8:15 PM)',
        status: 'met',
        volunteerId: 'VOL-02',
        volunteerName: 'Rohan Shrestha',
        timestamp: '2027-04-18T20:15:00',
        isTraining: false,
        synced: false,
      },
    ],
    rejectedVisits: [],
    issues: INITIAL_ISSUES,
    followUps: INITIAL_FOLLOWUPS,
    pendingDeviceWipes: [
      { id: 'WIPE-01', kind: 'volunteer_token', target: 'VOL-06 (Deepak Lama)', queuedAt: '2027-04-18 19:05' },
    ],
    transactions: INITIAL_TRANSACTIONS,
    ads: INITIAL_ADS,
    events: INITIAL_EVENTS,
    volunteers: INITIAL_VOLUNTEERS,
    shifts: INITIAL_SHIFTS,
    notices: INITIAL_NOTICES,
    incidents: INITIAL_INCIDENTS,
    auditLogs: INITIAL_AUDIT_LOGS,
  };
}

export function isTimestampAllowedInWindow(timestampStr, electionDateStr) {
  if (!timestampStr || !electionDateStr) return { ok: false, reason: 'Missing timestamp' };
  const datePart = timestampStr.slice(0, 10);
  const timePart = timestampStr.slice(11, 16) || '12:00';
  const [hh, mm] = timePart.split(':').map(Number);
  const mins = hh * 60 + mm;

  const dVisit = new Date(`${datePart}T00:00:00Z`);
  const dPoll = new Date(`${electionDateStr}T00:00:00Z`);
  const daysBefore = Math.round((dPoll - dVisit) / 86400000);

  if (daysBefore > 17) {
    return { ok: false, reason: `Before 17-day campaign window (${daysBefore} days before polling)` };
  }
  if (daysBefore <= 2) {
    return { ok: false, reason: 'Inside 48-hour silence period or after polling' };
  }
  if (mins < 7 * 60 || mins > 19 * 60) {
    return { ok: false, reason: `Outside 7:00 AM – 7:00 PM door-to-door hours (${timePart})` };
  }
  return { ok: true, reason: 'Valid campaign window' };
}

export function CampaignProvider({ children }) {
  const [state, setState] = useState(() => {
    let base = buildInitialState();
    if (IS_DEMO_MODE) {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          const { portalView: _pv, activeTab: _at, platformSubTab: _pst, ...persistedData } = parsed;
          if (Array.isArray(persistedData.toles)) {
            const initialToleById = new Map(INITIAL_TOLES.map((tl) => [tl.id, tl]));
            persistedData.toles = persistedData.toles.map((tl, idx) => {
              if (tl.geoPolygon && tl.geoCenter) return tl;
              const fallback = initialToleById.get(tl.id);
              if (fallback) {
                return { ...tl, geoCenter: fallback.geoCenter, geoPolygon: fallback.geoPolygon };
              }
              const lng = Number((KIRTIPUR_MAP_CENTER[0] + ((idx % 4) - 1.5) * 0.0045).toFixed(5));
              const lat = Number((KIRTIPUR_MAP_CENTER[1] + (Math.floor(idx / 4) - 1) * 0.004).toFixed(5));
              return { ...tl, geoCenter: [lng, lat], geoPolygon: buildGeoPolygonRing(lng, lat) };
            });
          }
          if (Array.isArray(persistedData.pollingStations)) {
            const initialPsById = new Map(INITIAL_POLLING_STATIONS.map((ps) => [ps.id, ps]));
            persistedData.pollingStations = persistedData.pollingStations.map((ps) => {
              const fallback = initialPsById.get(ps.id);
              if (!fallback) return ps;
              return {
                ...fallback,
                ...ps,
                lng: typeof ps.lng === 'number' ? ps.lng : fallback.lng,
                lat: typeof ps.lat === 'number' ? ps.lat : fallback.lat,
              };
            });
          }
          base = { ...base, ...persistedData };
        }
      } catch {
        // ignore storage errors
      }
    }
    const routeOverride = parsePathToRoute(window.location.pathname);
    const merged = { ...base, ...routeOverride };
    const roleObj = ROLES.find((r) => r.id === merged.roleId) || ROLES[0];
    if (!roleObj.allowedTabs.includes(merged.activeTab)) {
      merged.activeTab = roleObj.allowedTabs[0];
    }
    return merged;
  });

  const isPopStateRef = useRef(false);
  const prevRouteRef = useRef({
    portalView: state.portalView,
    authUser: state.authUser,
    activeTab: state.activeTab,
    platformSubTab: state.platformSubTab,
  });
  const [toast, setToast] = useState(null);
  const [dashboardFilters, setDashboardFilters] = useState({
    timeframe: '14d',
    wardId: 'ALL',
    rating: 'ALL',
    includeTraining: false,
  });
  const [serverDashboardSummary, setServerDashboardSummary] = useState(null);

  const notify = useCallback((message, tone = 'info') => {
    setToast({ id: Date.now(), message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  // Persist offlineQueue across refreshes even in Live API Mode
  useEffect(() => {
    try {
      localStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(state.offlineQueue || []));
    } catch {
      // ignore storage errors
    }
  }, [state.offlineQueue]);

  // Persist full demo state in Demo Mode only
  useEffect(() => {
    if (!IS_DEMO_MODE) return;
    try {
      const { portalView: _pv, activeTab: _at, platformSubTab: _pst, ...persistable } = state;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable));
    } catch {
      // ignore storage errors
    }
  }, [state]);

  const hydrateCampaignFromServer = useCallback(async (userObj) => {
    if (userObj?.portal === 'platform' && PLATFORM_CONSOLE_ENABLED) {
      const platData = await apiClient.get('/platform/bootstrap');
      setState((prev) => ({
        ...prev,
        ...platData,
        authUser: userObj,
        portalView: 'platform',
      }));
      return;
    }

    const boot = await apiClient.get('/campaign/bootstrap');
    const roleId = userObj?.roleId || 'campaign_manager';
    const roleObj = ROLES.find((r) => r.id === roleId) || ROLES[0];
    setState((prev) => ({
      ...prev,
      ...boot,
      authUser: userObj || prev.authUser,
      roleId,
      activeTab: roleObj.allowedTabs.includes(prev.activeTab) ? prev.activeTab : roleObj.allowedTabs[0],
    }));
  }, []);

  const hydratePublicFromServer = useCallback(async () => {
    try {
      const pub = await apiClient.get('/public/bootstrap', { skipAuth: true });
      setState((prev) => ({
        ...prev,
        config: { ...prev.config, ...pub.config },
        publicCandidateProfile: pub.candidateProfile || CANDIDATE_PUBLIC_PROFILE,
        publicFinanceSummary: pub.financeSummary || null,
        publicConsentTextNe: pub.consentTextNe || CONSENT_TEXT_NE,
        wards: pub.wards || [],
        pollingStations: pub.pollingStations || [],
        events: pub.events || [],
        issues: pub.issues || [],
      }));
    } catch {
      // ignore initial public fetch failure when offline
    }
  }, []);

  // Register 401 handler & bootstrap Live API session on mount
  useEffect(() => {
    if (IS_DEMO_MODE) return;

    setOnUnauthorized(() => {
      setState((prev) => ({
        ...prev,
        authUser: null,
        portalView: prev.portalView === 'public' ? 'public' : 'private',
      }));
    });

    const token = getAuthToken();
    if (token) {
      (async () => {
        try {
          const me = await apiClient.get('/auth/me');
          await hydrateCampaignFromServer(me.user);
        } catch {
          setAuthToken(null);
          await hydratePublicFromServer();
        }
      })();
    } else {
      hydratePublicFromServer();
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Load public bootstrap whenever entering /public while unauthenticated in Live API mode
  useEffect(() => {
    if (IS_DEMO_MODE) return;
    if (state.portalView === 'public' && !state.authUser) {
      hydratePublicFromServer();
    }
  }, [state.portalView, state.authUser, hydratePublicFromServer]);

  // Sync browser URL path only when navigation state actually changes
  useEffect(() => {
    const currentPath = window.location.pathname;
    const prev = prevRouteRef.current;
    const routeChanged =
      prev.portalView !== state.portalView ||
      prev.authUser !== state.authUser ||
      prev.activeTab !== state.activeTab ||
      prev.platformSubTab !== state.platformSubTab;

    prevRouteRef.current = {
      portalView: state.portalView,
      authUser: state.authUser,
      activeTab: state.activeTab,
      platformSubTab: state.platformSubTab,
    };

    if (!routeChanged) {
      if (stripBase(currentPath).startsWith('/app') && !state.authUser) {
        window.history.replaceState({}, '', withBase('/login'));
      }
      return;
    }

    const targetPath = getCanonicalPath(state, currentPath);
    if (currentPath !== targetPath) {
      if (isPopStateRef.current) {
        window.history.replaceState({}, '', targetPath);
      } else {
        window.history.pushState({}, '', targetPath);
      }
    }
    isPopStateRef.current = false;
  }, [state.portalView, state.authUser, state.activeTab, state.platformSubTab]);

  useEffect(() => {
    const handlePopState = () => {
      isPopStateRef.current = true;
      const route = parsePathToRoute(window.location.pathname);
      if (Object.keys(route).length > 0) {
        setState((prev) => ({ ...prev, ...route }));
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const activeRole = useMemo(
    () => ROLES.find((r) => r.id === state.roleId) || ROLES[0],
    [state.roleId]
  );

  const activeClock = useMemo(() => {
    if (!IS_DEMO_MODE) {
      return computeLiveNepalClock(state.config?.electionDateAd);
    }
    return CLOCK_SCENARIOS.find((c) => c.id === state.clockId) || CLOCK_SCENARIOS[0];
  }, [state.clockId, state.config?.electionDateAd]);

  const t = TRANSLATIONS[state.lang] || TRANSLATIONS.en;
  const currentActorName = state.lang === 'ne' ? activeRole.nameNe : activeRole.nameEn;

  const appendAudit = (prevLogs, action, record, actorOverride) => [
    {
      id: `AUD-${String(prevLogs.length + 1).padStart(3, '0')}`,
      user: actorOverride || currentActorName,
      action,
      record,
      time: `${activeClock.dateAd} ${activeClock.time}`,
    },
    ...prevLogs,
  ];

  const logAudit = (action, record) => {
    if (!IS_DEMO_MODE) {
      if (action === 'EXPORT_REPORT_PDF' || action === 'PRINT_REPORT_PDF') {
        apiClient.post('/reports/pdf-audit', { action, record }).catch(() => {});
      }
    }
    setState((prev) => ({
      ...prev,
      auditLogs: appendAudit(prev.auditLogs, action, record),
    }));
  };

  const setLang = (lang) => setState((prev) => ({ ...prev, lang }));

  const setRoleId = (roleId) => {
    if (!IS_DEMO_MODE && state.authUser && state.authUser.roleId !== roleId) {
      notify('Role is enforced by your authenticated account in Live API mode.', 'warning');
      return;
    }
    const nextRole = ROLES.find((r) => r.id === roleId) || ROLES[0];
    setState((prev) => ({
      ...prev,
      roleId,
      activeTab: nextRole.allowedTabs.includes(prev.activeTab)
        ? prev.activeTab
        : nextRole.allowedTabs[0],
    }));
  };

  const setActiveTab = (activeTab) => {
    if (!activeRole.allowedTabs.includes(activeTab)) return;
    setState((prev) => ({ ...prev, activeTab }));
  };

  const setClockId = (clockId) => setState((prev) => ({ ...prev, clockId }));
  const setTrainingMode = (trainingMode) => setState((prev) => ({ ...prev, trainingMode }));
  const setOfflineMode = (offlineMode) => setState((prev) => ({ ...prev, offlineMode }));

  const resetDemo = () => {
    if (!IS_DEMO_MODE) {
      if (state.authUser) {
        hydrateCampaignFromServer(state.authUser).then(() => notify('Reloaded latest state from server.', 'info'));
      }
      return;
    }
    const fresh = buildInitialState();
    setState(fresh);
    notify('Demo data restored to initial state.', 'success');
  };

  // F6: Update tole rating
  const updateToleRating = async (toleId, rating) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.patch(`/toles/${toleId}/rating`, { rating });
        setState((prev) => ({
          ...prev,
          toles: prev.toles.map((tl) => (tl.id === toleId ? res.tole : tl)),
        }));
        notify(`Tole rating updated to "${rating}".`, 'success');
      } catch (err) {
        notify(err.detail || 'Failed to update tole rating.', 'error');
      }
      return;
    }
    setState((prev) => {
      const target = prev.toles.find((tl) => tl.id === toleId);
      const nextToles = prev.toles.map((tl) =>
        tl.id === toleId
          ? {
              ...tl,
              rating,
              ratedDate: activeClock.dateAd,
              ratedBy: activeRole.nameEn,
            }
          : tl
      );
      return {
        ...prev,
        toles: nextToles,
        auditLogs: appendAudit(
          prev.auditLogs,
          'UPDATE_TOLE_RATING',
          `${toleId} ${target?.nameEn || ''} → ${rating}`
        ),
      };
    });
    notify(`Tole rating updated to "${rating}".`, 'success');
  };

  // F3: Assign turf (enforces max 25 volunteers per team)
  const assignToleTurf = async (toleId, turfTeamName, teamSize) => {
    const size = Number(teamSize);
    if (size < 1 || size > 25) {
      notify('Code of Conduct Rule: Door-to-door turf teams cannot exceed 25 volunteers.', 'error');
      return false;
    }
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.patch(`/toles/${toleId}/turf`, { turfTeamName, teamSize: size });
        setState((prev) => ({
          ...prev,
          toles: prev.toles.map((tl) => (tl.id === toleId ? res.tole : tl)),
        }));
        notify(`Turf "${turfTeamName}" (${size} volunteers) assigned.`, 'success');
        return true;
      } catch (err) {
        notify(err.detail || 'Failed to assign turf.', 'error');
        return false;
      }
    }
    setState((prev) => ({
      ...prev,
      toles: prev.toles.map((tl) =>
        tl.id === toleId ? { ...tl, turfTeamName, teamSize: size } : tl
      ),
      auditLogs: appendAudit(
        prev.auditLogs,
        'ASSIGN_TURF',
        `${toleId} → ${turfTeamName} (${size} volunteers)`
      ),
    }));
    notify(`Turf "${turfTeamName}" (${size} volunteers) assigned.`, 'success');
    return true;
  };

  const applyVisitToToles = (toles, visit) => {
    if (visit.isTraining) return toles;
    return toles.map((tl) => {
      if (tl.id !== visit.toleId) return tl;
      if (visit.status === 'met') return { ...tl, met: tl.met + 1 };
      if (visit.status === 'not_home') return { ...tl, notHome: tl.notHome + 1 };
      if (visit.status === 'do_not_visit') return { ...tl, doNotVisit: tl.doNotVisit + 1 };
      return tl;
    });
  };

  // F3 + F4 + F7: Record household visit
  const recordVisit = async ({ wardId, toleId, houseLabel, status, customTime }) => {
    const timeStr = customTime || activeClock.time;
    const timestamp = `${activeClock.dateAd}T${timeStr}:00`;
    const isTraining = state.trainingMode;
    const clientOfflineId = `OFF-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const visitObj = {
      id: `VIS-${Date.now().toString().slice(-5)}`,
      kind: 'visit',
      wardId,
      toleId,
      houseLabel: houseLabel.trim() || `HH-${Math.floor(100 + Math.random() * 899)}`,
      status,
      volunteerId: state.authUser?.id || (activeRole.id === 'volunteer' ? 'VOL-01' : activeRole.id.toUpperCase()),
      volunteerName: state.authUser?.nameEn || (activeRole.id === 'volunteer' ? 'Asha Maharjan' : activeRole.nameEn),
      timestamp,
      isTraining,
      synced: !state.offlineMode,
      clientOfflineId,
    };

    if (state.offlineMode) {
      setState((prev) => ({
        ...prev,
        offlineQueue: [visitObj, ...prev.offlineQueue],
      }));
      notify(
        `Saved offline on device (${isTraining ? 'TEST' : 'REAL'} · ${timeStr}). Will validate at sync.`,
        'info'
      );
      return { ok: true, queued: true };
    }

    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post('/visits', {
          wardId,
          toleId,
          houseLabel: visitObj.houseLabel,
          status,
          timestamp,
          isTraining,
          clientOfflineId,
        });
        if (res.rejected) {
          setState((prev) => ({
            ...prev,
            rejectedVisits: [res.rejectedVisit, ...prev.rejectedVisits],
          }));
          notify(`Rejected by Campaign Window Lock: ${res.reason}`, 'error');
          return { ok: false, reason: res.reason };
        }
        setState((prev) => ({
          ...prev,
          visits: [res.visit, ...prev.visits],
          toles: prev.toles.map((tl) => (tl.id === res.tole.id ? res.tole : tl)),
        }));
        fetchDashboardSummary();
        notify(
          isTraining
            ? 'Training visit saved [TEST] — excluded from official coverage reports.'
            : `Household visit recorded (${status}).`,
          'success'
        );
        return { ok: true };
      } catch (err) {
        notify(err.detail || 'Failed to record visit.', 'error');
        return { ok: false, reason: err.detail };
      }
    }

    if (!isTraining) {
      const check = isTimestampAllowedInWindow(timestamp, state.config.electionDateAd);
      if (!check.ok) {
        setState((prev) => ({
          ...prev,
          rejectedVisits: [{ ...visitObj, rejectionReason: check.reason }, ...prev.rejectedVisits],
          auditLogs: appendAudit(
            prev.auditLogs,
            'VISIT_REJECTED_WINDOW',
            `${visitObj.houseLabel} (${check.reason})`
          ),
        }));
        notify(`Rejected by Campaign Window Lock: ${check.reason}`, 'error');
        return { ok: false, reason: check.reason };
      }
    }

    setState((prev) => ({
      ...prev,
      visits: [visitObj, ...prev.visits],
      toles: applyVisitToToles(prev.toles, visitObj),
      volunteers: prev.volunteers.map((v) =>
        v.id === visitObj.volunteerId || (v.userId && v.userId === visitObj.volunteerId)
          ? { ...v, lastSync: `${activeClock.dateAd} ${activeClock.time}` }
          : v
      ),
      auditLogs: appendAudit(
        prev.auditLogs,
        isTraining ? 'RECORD_TRAINING_VISIT' : 'RECORD_VISIT',
        `${visitObj.houseLabel} (${status})`
      ),
    }));
    notify(
      isTraining
        ? 'Training visit saved [TEST] — excluded from official coverage reports.'
        : `Household visit recorded (${status}).`,
      'success'
    );
    return { ok: true };
  };

  // F4 + F7 + F9 + F10: Sync offline queue
  const syncOfflineQueue = async () => {
    if (state.offlineMode) {
      notify('Turn off Offline Mode to connect and sync.', 'warning');
      return;
    }

    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post('/sync', {
          queuedVisits: state.offlineQueue.map((item) => ({
            wardId: item.wardId,
            toleId: item.toleId,
            houseLabel: item.houseLabel,
            status: item.status,
            timestamp: item.timestamp,
            isTraining: Boolean(item.isTraining),
            clientOfflineId: item.clientOfflineId || item.id,
          })),
        });
        setState((prev) => ({
          ...prev,
          visits: [...(res.accepted || []), ...prev.visits],
          rejectedVisits: [...(res.rejected || []), ...prev.rejectedVisits],
          toles: res.updatedToles || prev.toles,
          offlineQueue: [],
          pendingDeviceWipes: [],
          volunteers: prev.volunteers.map((v) =>
            v.status === 'deactivated' ? { ...v, devicePendingWipe: false } : v
          ),
        }));
        fetchDashboardSummary();
        notify('Offline sync completed. Window validation & device wipes processed.', 'success');
      } catch (err) {
        notify(err.detail || 'Offline sync failed.', 'error');
      }
      return;
    }

    setState((prev) => {
      let nextToles = [...prev.toles];
      const accepted = [];
      const rejected = [];

      for (const item of prev.offlineQueue) {
        if (item.kind === 'visit') {
          if (item.isTraining) {
            accepted.push({ ...item, synced: true });
          } else {
            const check = isTimestampAllowedInWindow(item.timestamp, prev.config.electionDateAd);
            if (check.ok) {
              accepted.push({ ...item, synced: true });
              nextToles = applyVisitToToles(nextToles, item);
            } else {
              rejected.push({ ...item, synced: false, rejectionReason: check.reason });
            }
          }
        }
      }

      const wipedCount = prev.pendingDeviceWipes.length;
      const summary = `Synced ${accepted.length} valid, rejected ${rejected.length} window-violating, pushed ${wipedCount} device wipe(s).`;

      return {
        ...prev,
        visits: [...accepted, ...prev.visits],
        toles: nextToles,
        rejectedVisits: [...rejected, ...prev.rejectedVisits],
        offlineQueue: [],
        pendingDeviceWipes: [],
        volunteers: prev.volunteers.map((v) => {
          if (v.status === 'deactivated') return { ...v, devicePendingWipe: false };
          const actorId = prev.authUser?.id || (activeRole.id === 'volunteer' ? 'VOL-01' : null);
          if (v.id === actorId || (v.userId && v.userId === actorId)) {
            return { ...v, lastSync: `${activeClock.dateAd} ${activeClock.time}` };
          }
          return v;
        }),
        auditLogs: appendAudit(prev.auditLogs, 'OFFLINE_SYNC_COMPLETE', summary),
      };
    });

    notify('Offline sync completed. Window validation & device wipes processed.', 'success');
  };

  // Log anonymous civic issue
  const addIssue = async ({ wardId, toleId, topicEn, topicNe, summaryEn, priority = 'normal' }) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post('/issues', {
          wardId,
          toleId,
          topicEn,
          topicNe: topicNe || topicEn,
          summaryEn,
          priority,
        });
        setState((prev) => ({
          ...prev,
          issues: [res.issue, ...prev.issues],
        }));
        notify('Ground issue logged to ward triage queue.', 'success');
      } catch (err) {
        notify(err.detail || 'Failed to log issue.', 'error');
      }
      return;
    }

    setState((prev) => {
      const wardObj = prev.wards.find((w) => w.id === wardId);
      const next = {
        id: `ISS-${String(prev.issues.length + 1).padStart(2, '0')}`,
        wardId,
        toleId,
        topicEn,
        topicNe: topicNe || topicEn,
        summaryEn,
        countCurrent: 1,
        countPrev: null,
        date: activeClock.dateAd,
        status: 'reported',
        priority,
        assignedTo: wardObj ? `${wardObj.coordinatorName} (${wardId})` : 'Ward Desk',
        escalatedAgency: 'Pending Triage',
        manifestoPledge: false,
        notes: [
          {
            id: `N-${Date.now().toString().slice(-4)}`,
            author: currentActorName,
            time: `${activeClock.dateAd} ${activeClock.time}`,
            text: 'Logged from ground / resident intake.',
          },
        ],
      };
      return {
        ...prev,
        issues: [next, ...prev.issues],
        auditLogs: appendAudit(prev.auditLogs, 'LOG_CIVIC_ISSUE', `${wardId}/${toleId}: ${topicEn}`),
      };
    });
    notify('Ground issue logged to ward triage queue.', 'success');
  };

  const updateIssueCase = async (issueId, patch) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.patch(`/issues/${issueId}`, patch);
        setState((prev) => ({
          ...prev,
          issues: prev.issues.map((iss) => (iss.id === issueId ? res.issue : iss)),
        }));
        notify(`Updated ${issueId}.`, 'success');
      } catch (err) {
        notify(err.detail || 'Failed to update issue.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      issues: prev.issues.map((iss) => (iss.id === issueId ? { ...iss, ...patch } : iss)),
      auditLogs: appendAudit(
        prev.auditLogs,
        'UPDATE_GROUND_ISSUE',
        `${issueId} → ${Object.entries(patch).map(([k, v]) => `${k}=${v}`).join(', ')}`
      ),
    }));
    notify(`Updated ${issueId}.`, 'success');
  };

  const addIssueNote = async (issueId, text) => {
    if (!text?.trim()) return;
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post(`/issues/${issueId}/notes`, { text: text.trim() });
        setState((prev) => ({
          ...prev,
          issues: prev.issues.map((iss) => (iss.id === issueId ? res.issue : iss)),
        }));
        notify('Field resolution note added.', 'success');
      } catch (err) {
        notify(err.detail || 'Failed to add note.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      issues: prev.issues.map((iss) =>
        iss.id === issueId
          ? {
              ...iss,
              notes: [
                ...(iss.notes || []),
                {
                  id: `N-${Date.now().toString().slice(-4)}`,
                  author: currentActorName,
                  time: `${activeClock.dateAd} ${activeClock.time}`,
                  text: text.trim(),
                },
              ],
            }
          : iss
      ),
      auditLogs: appendAudit(prev.auditLogs, 'ADD_ISSUE_FIELD_NOTE', `${issueId}: ${text.trim().slice(0, 60)}`),
    }));
    notify('Field resolution note added.', 'success');
  };

  const incrementIssueCount = async (issueId) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post(`/issues/${issueId}/mention`, {});
        setState((prev) => ({
          ...prev,
          issues: prev.issues.map((iss) => (iss.id === issueId ? res.issue : iss)),
        }));
        notify('Recorded +1 household mention for this issue.', 'info');
      } catch (err) {
        notify(err.detail || 'Failed to update mention count.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      issues: prev.issues.map((iss) =>
        iss.id === issueId ? { ...iss, countCurrent: iss.countCurrent + 1 } : iss
      ),
    }));
    notify('Recorded +1 household mention for this issue.', 'info');
  };

  // F5 + F9: Add follow-up with Nepali consent
  const addFollowUp = async ({ name, phone, wardId, toleId, topic, consentGiven, consentTextNe }) => {
    if (!consentGiven) {
      notify('Resident consent in Nepali is mandatory before recording follow-up contact details.', 'error');
      return false;
    }
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post('/follow-ups', {
          name,
          phone,
          wardId,
          toleId,
          topic,
          consentGiven: true,
          consentTextNe,
        });
        setState((prev) => ({
          ...prev,
          followUps: [res.followUp, ...prev.followUps],
        }));
        notify('Follow-up saved with timestamped Nepali consent record.', 'success');
        return true;
      } catch (err) {
        notify(err.detail || 'Failed to save follow-up.', 'error');
        return false;
      }
    }
    setState((prev) => ({
      ...prev,
      followUps: [
        {
          id: `FU-${String(prev.followUps.length + 1).padStart(2, '0')}`,
          name,
          phone,
          wardId,
          toleId,
          topic,
          consentGiven: true,
          consentTextNe,
          date: activeClock.dateAd,
          status: 'open',
        },
        ...prev.followUps,
      ],
      auditLogs: appendAudit(prev.auditLogs, 'RECORD_FOLLOWUP_CONSENT', `${wardId}/${toleId} (Consent recorded)`),
    }));
    notify('Follow-up saved with timestamped Nepali consent record.', 'success');
    return true;
  };

  const updateFollowUpStatus = async (id, status) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.patch(`/follow-ups/${id}`, { status });
        setState((prev) => ({
          ...prev,
          followUps: prev.followUps.map((f) => (f.id === id ? res.followUp : f)),
        }));
      } catch (err) {
        notify(err.detail || 'Failed to update follow-up status.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      followUps: prev.followUps.map((f) => (f.id === id ? { ...f, status } : f)),
    }));
  };

  // F9: Delete follow-up on request & propagate wipe to field devices
  const deleteFollowUpOnRequest = async (id) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.del(`/follow-ups/${id}`);
        setState((prev) => ({
          ...prev,
          followUps: prev.followUps.filter((f) => f.id !== id),
          pendingDeviceWipes: res.deviceWipe
            ? [res.deviceWipe, ...prev.pendingDeviceWipes]
            : prev.pendingDeviceWipes,
        }));
        notify('Record erased & queued for removal from all field devices at next sync.', 'warning');
      } catch (err) {
        notify(err.detail || 'Failed to erase follow-up.', 'error');
      }
      return;
    }
    setState((prev) => {
      const target = prev.followUps.find((f) => f.id === id);
      return {
        ...prev,
        followUps: prev.followUps.filter((f) => f.id !== id),
        pendingDeviceWipes: [
          {
            id: `WIPE-${Date.now().toString().slice(-4)}`,
            kind: 'follow_up_erasure',
            target: `${id} (${target?.wardId || ''}/${target?.toleId || ''})`,
            queuedAt: `${activeClock.dateAd} ${activeClock.time}`,
          },
          ...prev.pendingDeviceWipes,
        ],
        auditLogs: appendAudit(
          prev.auditLogs,
          'DATA_ERASURE_REQUEST',
          `Deleted follow-up ${id}; device wipe queued for next sync`
        ),
      };
    });
    notify('Record erased & queued for removal from all field devices at next sync.', 'warning');
  };

  // F9: 30-day post-results bulk erasure
  const executePostResultsErasure = async () => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post('/admin/post-results-erasure', {});
        setState((prev) => ({
          ...prev,
          voters: [],
          visits: [],
          offlineQueue: [],
          rejectedVisits: [],
          followUps: [],
          toles: prev.toles.map((tl) => ({ ...tl, met: 0, notHome: 0, doNotVisit: 0 })),
          pendingDeviceWipes: res.deviceWipe
            ? [res.deviceWipe, ...prev.pendingDeviceWipes]
            : prev.pendingDeviceWipes,
        }));
        notify('30-day post-results data erasure executed. Only anonymized finance, issue & audit summaries remain.', 'success');
      } catch (err) {
        notify(err.detail || 'Erasure failed.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      voters: [],
      visits: [],
      shifts: [],
      offlineQueue: [],
      rejectedVisits: [],
      followUps: [],
      toles: prev.toles.map((tl) => ({ ...tl, met: 0, notHome: 0, doNotVisit: 0 })),
      pendingDeviceWipes: [
        {
          id: `WIPE-ALL-${Date.now().toString().slice(-3)}`,
          kind: 'post_results_30d_erasure',
          target: 'All Voter, Visit & Follow-up Records',
          queuedAt: `${activeClock.dateAd} ${activeClock.time}`,
        },
        ...prev.pendingDeviceWipes,
      ],
      auditLogs: appendAudit(
        prev.auditLogs,
        'POST_RESULTS_30D_ERASURE',
        'Erased all voter roll, household visit, and follow-up records per Privacy Act & 30-day retention policy'
      ),
    }));
    notify('30-day post-results data erasure executed. Only anonymized finance, issue & audit summaries remain.', 'success');
  };

  // F8: Add finance transaction
  const addTransaction = async (tx) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post('/finance/transactions', {
          ...tx,
          amount: Number(tx.amount),
        });
        setState((prev) => ({
          ...prev,
          transactions: [res.transaction, ...prev.transactions],
        }));
        if (res.cashViolationAlert) {
          notify('COMPLIANCE ALERT: Cash support above NPR 25,000 must go through the campaign bank account!', 'error');
        } else {
          notify('Transaction recorded in ledger.', 'success');
        }
      } catch (err) {
        notify(err.detail || 'Failed to add transaction.', 'error');
      }
      return;
    }
    setState((prev) => {
      const nextTx = {
        ...tx,
        id: `TX-${String(prev.transactions.length + 1).padStart(2, '0')}`,
        amount: Number(tx.amount),
        date: tx.date || activeClock.dateAd,
      };
      return {
        ...prev,
        transactions: [nextTx, ...prev.transactions],
        auditLogs: appendAudit(
          prev.auditLogs,
          'ADD_FINANCE_TX',
          `${nextTx.type.toUpperCase()} NPR ${nextTx.amount} (${nextTx.method}) · ${nextTx.candidatePost}`
        ),
      };
    });
    if (tx.type === 'income' && tx.method === 'cash' && Number(tx.amount) > 25000) {
      notify('COMPLIANCE ALERT: Cash support above NPR 25,000 must go through the campaign bank account!', 'error');
    } else {
      notify('Transaction recorded in ledger.', 'success');
    }
  };

  // F13: Add Paid Online Ad
  const addPaidAd = async (ad) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post('/finance/ads', {
          ...ad,
          cost: Number(ad.cost),
        });
        setState((prev) => ({
          ...prev,
          ads: [res.ad, ...prev.ads],
        }));
        notify('Paid online ad registered and included in Finance limit & export.', 'success');
      } catch (err) {
        notify(err.detail || 'Failed to add paid ad.', 'error');
      }
      return;
    }
    setState((prev) => {
      const nextAd = {
        ...ad,
        id: `AD-${String(prev.ads.length + 1).padStart(2, '0')}`,
        cost: Number(ad.cost),
        date: ad.date || activeClock.dateAd,
      };
      return {
        ...prev,
        ads: [nextAd, ...prev.ads],
        auditLogs: appendAudit(
          prev.auditLogs,
          'ADD_PAID_ONLINE_AD',
          `${nextAd.platform}: ${nextAd.title} (NPR ${nextAd.cost})`
        ),
      };
    });
    notify('Paid online ad registered and included in Finance limit & export.', 'success');
  };

  // F12: Add Event
  const addEvent = async (evt) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post('/events', {
          ...evt,
          headcount: Number(evt.headcount),
        });
        setState((prev) => ({
          ...prev,
          events: [res.event, ...prev.events],
        }));
        notify('Campaign event scheduled inside valid campaign window.', 'success');
        return { ok: true };
      } catch (err) {
        notify(err.detail || 'Event blocked.', 'error');
        return { ok: false, reason: err.detail };
      }
    }
    const check = isTimestampAllowedInWindow(`${evt.date}T${evt.time || '10:00'}:00`, state.config.electionDateAd);
    if (!check.ok) {
      notify(`Event Blocked: ${check.reason}`, 'error');
      return { ok: false, reason: check.reason };
    }
    setState((prev) => ({
      ...prev,
      events: [
        {
          ...evt,
          id: `EVT-${String(prev.events.length + 1).padStart(2, '0')}`,
          headcount: Number(evt.headcount),
        },
        ...prev.events,
      ],
      auditLogs: appendAudit(prev.auditLogs, 'SCHEDULE_EVENT', `${evt.titleEn} on ${evt.date}`),
    }));
    notify('Campaign event scheduled inside valid campaign window.', 'success');
    return { ok: true };
  };

  // F14: Send Volunteer Notice
  const sendVolunteerNotice = async (message, channel) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post('/notices', { message, channel });
        setState((prev) => ({
          ...prev,
          notices: [res.notice, ...prev.notices],
        }));
        notify(`Notice dispatched to ${res.notice.recipientsCount} active volunteers via ${channel}.`, 'success');
      } catch (err) {
        notify(err.detail || 'Failed to send notice.', 'error');
      }
      return;
    }
    const activeCount = state.volunteers.filter((v) => v.status === 'active').length;
    setState((prev) => ({
      ...prev,
      notices: [
        {
          id: `NOT-${String(prev.notices.length + 1).padStart(2, '0')}`,
          message,
          channel,
          recipientsCount: activeCount,
          sentAt: `${activeClock.dateAd} ${activeClock.time}`,
        },
        ...prev.notices,
      ],
      auditLogs: appendAudit(
        prev.auditLogs,
        'SEND_VOLUNTEER_NOTICE',
        `Sent via ${channel} to ${activeCount} active volunteers (0 voters)`
      ),
    }));
    notify(`Notice dispatched to ${activeCount} active volunteers via ${channel}.`, 'success');
  };

  // F10: Volunteers management
  const addVolunteer = async ({ name, phone, wardId, turfName }) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post('/volunteers', { name, phone, wardId, turfName });
        setState((prev) => ({
          ...prev,
          volunteers: [res.volunteer, ...prev.volunteers],
        }));
        notify(`Volunteer "${name}" onboarded.`, 'success');
      } catch (err) {
        notify(err.detail || 'Failed to onboard volunteer.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      volunteers: [
        {
          id: `VOL-${String(prev.volunteers.length + 1).padStart(2, '0')}`,
          name,
          phone,
          wardId,
          turfName,
          status: 'active',
          devicePendingWipe: false,
          lastSync: 'Never',
        },
        ...prev.volunteers,
      ],
      auditLogs: appendAudit(prev.auditLogs, 'ONBOARD_VOLUNTEER', `${name} (${wardId} · ${turfName})`),
    }));
    notify(`Volunteer "${name}" onboarded.`, 'success');
  };

  const toggleVolunteerStatus = async (volId) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post(`/volunteers/${volId}/toggle-status`, {});
        setState((prev) => ({
          ...prev,
          volunteers: prev.volunteers.map((v) => (v.id === volId ? res.volunteer : v)),
          pendingDeviceWipes: res.deviceWipe
            ? [res.deviceWipe, ...prev.pendingDeviceWipes]
            : prev.pendingDeviceWipes,
        }));
        notify('Volunteer status updated.', 'info');
      } catch (err) {
        notify(err.detail || 'Failed to toggle volunteer status.', 'error');
      }
      return;
    }
    setState((prev) => {
      const target = prev.volunteers.find((v) => v.id === volId);
      const nextStatus = target?.status === 'active' ? 'deactivated' : 'active';
      const nextWipes =
        nextStatus === 'deactivated'
          ? [
              {
                id: `WIPE-${Date.now().toString().slice(-4)}`,
                kind: 'volunteer_token',
                target: `${volId} (${target?.name})`,
                queuedAt: `${activeClock.dateAd} ${activeClock.time}`,
              },
              ...prev.pendingDeviceWipes,
            ]
          : prev.pendingDeviceWipes;

      return {
        ...prev,
        volunteers: prev.volunteers.map((v) =>
          v.id === volId
            ? { ...v, status: nextStatus, devicePendingWipe: nextStatus === 'deactivated' }
            : v
        ),
        pendingDeviceWipes: nextWipes,
        auditLogs: appendAudit(
          prev.auditLogs,
          nextStatus === 'deactivated' ? 'DEACTIVATE_VOLUNTEER' : 'REACTIVATE_VOLUNTEER',
          `${volId} ${target?.name}${nextStatus === 'deactivated' ? ' (remote sign-out & local wipe queued)' : ''}`
        ),
      };
    });
    notify('Volunteer status updated.', 'info');
  };

  const fetchDashboardSummary = useCallback(
    async (overrideFilters) => {
      const f = overrideFilters || dashboardFilters;
      if (IS_DEMO_MODE || !state.authUser || state.authUser.portal === 'platform') {
        return buildDashboardSummary(state, f, activeClock, activeRole);
      }
      try {
        const params = new URLSearchParams({
          timeframe: f.timeframe || '14d',
          wardId: activeRole.wardRestricted ? activeRole.assignedWardId || 'W3' : f.wardId || 'ALL',
          rating: f.rating || 'ALL',
          includeTraining: String(Boolean(f.includeTraining)),
        });
        const res = await apiClient.get(`/dashboard/summary?${params.toString()}`);
        setServerDashboardSummary(res);
        return res;
      } catch {
        return buildDashboardSummary(state, f, activeClock, activeRole);
      }
    },
    [dashboardFilters, state, activeClock, activeRole]
  );

  useEffect(() => {
    if (IS_DEMO_MODE || !state.authUser || state.authUser.portal === 'platform') return;
    fetchDashboardSummary(dashboardFilters);
  }, [
    state.authUser?.id,
    dashboardFilters.timeframe,
    dashboardFilters.wardId,
    dashboardFilters.rating,
    dashboardFilters.includeTraining,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const checkInShift = async ({ wardId, toleId = null }) => {
    const isTraining = state.trainingMode;
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post('/volunteers/shifts/check-in', {
          wardId,
          toleId: toleId || null,
          isTraining,
        });
        setState((prev) => ({
          ...prev,
          shifts: [res.shift, ...(prev.shifts || [])],
        }));
        fetchDashboardSummary();
        notify('Field shift checked in.', 'success');
        return { ok: true, shift: res.shift };
      } catch (err) {
        notify(err.detail || 'Failed to start field shift.', 'error');
        return { ok: false, reason: err.detail };
      }
    }

    const vol =
      state.volunteers.find((v) => v.userId && v.userId === state.authUser?.id) ||
      state.volunteers.find(
        (v) =>
          v.name.toLowerCase() === (state.authUser?.nameEn || '').split('(')[0].trim().toLowerCase()
      ) ||
      (activeRole.id === 'volunteer' ? state.volunteers.find((v) => v.id === 'VOL-01') : null) ||
      {
        id: activeRole.id === 'volunteer' ? 'VOL-01' : `DESK-${activeRole.id.toUpperCase()}`,
        name: state.authUser?.nameEn?.split('(')[0].trim() || activeRole.nameEn,
      };

    const existingOpen = (state.shifts || []).find(
      (sh) => !sh.endedAt && (sh.volunteerId === vol.id || (state.authUser?.id && sh.userId === state.authUser.id))
    );
    if (existingOpen) {
      notify('An active field shift is already open.', 'warning');
      return { ok: false, reason: 'SHIFT_ALREADY_ACTIVE' };
    }

    const newShift = {
      id: `SHF-${String((state.shifts || []).length + 1).padStart(3, '0')}`,
      volunteerId: vol.id,
      volunteerName: vol.name,
      userId: state.authUser?.id || null,
      wardId,
      toleId: toleId || null,
      startedAt: `${activeClock.dateAd}T${activeClock.time}:00`,
      endedAt: null,
      durationMinutes: 0,
      isTraining,
    };
    setState((prev) => ({
      ...prev,
      shifts: [newShift, ...(prev.shifts || [])],
      volunteers: prev.volunteers.map((v) =>
        v.id === vol.id ? { ...v, lastSync: `${activeClock.dateAd} ${activeClock.time}` } : v
      ),
      auditLogs: appendAudit(
        prev.auditLogs,
        'VOLUNTEER_SHIFT_START',
        `${vol.id} · ${wardId}${toleId ? ` · ${toleId}` : ''}`
      ),
    }));
    notify('Field shift checked in.', 'success');
    return { ok: true, shift: newShift };
  };

  const checkOutShift = async (shiftId = null) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post('/volunteers/shifts/check-out', {
          shiftId: shiftId || null,
        });
        setState((prev) => ({
          ...prev,
          shifts: (prev.shifts || []).map((sh) => (sh.id === res.shift.id ? res.shift : sh)),
        }));
        fetchDashboardSummary();
        notify(`Field shift ended (${res.shift.durationMinutes} min).`, 'success');
        return { ok: true, shift: res.shift };
      } catch (err) {
        notify(err.detail || 'Failed to end field shift.', 'error');
        return { ok: false, reason: err.detail };
      }
    }

    const vol =
      state.volunteers.find((v) => v.userId && v.userId === state.authUser?.id) ||
      state.volunteers.find(
        (v) =>
          v.name.toLowerCase() === (state.authUser?.nameEn || '').split('(')[0].trim().toLowerCase()
      ) ||
      (activeRole.id === 'volunteer' ? state.volunteers.find((v) => v.id === 'VOL-01') : null);

    const openShift = (state.shifts || []).find((sh) => {
      if (sh.endedAt) return false;
      if (shiftId) return sh.id === shiftId;
      if (state.authUser?.id && sh.userId === state.authUser.id) return true;
      if (vol && sh.volunteerId === vol.id) return true;
      return !vol && sh.volunteerId === `DESK-${activeRole.id.toUpperCase()}`;
    });
    if (!openShift) {
      notify('No active open shift found to check out.', 'warning');
      return { ok: false };
    }

    const startedMs = Date.parse(`${openShift.startedAt}Z`);
    const endedIso = `${activeClock.dateAd}T${activeClock.time}:00`;
    const endedMs = Date.parse(`${endedIso}Z`);
    const durationMinutes =
      !Number.isNaN(startedMs) && !Number.isNaN(endedMs)
        ? Math.max(1, Math.floor((endedMs - startedMs) / 60000))
        : 30;
    const closedShift = { ...openShift, endedAt: endedIso, durationMinutes };

    setState((prev) => ({
      ...prev,
      shifts: (prev.shifts || []).map((sh) => (sh.id === openShift.id ? closedShift : sh)),
      auditLogs: appendAudit(
        prev.auditLogs,
        'VOLUNTEER_SHIFT_END',
        `${openShift.id} · ${durationMinutes} min (${openShift.wardId})`
      ),
    }));
    notify(`Field shift ended (${durationMinutes} min).`, 'success');
    return { ok: true, shift: closedShift };
  };

  // F15: Polling desk updates
  const updateStationReport = async (stationId, turnoutReported, status, counts) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.patch(`/polling-stations/${stationId}/report`, {
          turnoutReported: Number(turnoutReported),
          status,
          counts,
        });
        setState((prev) => ({
          ...prev,
          pollingStations: prev.pollingStations.map((ps) => (ps.id === stationId ? res.pollingStation : ps)),
        }));
        notify('Polling station report updated.', 'success');
      } catch (err) {
        notify(err.detail || 'Failed to update polling station report.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      pollingStations: prev.pollingStations.map((ps) =>
        ps.id === stationId
          ? {
              ...ps,
              turnoutReported: Number(turnoutReported),
              status,
              counts: counts || ps.counts,
            }
          : ps
      ),
      auditLogs: appendAudit(prev.auditLogs, 'UPDATE_POLLING_STATION', `${stationId} turnout=${turnoutReported}`),
    }));
    notify('Polling station report updated.', 'success');
  };

  const updateStationTallies = async (stationId, nextCounts) => {
    const sanitized = Object.fromEntries(
      Object.entries(nextCounts || {}).map(([k, v]) => [k, Math.max(0, Number(v) || 0)])
    );
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.patch(`/polling-stations/${stationId}/tallies`, {
          counts: sanitized,
        });
        setState((prev) => ({
          ...prev,
          pollingStations: prev.pollingStations.map((ps) => (ps.id === stationId ? res.pollingStation : ps)),
        }));
        notify('7-position ballot tallies saved.', 'success');
      } catch (err) {
        notify(err.detail || 'Failed to update tallies.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      pollingStations: prev.pollingStations.map((ps) =>
        ps.id === stationId ? { ...ps, counts: { ...ps.counts, ...sanitized } } : ps
      ),
      auditLogs: appendAudit(
        prev.auditLogs,
        'UPDATE_BALLOT_TALLIES',
        `${stationId} mayor=${sanitized.mayor ?? '-'}`
      ),
    }));
    notify('7-position ballot tallies saved.', 'success');
  };

  const updateStationAgent = async (stationId, patch) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.patch(`/polling-stations/${stationId}/agent`, patch);
        setState((prev) => ({
          ...prev,
          pollingStations: prev.pollingStations.map((ps) => (ps.id === stationId ? res.pollingStation : ps)),
        }));
        notify('Polling agent roster updated.', 'success');
      } catch (err) {
        notify(err.detail || 'Failed to update polling agent.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      pollingStations: prev.pollingStations.map((ps) =>
        ps.id === stationId ? { ...ps, ...patch } : ps
      ),
      auditLogs: appendAudit(
        prev.auditLogs,
        'UPDATE_POLLING_AGENT',
        `${stationId} → ${Object.entries(patch).map(([k, v]) => `${k}=${v}`).join(', ')}`
      ),
    }));
    notify('Polling agent roster updated.', 'success');
  };

  const addIncident = async ({ stationId, wardId, severity, title }) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post('/incidents', { stationId, wardId, severity, title });
        setState((prev) => ({
          ...prev,
          incidents: [res.incident, ...prev.incidents],
        }));
        notify('Polling incident logged for observer/legal dispatch.', 'warning');
      } catch (err) {
        notify(err.detail || 'Failed to log incident.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      incidents: [
        {
          id: `INC-${String(prev.incidents.length + 1).padStart(2, '0')}`,
          stationId,
          wardId,
          severity,
          title,
          reportedBy: 'Agent (Outside Station)',
          status: 'open',
          time: activeClock.time,
        },
        ...prev.incidents,
      ],
      auditLogs: appendAudit(prev.auditLogs, 'LOG_POLLING_INCIDENT', `${stationId} [${severity}]: ${title}`),
    }));
    notify('Polling incident logged for observer/legal dispatch.', 'warning');
  };

  const updateIncidentStatus = async (id, status) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.patch(`/incidents/${id}`, { status });
        setState((prev) => ({
          ...prev,
          incidents: prev.incidents.map((i) => (i.id === id ? res.incident : i)),
        }));
      } catch (err) {
        notify(err.detail || 'Failed to update incident status.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      incidents: prev.incidents.map((i) => (i.id === id ? { ...i, status } : i)),
    }));
  };

  // F1: Campaign Setup update
  const updateCampaignConfig = async (patch) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.patch('/campaign/config', patch);
        setState((prev) => ({ ...prev, config: res.config }));
        notify('Campaign configuration saved.', 'success');
      } catch (err) {
        notify(err.detail || 'Failed to save campaign config.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      config: { ...prev.config, ...patch },
      auditLogs: appendAudit(prev.auditLogs, 'UPDATE_CAMPAIGN_SETUP', Object.keys(patch).join(', ')),
    }));
    notify('Campaign configuration saved.', 'success');
  };

  const addWardOrTole = async ({ wardId, nameEn, nameNe, householdsEst, lng, lat }) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post('/toles', {
          wardId,
          nameEn,
          nameNe: nameNe || nameEn,
          householdsEst: Number(householdsEst) || 150,
          lng: Number.isFinite(Number(lng)) && String(lng).trim() !== '' ? Number(lng) : null,
          lat: Number.isFinite(Number(lat)) && String(lat).trim() !== '' ? Number(lat) : null,
        });
        setState((prev) => ({ ...prev, toles: [...prev.toles, res.tole] }));
        notify(`New tole "${nameEn}" added to campaign map.`, 'success');
      } catch (err) {
        notify(err.detail || 'Failed to add tole.', 'error');
      }
      return;
    }
    setState((prev) => {
      const idx = prev.toles.length;
      const col = idx % 3;
      const row = Math.floor(idx / 3) % 3;
      const x = 60 + col * 240;
      const y = 60 + row * 130;

      const wardToles = prev.toles.filter((tl) => tl.wardId === wardId && Array.isArray(tl.geoCenter));
      const baseLng =
        Number.isFinite(Number(lng)) && String(lng).trim() !== ''
          ? Number(lng)
          : wardToles.length > 0
            ? wardToles[0].geoCenter[0] + (wardToles.length % 3) * 0.0036 - 0.0018
            : KIRTIPUR_MAP_CENTER[0] + ((idx % 3) - 1) * 0.004;
      const baseLat =
        Number.isFinite(Number(lat)) && String(lat).trim() !== ''
          ? Number(lat)
          : wardToles.length > 0
            ? wardToles[0].geoCenter[1] + (Math.floor(wardToles.length / 3) + 1) * 0.0032
            : KIRTIPUR_MAP_CENTER[1] + (row - 1) * 0.0035;

      const centerLng = Number(baseLng.toFixed(5));
      const centerLat = Number(baseLat.toFixed(5));

      const newTole = {
        id: `T${idx + 701}`,
        wardId,
        nameEn,
        nameNe: nameNe || nameEn,
        householdsEst: Number(householdsEst) || 150,
        met: 0,
        notHome: 0,
        doNotVisit: 0,
        rating: 'contested',
        ratedDate: activeClock.dateAd,
        ratedBy: activeRole.nameEn,
        turfTeamName: 'Unassigned',
        teamSize: 10,
        polygon: `${x},${y} ${x + 110},${y} ${x + 110},${y + 80} ${x},${y + 80}`,
        cx: x + 55,
        cy: y + 40,
        geoCenter: [centerLng, centerLat],
        geoPolygon: buildGeoPolygonRing(centerLng, centerLat),
      };
      return {
        ...prev,
        toles: [...prev.toles, newTole],
        auditLogs: appendAudit(prev.auditLogs, 'SETUP_ADD_TOLE', `${newTole.id} ${nameEn} (${wardId})`),
      };
    });
    notify(`New tole "${nameEn}" added to campaign map.`, 'success');
  };

  const importVoterRollCsv = async (csvText) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post('/voters/import-csv', { csvText });
        setState((prev) => ({
          ...prev,
          voters: [...prev.voters, ...(res.voters || [])],
        }));
        const strippedMsg =
          res.strippedColumns?.length > 0
            ? ` Stripped PII columns: ${res.strippedColumns.join(', ')}.`
            : '';
        notify(
          `Imported ${res.addedCount} voter record(s) into station finder.${strippedMsg}`,
          res.strippedColumns?.length > 0 ? 'warning' : 'success'
        );
        return res;
      } catch (err) {
        notify(err.detail || 'CSV import failed.', 'error');
        return { ok: false, reason: err.detail };
      }
    }

    const res = parseSanitizedVoterCsv(csvText, state.wards, state.pollingStations);
    if (!res.ok) {
      notify(res.reason, 'error');
      return res;
    }

    let addedCount = 0;
    setState((prev) => {
      const existingNumbers = new Set(prev.voters.map((v) => String(v.voterNumber).trim()));
      const uniqueNew = res.voters.filter((v) => !existingNumbers.has(v.voterNumber));
      addedCount = uniqueNew.length;
      const strippedInfo =
        res.strippedColumns.length > 0
          ? ` (stripped disallowed columns: ${res.strippedColumns.join(', ')})`
          : '';
      return {
        ...prev,
        voters: [...prev.voters, ...uniqueNew],
        auditLogs: appendAudit(
          prev.auditLogs,
          'IMPORT_VOTER_ROLL',
          `Imported ${uniqueNew.length} sanitized voters${strippedInfo}`
        ),
      };
    });

    const strippedMsg =
      res.strippedColumns.length > 0
        ? ` Stripped PII columns: ${res.strippedColumns.join(', ')}.`
        : '';
    notify(
      `Imported ${addedCount} voter record(s) into station finder.${strippedMsg}`,
      res.strippedColumns.length > 0 ? 'warning' : 'success'
    );
    return { ...res, addedCount };
  };

  const importGeoJsonToles = async (rawGeoJson, { replaceExisting = false } = {}) => {
    if (!IS_DEMO_MODE) {
      try {
        let geoObj = rawGeoJson;
        if (typeof rawGeoJson === 'string') geoObj = JSON.parse(rawGeoJson);
        const res = await apiClient.post('/toles/import-geojson', {
          geojson: geoObj,
          replaceExisting,
        });
        setState((prev) => ({
          ...prev,
          toles: replaceExisting ? res.toles : [...prev.toles, ...res.toles],
        }));
        notify(
          `${replaceExisting ? 'Replaced map with' : 'Imported'} ${res.toles.length} GeoJSON tole boundary(ies).`,
          'success'
        );
        return res;
      } catch (err) {
        notify(err.detail || 'GeoJSON import failed.', 'error');
        return { ok: false, reason: err.detail };
      }
    }

    const res = parseGeoJsonToles(rawGeoJson, state.wards, {
      ratedDate: activeClock.dateAd,
      ratedBy: activeRole.nameEn,
      existingCount: replaceExisting ? 0 : state.toles.length,
    });
    if (!res.ok) {
      notify(res.reason, 'error');
      return res;
    }

    setState((prev) => ({
      ...prev,
      toles: replaceExisting ? res.toles : [...prev.toles, ...res.toles],
      auditLogs: appendAudit(
        prev.auditLogs,
        'IMPORT_GEOJSON_TOLES',
        `${replaceExisting ? 'Replaced with' : 'Added'} ${res.toles.length} GeoJSON tole(s)`
      ),
    }));
    notify(
      `${replaceExisting ? 'Replaced map with' : 'Imported'} ${res.toles.length} GeoJSON tole boundary(ies).`,
      'success'
    );
    return res;
  };

  // F11: Update 2084 vote target
  const updateWardTarget = async (wardId, target2084Votes) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.patch(`/wards/${wardId}/target`, {
          target2084Votes: Number(target2084Votes),
        });
        setState((prev) => ({
          ...prev,
          wards: prev.wards.map((w) => (w.id === wardId ? res.ward : w)),
        }));
        notify('2084 vote target updated.', 'success');
      } catch (err) {
        notify(err.detail || 'Failed to update vote target.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      wards: prev.wards.map((w) =>
        w.id === wardId ? { ...w, target2084Votes: Number(target2084Votes) } : w
      ),
      auditLogs: appendAudit(prev.auditLogs, 'UPDATE_VOTE_TARGET', `${wardId} → ${target2084Votes}`),
    }));
    notify('2084 vote target updated.', 'success');
  };

  const triggerManualBackup = async () => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post('/admin/backup', {});
        setState((prev) => ({ ...prev, config: res.config }));
        notify('Encrypted campaign snapshot created & restore checksum verified.', 'success');
      } catch (err) {
        notify(err.detail || 'Backup trigger failed.', 'error');
      }
      return;
    }
    const ts = `${activeClock.dateAd}T${activeClock.time}:00Z`;
    setState((prev) => ({
      ...prev,
      config: { ...prev.config, lastBackupAt: ts },
      auditLogs: appendAudit(prev.auditLogs, 'ENCRYPTED_BACKUP', `Snapshot verified at ${ts}`),
    }));
    notify('Encrypted campaign snapshot created & restore checksum verified.', 'success');
  };

  // Computed metrics
  const metrics = useMemo(() => {
    const totalEst = state.toles.reduce((s, tl) => s + tl.householdsEst, 0);
    const totalMet = state.toles.reduce((s, tl) => s + tl.met, 0);
    const coveragePct = totalEst > 0 ? Math.round((totalMet / totalEst) * 1000) / 10 : 0;

    const spendByPost = {
      Mayor: 0,
      'Deputy Mayor': 0,
      'Ward Chair': 0,
    };
    let totalIncome = 0;
    let totalExpense = 0;
    let missingReceipts = 0;
    const cashAlerts = [];

    for (const tx of state.transactions) {
      if (tx.type === 'income') {
        totalIncome += tx.amount;
        if (tx.method === 'cash' && tx.amount > 25000) {
          cashAlerts.push(tx);
        }
      } else {
        totalExpense += tx.amount;
        if (spendByPost[tx.candidatePost] !== undefined) {
          spendByPost[tx.candidatePost] += tx.amount;
        }
        if (!tx.hasReceipt) missingReceipts += 1;
      }
    }

    let totalAdsSpend = 0;
    for (const ad of state.ads) {
      totalAdsSpend += ad.cost;
      totalExpense += ad.cost;
      if (spendByPost[ad.candidatePost] !== undefined) {
        spendByPost[ad.candidatePost] += ad.cost;
      }
    }

    const mayorLimitPct =
      state.publicFinanceSummary && !state.authUser
        ? state.publicFinanceSummary.mayorLimitPct
        : Math.round((spendByPost.Mayor / (state.config.mayorLimit || 450000)) * 1000) / 10;
    const deputyLimitPct =
      Math.round((spendByPost['Deputy Mayor'] / (state.config.mayorLimit || 450000)) * 1000) / 10;
    const wardLimitPct =
      Math.round((spendByPost['Ward Chair'] / (state.config.wardLimit || 200000)) * 1000) / 10;

    if (state.publicFinanceSummary && !state.authUser) {
      totalAdsSpend = state.publicFinanceSummary.totalAdsSpend;
    }

    const ratingRank = { contested: 0, strong: 1, weak: 2 };
    const priorityToles = [...state.toles]
      .map((tl) => ({
        ...tl,
        coverage: tl.householdsEst > 0 ? tl.met / tl.householdsEst : 0,
      }))
      .sort((a, b) => {
        if (ratingRank[a.rating] !== ratingRank[b.rating]) {
          return ratingRank[a.rating] - ratingRank[b.rating];
        }
        return a.coverage - b.coverage;
      });

    return {
      totalEst,
      totalMet,
      coveragePct,
      spendByPost,
      totalIncome,
      totalExpense,
      totalAdsSpend,
      missingReceipts,
      cashAlerts,
      mayorLimitPct,
      deputyLimitPct,
      wardLimitPct,
      priorityToles,
      openFollowUpsCount: state.followUps.filter((f) => f.status !== 'resolved').length,
      activeVolunteersCount: state.volunteers.filter((v) => v.status === 'active').length,
    };
  }, [state.toles, state.transactions, state.ads, state.config, state.followUps, state.volunteers, state.publicFinanceSummary, state.authUser]);

  const localDashboardSummary = useMemo(
    () => buildDashboardSummary(state, dashboardFilters, activeClock, activeRole),
    [state, dashboardFilters, activeClock, activeRole]
  );

  const dashboardSummary = useMemo(() => {
    if (!IS_DEMO_MODE && serverDashboardSummary) {
      return serverDashboardSummary;
    }
    return localDashboardSummary;
  }, [serverDashboardSummary, localDashboardSummary]);

  const globalAlerts = useMemo(
    () =>
      (!IS_DEMO_MODE && serverDashboardSummary
        ? serverDashboardSummary.alerts
        : localDashboardSummary.alerts) || [],
    [serverDashboardSummary, localDashboardSummary]
  );

  const setPortalView = (portalView) => setState((prev) => ({ ...prev, portalView }));
  const setPlatformSubTab = (platformSubTab) => setState((prev) => ({ ...prev, platformSubTab }));

  const loginWithCredentials = async (email, password, otpCode = '') => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post(
          '/auth/login',
          { email: email.trim(), password, otpCode: otpCode.trim() },
          { skipAuth: true }
        );
        setAuthToken(res.accessToken);
        await hydrateCampaignFromServer(res.user);
        notify(`Signed in as ${res.user.nameEn}`, 'success');
        return { ok: true };
      } catch (err) {
        if (err.status === 403 && err.code === 'PLATFORM_DISABLED') {
          setState((prev) => ({ ...prev, portalView: 'platform' }));
        }
        return {
          ok: false,
          requires2FA: err.code === '2FA_REQUIRED' || Boolean(err.extra?.requires2FA),
          reason: err.detail || 'Authentication failed.',
        };
      }
    }

    const acc = DEMO_ACCOUNTS.find(
      (a) => a.email.toLowerCase() === email.trim().toLowerCase() && a.password === password
    );
    if (!acc) {
      return { ok: false, reason: 'Invalid email or password. Use a Demo Login button or valid demo credentials.' };
    }
    if (acc.requires2FA && otpCode.trim().length < 4) {
      return { ok: false, requires2FA: true, account: acc, reason: 'Enter the 6-digit 2FA verification code (demo code: 208401).' };
    }
    return loginWithAccount(acc, true);
  };

  const loginWithAccount = async (account, otpVerified = true) => {
    if (!account) return { ok: false, reason: 'Account not found' };
    if (!IS_DEMO_MODE) {
      return loginWithCredentials(account.email, account.password, account.requires2FA ? '208401' : '');
    }
    if (account.portal === 'platform' && !PLATFORM_CONSOLE_ENABLED) {
      setState((prev) => ({ ...prev, portalView: 'platform' }));
      notify('Platform panel is locked for operator only. The developer will enable this later.', 'warning');
      return { ok: false, reason: 'This section is for the operator only. The developer will enable this later.' };
    }
    if (account.requires2FA && !otpVerified) {
      return { ok: false, reason: 'Two-factor authentication code is required' };
    }
    const nextPortal = account.portal === 'platform' ? 'platform' : 'private';
    const nextRoleId = account.roleId === 'platform_admin' ? 'campaign_manager' : account.roleId;
    const roleObj = ROLES.find((r) => r.id === nextRoleId) || ROLES[0];

    setState((prev) => ({
      ...prev,
      authUser: {
        id: account.id,
        email: account.email,
        nameEn: account.nameEn,
        nameNe: account.nameNe,
        roleId: account.roleId,
        portal: account.portal,
        tenantId: account.tenantId,
        signedInAt: `${activeClock.dateAd} ${activeClock.time}`,
      },
      portalView: nextPortal,
      roleId: nextRoleId,
      activeTab: roleObj.allowedTabs[0],
      auditLogs: appendAudit(
        prev.auditLogs,
        'USER_SIGN_IN',
        `${account.email} (${account.roleId}) · 2FA=${account.requires2FA ? 'verified' : 'n/a'}`,
        account.nameEn
      ),
    }));
    notify(`Signed in as ${account.nameEn}`, 'success');
    return { ok: true };
  };

  const logout = async () => {
    const prevEmail = state.authUser?.email || 'user';
    if (!IS_DEMO_MODE) {
      try {
        await apiClient.post('/auth/logout', {});
      } catch {
        // ignore logout network errors
      }
      setAuthToken(null);
    }
    setState((prev) => ({
      ...prev,
      authUser: null,
      portalView: 'private',
      auditLogs: IS_DEMO_MODE ? appendAudit(prev.auditLogs, 'USER_SIGN_OUT', `${prevEmail} signed out`) : prev.auditLogs,
    }));
    notify('Signed out securely. Local session cleared.', 'info');
  };

  // Platform Admin actions (Live API when !IS_DEMO_MODE)
  const createPlatformTenant = async (payload) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post('/platform/tenants', payload);
        setState((prev) => ({
          ...prev,
          platformTenants: [res.tenant, ...prev.platformTenants],
          platformInvoices: [res.invoice, ...prev.platformInvoices],
        }));
        notify(`Provisioned isolated tenant ${res.tenant.id} and generated invoice ${res.invoice.id}.`, 'success');
      } catch (err) {
        notify(err.detail || 'Failed to provision tenant.', 'error');
      }
      return;
    }
    const { campaignName, customerType, localLevel, levelTier, province, contactName, contactEmail, planId } = payload;
    const plan = state.platformPlans.find((p) => p.id === planId) || state.platformPlans[1];
    const nextNum = state.platformTenants.length + 1;
    const newId = `CMP-${localLevel.slice(0, 3).toUpperCase()}-2084-0${nextNum}`;
    const newTenant = {
      id: newId,
      campaignName: campaignName.trim(),
      customerType,
      localLevel: localLevel.trim(),
      levelTier,
      province,
      contactName: contactName.trim(),
      contactEmail: contactEmail.trim(),
      planId: plan.id,
      monthlyFeeNpr: plan.monthlyNpr,
      volunteersActive: 1,
      volunteersMax: plan.maxVolunteers,
      smsUsed: 0,
      smsQuota: plan.smsIncluded,
      status: 'active',
      billingStatus: 'pending',
      isolationSchema: `tenant_${newId.toLowerCase().replace(/[^a-z0-9]/g, '_')} (AES-256)`,
      createdAt: activeClock.dateAd,
      lastBackup: `${activeClock.dateAd} 06:00`,
    };
    const newInv = {
      id: `INV-2084-0${state.platformInvoices.length + 11}`,
      tenantId: newId,
      customerName: newTenant.campaignName,
      planName: plan.nameEn,
      period: '2084 Baisakh (Initial Onboarding)',
      amountNpr: plan.monthlyNpr,
      method: 'ConnectIPS (Awaiting Payment)',
      status: 'pending',
      issuedDate: activeClock.dateAd,
      paidDate: null,
    };
    setState((prev) => ({
      ...prev,
      platformTenants: [newTenant, ...prev.platformTenants],
      platformInvoices: [newInv, ...prev.platformInvoices],
      auditLogs: appendAudit(
        prev.auditLogs,
        'PLATFORM_PROVISION_TENANT',
        `${newId} · ${newTenant.campaignName} (${plan.nameEn})`
      ),
    }));
    notify(`Provisioned isolated tenant ${newId} and generated invoice ${newInv.id}.`, 'success');
  };

  const toggleTenantStatus = async (tenantId) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post(`/platform/tenants/${tenantId}/toggle-status`, {});
        setState((prev) => ({
          ...prev,
          platformTenants: prev.platformTenants.map((tn) => (tn.id === tenantId ? res.tenant : tn)),
        }));
        notify(`Tenant ${tenantId} status updated.`, 'info');
      } catch (err) {
        notify(err.detail || 'Failed to update tenant status.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      platformTenants: prev.platformTenants.map((tn) =>
        tn.id === tenantId
          ? { ...tn, status: tn.status === 'suspended' ? 'active' : 'suspended' }
          : tn
      ),
      auditLogs: appendAudit(prev.auditLogs, 'PLATFORM_TOGGLE_TENANT', `Updated status for ${tenantId}`),
    }));
    notify(`Tenant ${tenantId} status updated.`, 'info');
  };

  const topUpTenantSms = async (tenantId, extraSms = 2000) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post(`/platform/tenants/${tenantId}/sms-topup?extra_sms=${extraSms}`, {});
        setState((prev) => ({
          ...prev,
          platformTenants: prev.platformTenants.map((tn) => (tn.id === tenantId ? res.tenant : tn)),
        }));
        notify(`Added +${extraSms.toLocaleString()} SMS credits to ${tenantId}.`, 'success');
      } catch (err) {
        notify(err.detail || 'Failed to top up SMS.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      platformTenants: prev.platformTenants.map((tn) =>
        tn.id === tenantId ? { ...tn, smsQuota: tn.smsQuota + extraSms } : tn
      ),
      auditLogs: appendAudit(prev.auditLogs, 'PLATFORM_SMS_TOPUP', `+${extraSms} SMS credits for ${tenantId}`),
    }));
    notify(`Added +${extraSms.toLocaleString()} SMS credits to ${tenantId}.`, 'success');
  };

  const markInvoicePaid = async (invoiceId, method = 'ConnectIPS') => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post(`/platform/invoices/${invoiceId}/mark-paid`, { method });
        setState((prev) => ({
          ...prev,
          platformInvoices: prev.platformInvoices.map((inv) => (inv.id === invoiceId ? res.invoice : inv)),
        }));
        notify(`Invoice ${invoiceId} marked Paid.`, 'success');
      } catch (err) {
        notify(err.detail || 'Failed to mark invoice paid.', 'error');
      }
      return;
    }
    setState((prev) => {
      const target = prev.platformInvoices.find((inv) => inv.id === invoiceId);
      return {
        ...prev,
        platformInvoices: prev.platformInvoices.map((inv) =>
          inv.id === invoiceId
            ? { ...inv, status: 'paid', method, paidDate: activeClock.dateAd }
            : inv
        ),
        platformTenants: prev.platformTenants.map((tn) =>
          tn.id === target?.tenantId
            ? { ...tn, billingStatus: 'paid', status: tn.status === 'suspended' ? 'active' : tn.status }
            : tn
        ),
        auditLogs: appendAudit(prev.auditLogs, 'PLATFORM_MARK_INVOICE_PAID', `${invoiceId} (${method})`),
      };
    });
    notify(`Invoice ${invoiceId} marked Paid.`, 'success');
  };

  const createPlatformInvoice = async ({ tenantId, planName, period, amountNpr, method }) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post('/platform/invoices', {
          tenantId,
          planName,
          period,
          amountNpr: Number(amountNpr),
          method,
        });
        setState((prev) => ({
          ...prev,
          platformInvoices: [res.invoice, ...prev.platformInvoices],
        }));
        notify(`Issued invoice ${res.invoice.id}.`, 'success');
      } catch (err) {
        notify(err.detail || 'Failed to create invoice.', 'error');
      }
      return;
    }
    const tenant = state.platformTenants.find((tn) => tn.id === tenantId);
    if (!tenant) return;
    const inv = {
      id: `INV-2084-0${state.platformInvoices.length + 11}`,
      tenantId,
      customerName: tenant.campaignName,
      planName,
      period,
      amountNpr: Number(amountNpr),
      method,
      status: 'pending',
      issuedDate: activeClock.dateAd,
      paidDate: null,
    };
    setState((prev) => ({
      ...prev,
      platformInvoices: [inv, ...prev.platformInvoices],
      auditLogs: appendAudit(prev.auditLogs, 'PLATFORM_CREATE_INVOICE', `${inv.id} · NPR ${inv.amountNpr} for ${tenantId}`),
    }));
    notify(`Issued invoice ${inv.id} to ${tenant.campaignName}.`, 'success');
  };

  const updateTenantPlan = async (tenantId, newPlanId) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.patch(`/platform/tenants/${tenantId}`, { planId: newPlanId });
        setState((prev) => ({
          ...prev,
          platformTenants: prev.platformTenants.map((tn) => (tn.id === tenantId ? res.tenant : tn)),
        }));
        notify(`Tenant ${tenantId} plan updated.`, 'success');
      } catch (err) {
        notify(err.detail || 'Failed to change plan.', 'error');
      }
      return;
    }
    const plan = state.platformPlans.find((p) => p.id === newPlanId);
    if (!plan) return;
    setState((prev) => ({
      ...prev,
      platformTenants: prev.platformTenants.map((tn) =>
        tn.id === tenantId
          ? {
              ...tn,
              planId: plan.id,
              monthlyFeeNpr: plan.monthlyNpr,
              volunteersMax: plan.maxVolunteers,
              smsQuota: Math.max(tn.smsQuota, plan.smsIncluded),
            }
          : tn
      ),
      auditLogs: appendAudit(prev.auditLogs, 'PLATFORM_CHANGE_PLAN', `${tenantId} → ${plan.nameEn}`),
    }));
    notify(`Tenant ${tenantId} switched to ${plan.nameEn}.`, 'success');
  };

  const updateTenantDetails = async (tenantId, patch) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.patch(`/platform/tenants/${tenantId}`, patch);
        setState((prev) => ({
          ...prev,
          platformTenants: prev.platformTenants.map((tn) => (tn.id === tenantId ? res.tenant : tn)),
        }));
        notify(`Saved configuration for ${tenantId}.`, 'success');
      } catch (err) {
        notify(err.detail || 'Failed to update tenant.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      platformTenants: prev.platformTenants.map((tn) =>
        tn.id === tenantId ? { ...tn, ...patch } : tn
      ),
      auditLogs: appendAudit(prev.auditLogs, 'PLATFORM_UPDATE_TENANT', `Updated ${tenantId} details`),
    }));
    notify(`Saved configuration for ${tenantId}.`, 'success');
  };

  const runTenantBackup = async (tenantId) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post(`/platform/tenants/${tenantId}/backup`, {});
        setState((prev) => ({
          ...prev,
          platformTenants: prev.platformTenants.map((tn) => (tn.id === tenantId ? res.tenant : tn)),
        }));
        notify(`Encrypted backup & restore checksum verified for ${tenantId}.`, 'success');
      } catch (err) {
        notify(err.detail || 'Tenant backup failed.', 'error');
      }
      return;
    }
    const ts = `${activeClock.dateAd} ${activeClock.time}`;
    setState((prev) => ({
      ...prev,
      platformTenants: prev.platformTenants.map((tn) =>
        tn.id === tenantId ? { ...tn, lastBackup: ts } : tn
      ),
      auditLogs: appendAudit(prev.auditLogs, 'PLATFORM_TENANT_BACKUP', `${tenantId} encrypted snapshot verified at ${ts}`),
    }));
    notify(`Encrypted backup & restore checksum verified for ${tenantId}.`, 'success');
  };

  const sendInvoiceReminder = async (invoiceId) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post(`/platform/invoices/${invoiceId}/remind`, {});
        setState((prev) => ({
          ...prev,
          platformInvoices: prev.platformInvoices.map((inv) => (inv.id === invoiceId ? res.invoice : inv)),
        }));
        notify(`Payment reminder dispatched for ${invoiceId}.`, 'info');
      } catch (err) {
        notify(err.detail || 'Reminder failed.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      platformInvoices: prev.platformInvoices.map((inv) =>
        inv.id === invoiceId ? { ...inv, lastRemindedAt: `${activeClock.dateAd} ${activeClock.time}` } : inv
      ),
      auditLogs: appendAudit(prev.auditLogs, 'PLATFORM_INVOICE_REMINDER', `Payment reminder sent for ${invoiceId}`),
    }));
    notify(`Payment reminder dispatched for ${invoiceId}.`, 'info');
  };

  const voidInvoice = async (invoiceId) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.post(`/platform/invoices/${invoiceId}/void`, {});
        setState((prev) => ({
          ...prev,
          platformInvoices: prev.platformInvoices.map((inv) => (inv.id === invoiceId ? res.invoice : inv)),
        }));
        notify(`Invoice ${invoiceId} voided.`, 'warning');
      } catch (err) {
        notify(err.detail || 'Failed to void invoice.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      platformInvoices: prev.platformInvoices.map((inv) =>
        inv.id === invoiceId ? { ...inv, status: 'void' } : inv
      ),
      auditLogs: appendAudit(prev.auditLogs, 'PLATFORM_VOID_INVOICE', `Voided invoice ${invoiceId}`),
    }));
    notify(`Invoice ${invoiceId} voided.`, 'warning');
  };

  const updatePlanDetails = async (planId, patch) => {
    if (!IS_DEMO_MODE) {
      try {
        const res = await apiClient.patch(`/platform/plans/${planId}`, patch);
        setState((prev) => ({
          ...prev,
          platformPlans: prev.platformPlans.map((p) => (p.id === planId ? res.plan : p)),
        }));
        notify(`Updated subscription plan ${planId}.`, 'success');
      } catch (err) {
        notify(err.detail || 'Failed to update plan.', 'error');
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      platformPlans: prev.platformPlans.map((p) => (p.id === planId ? { ...p, ...patch } : p)),
      auditLogs: appendAudit(prev.auditLogs, 'PLATFORM_UPDATE_PLAN', `Updated ${planId} pricing/quotas`),
    }));
    notify(`Updated subscription plan ${planId}.`, 'success');
  };

  return (
    <CampaignContext.Provider
      value={{
        state,
        t,
        isDemoMode: IS_DEMO_MODE,
        activeRole,
        activeClock,
        metrics,
        dashboardSummary,
        globalAlerts,
        dashboardFilters,
        setDashboardFilters,
        fetchDashboardSummary,
        checkInShift,
        checkOutShift,
        toast,
        setToast,
        notify,
        setLang,
        setRoleId,
        setActiveTab,
        setClockId,
        setTrainingMode,
        setOfflineMode,
        resetDemo,
        logAudit,
        setPortalView,
        setPlatformSubTab,
        loginWithAccount,
        loginWithCredentials,
        logout,
        createPlatformTenant,
        toggleTenantStatus,
        topUpTenantSms,
        markInvoicePaid,
        createPlatformInvoice,
        updateTenantPlan,
        updateTenantDetails,
        runTenantBackup,
        sendInvoiceReminder,
        voidInvoice,
        updatePlanDetails,
        updateToleRating,
        assignToleTurf,
        recordVisit,
        syncOfflineQueue,
        addIssue,
        updateIssueCase,
        addIssueNote,
        incrementIssueCount,
        addFollowUp,
        updateFollowUpStatus,
        deleteFollowUpOnRequest,
        executePostResultsErasure,
        addTransaction,
        addPaidAd,
        addEvent,
        sendVolunteerNotice,
        addVolunteer,
        toggleVolunteerStatus,
        updateStationReport,
        updateStationTallies,
        updateStationAgent,
        addIncident,
        updateIncidentStatus,
        updateCampaignConfig,
        addWardOrTole,
        importVoterRollCsv,
        importGeoJsonToles,
        updateWardTarget,
        triggerManualBackup,
      }}
    >
      {children}
    </CampaignContext.Provider>
  );
}

export function useCampaign() {
  const ctx = useContext(CampaignContext);
  if (!ctx) throw new Error('useCampaign must be used inside CampaignProvider');
  return ctx;
}
