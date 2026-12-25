import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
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
  INITIAL_NOTICES,
  INITIAL_INCIDENTS,
  INITIAL_AUDIT_LOGS,
  DEMO_ACCOUNTS,
  PLATFORM_PLANS,
  INITIAL_PLATFORM_TENANTS,
  INITIAL_PLATFORM_INVOICES,
  buildGeoPolygonRing,
  KIRTIPUR_MAP_CENTER,
} from '../data/demoData';
import { TRANSLATIONS } from '../i18n/translations';
import { parseSanitizedVoterCsv, parseGeoJsonToles } from '../utils/importers';

const STORAGE_KEY = 'nirvachan_ops_demo_v4';

// Locked for operator only until enabled by developer
export const PLATFORM_CONSOLE_ENABLED = false;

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
  // Root path "/" (or unknown path) always resolves to default landing view, never last visited page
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
    // Keep root "/" at "/" when landing on root instead of forcing "/login"
    return stripped === '/' ? withBase('/') : withBase('/login');
  }
  if (stripped === '/' && state.activeTab === 'overview') {
    return withBase('/');
  }
  return withBase(`/app/${state.activeTab || 'overview'}`);
}

const CampaignContext = createContext(null);

function buildInitialState() {
  return {
    lang: 'en',
    authUser: null, // null = unauthenticated; private campaign tool & platform panel require login
    portalView: 'private', // 'private' | 'public' | 'platform'
    platformSubTab: 'customers', // 'customers' | 'billing' | 'plans' | 'audit'
    roleId: 'campaign_manager',
    activeTab: 'overview',
    clockId: 'ACTIVE',
    trainingMode: false,
    offlineMode: false,
    config: INITIAL_CAMPAIGN_CONFIG,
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
    notices: INITIAL_NOTICES,
    incidents: INITIAL_INCIDENTS,
    auditLogs: INITIAL_AUDIT_LOGS,
  };
}

export function isTimestampAllowedInWindow(timestampStr, electionDateStr) {
  // Campaign window: 17 days before polling up to 48 hours before polling (exclusive of last 48h)
  // Allowed hours: 07:00 to 19:00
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
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        // Never restore last visited navigation route from localStorage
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

  useEffect(() => {
    try {
      // Persist domain/session data only; omit current route so "/" never jumps to last visited page
      const { portalView: _pv, activeTab: _at, platformSubTab: _pst, ...persistable } = state;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable));
    } catch {
      // ignore storage errors
    }
  }, [state]);

  // Sync browser URL path only when navigation state actually changes (never redirect "/" on mount)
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
      // On initial load, only redirect if an unauthenticated user directly opens a protected /app/... path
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

  // Handle browser Back / Forward buttons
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

  const notify = (message, tone = 'info') => {
    setToast({ id: Date.now(), message, tone });
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const activeRole = useMemo(
    () => ROLES.find((r) => r.id === state.roleId) || ROLES[0],
    [state.roleId]
  );

  const activeClock = useMemo(
    () => CLOCK_SCENARIOS.find((c) => c.id === state.clockId) || CLOCK_SCENARIOS[0],
    [state.clockId]
  );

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
    setState((prev) => ({
      ...prev,
      auditLogs: appendAudit(prev.auditLogs, action, record),
    }));
  };

  const setLang = (lang) => setState((prev) => ({ ...prev, lang }));

  const setRoleId = (roleId) => {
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
    const fresh = buildInitialState();
    setState(fresh);
    notify('Demo data restored to initial state.', 'success');
  };

  // F6: Update tole rating
  const updateToleRating = (toleId, rating) => {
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
  const assignToleTurf = (toleId, turfTeamName, teamSize) => {
    const size = Number(teamSize);
    if (size < 1 || size > 25) {
      notify('Code of Conduct Rule: Door-to-door turf teams cannot exceed 25 volunteers.', 'error');
      return false;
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

  // Apply a synced valid visit to tole aggregate counts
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

  // F3 + F4 + F7: Record household visit (either online immediate sync or queued offline)
  const recordVisit = ({ wardId, toleId, houseLabel, status, customTime }) => {
    const timeStr = customTime || activeClock.time;
    const timestamp = `${activeClock.dateAd}T${timeStr}:00`;
    const isTraining = state.trainingMode;

    const visitObj = {
      id: `VIS-${Date.now().toString().slice(-5)}`,
      kind: 'visit',
      wardId,
      toleId,
      houseLabel: houseLabel.trim() || `HH-${Math.floor(100 + Math.random() * 899)}`,
      status,
      volunteerId: activeRole.id === 'volunteer' ? 'VOL-01' : activeRole.id.toUpperCase(),
      volunteerName: activeRole.id === 'volunteer' ? 'Asha Maharjan' : activeRole.nameEn,
      timestamp,
      isTraining,
      synced: !state.offlineMode,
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
      auditLogs: appendAudit(
        prev.auditLogs,
        isTraining ? 'RECORD_TRAINING_VISIT' : 'RECORD_VISIT',
        `${visitObj.houseLabel} (${status})`
      ),
    }));
    notify(
      isTraining
        ? `Training visit saved [TEST] — excluded from official coverage reports.`
        : `Household visit recorded (${status}).`,
      'success'
    );
    return { ok: true };
  };

  // F4 + F7 + F9 + F10: Sync offline queue + propagate device deletions
  const syncOfflineQueue = () => {
    if (state.offlineMode) {
      notify('Turn off Offline Mode to connect and sync.', 'warning');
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
        volunteers: prev.volunteers.map((v) =>
          v.status === 'deactivated' ? { ...v, devicePendingWipe: false } : v
        ),
        auditLogs: appendAudit(prev.auditLogs, 'OFFLINE_SYNC_COMPLETE', summary),
      };
    });

    notify('Offline sync completed. Window validation & device wipes processed.', 'success');
  };

  // Log anonymous civic issue
  const addIssue = ({ wardId, toleId, topicEn, topicNe, summaryEn, priority = 'normal' }) => {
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

  const updateIssueCase = (issueId, patch) => {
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

  const addIssueNote = (issueId, text) => {
    if (!text?.trim()) return;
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

  const incrementIssueCount = (issueId) => {
    setState((prev) => ({
      ...prev,
      issues: prev.issues.map((iss) =>
        iss.id === issueId ? { ...iss, countCurrent: iss.countCurrent + 1 } : iss
      ),
    }));
    notify('Recorded +1 household mention for this issue.', 'info');
  };

  // F5 + F9: Add follow-up with Nepali consent
  const addFollowUp = ({ name, phone, wardId, toleId, topic, consentGiven, consentTextNe }) => {
    if (!consentGiven) {
      notify('Resident consent in Nepali is mandatory before recording follow-up contact details.', 'error');
      return false;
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

  const updateFollowUpStatus = (id, status) => {
    setState((prev) => ({
      ...prev,
      followUps: prev.followUps.map((f) => (f.id === id ? { ...f, status } : f)),
    }));
  };

  // F9: Delete follow-up on request & propagate wipe to field devices
  const deleteFollowUpOnRequest = (id) => {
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

  // F9: 30-day post-results bulk erasure of voter, visit & follow-up data
  const executePostResultsErasure = () => {
    setState((prev) => ({
      ...prev,
      voters: [],
      visits: [],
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
  const addTransaction = (tx) => {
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

  // F13: Add Paid Online Ad (links to finance export)
  const addPaidAd = (ad) => {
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

  // F12: Add Event (strictly blocked outside 17-day window or inside 48h silence period)
  const addEvent = (evt) => {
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

  // F14: Send Volunteer Notice (active volunteers only, never voters)
  const sendVolunteerNotice = (message, channel) => {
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
  const addVolunteer = ({ name, phone, wardId, turfName }) => {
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

  const toggleVolunteerStatus = (volId) => {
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

  // F15: Polling desk updates
  const updateStationReport = (stationId, turnoutReported, status, counts) => {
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

  const updateStationTallies = (stationId, nextCounts) => {
    const sanitized = Object.fromEntries(
      Object.entries(nextCounts || {}).map(([k, v]) => [k, Math.max(0, Number(v) || 0)])
    );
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

  const updateStationAgent = (stationId, patch) => {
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

  const addIncident = ({ stationId, wardId, severity, title }) => {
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

  const updateIncidentStatus = (id, status) => {
    setState((prev) => ({
      ...prev,
      incidents: prev.incidents.map((i) => (i.id === id ? { ...i, status } : i)),
    }));
  };

  // F1: Campaign Setup update
  const updateCampaignConfig = (patch) => {
    setState((prev) => ({
      ...prev,
      config: { ...prev.config, ...patch },
      auditLogs: appendAudit(prev.auditLogs, 'UPDATE_CAMPAIGN_SETUP', Object.keys(patch).join(', ')),
    }));
    notify('Campaign configuration saved.', 'success');
  };

  const addWardOrTole = ({ wardId, nameEn, nameNe, householdsEst, lng, lat }) => {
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

  const importVoterRollCsv = (csvText) => {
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

  const importGeoJsonToles = (rawGeoJson, { replaceExisting = false } = {}) => {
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
  const updateWardTarget = (wardId, target2084Votes) => {
    setState((prev) => ({
      ...prev,
      wards: prev.wards.map((w) =>
        w.id === wardId ? { ...w, target2084Votes: Number(target2084Votes) } : w
      ),
      auditLogs: appendAudit(prev.auditLogs, 'UPDATE_VOTE_TARGET', `${wardId} → ${target2084Votes}`),
    }));
    notify('2084 vote target updated.', 'success');
  };

  const triggerManualBackup = () => {
    const ts = `${activeClock.dateAd}T${activeClock.time}:00Z`;
    setState((prev) => ({
      ...prev,
      config: { ...prev.config, lastBackupAt: ts },
      auditLogs: appendAudit(prev.auditLogs, 'ENCRYPTED_BACKUP', `Snapshot verified at ${ts}`),
    }));
    notify('Encrypted campaign snapshot created & restore checksum verified.', 'success');
  };

  // Computed metrics per spec
  const metrics = useMemo(() => {
    const totalEst = state.toles.reduce((s, tl) => s + tl.householdsEst, 0);
    const totalMet = state.toles.reduce((s, tl) => s + tl.met, 0);
    const coveragePct = totalEst > 0 ? Math.round((totalMet / totalEst) * 1000) / 10 : 0;

    // Spending per candidate post (transactions + paid online ads)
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

    const mayorLimitPct = Math.round((spendByPost.Mayor / state.config.mayorLimit) * 1000) / 10;
    const deputyLimitPct = Math.round((spendByPost['Deputy Mayor'] / state.config.mayorLimit) * 1000) / 10;
    const wardLimitPct = Math.round((spendByPost['Ward Chair'] / state.config.wardLimit) * 1000) / 10;

    // Priority order: contested -> strong -> weak; lowest coverage first within each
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
  }, [state.toles, state.transactions, state.ads, state.config, state.followUps, state.volunteers]);

  const setPortalView = (portalView) => setState((prev) => ({ ...prev, portalView }));
  const setPlatformSubTab = (platformSubTab) => setState((prev) => ({ ...prev, platformSubTab }));

  const loginWithAccount = (account, otpVerified = true) => {
    if (!account) return { ok: false, reason: 'Account not found' };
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

  const loginWithCredentials = (email, password, otpCode = '') => {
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

  const logout = () => {
    const prevEmail = state.authUser?.email || 'user';
    setState((prev) => ({
      ...prev,
      authUser: null,
      portalView: 'private',
      auditLogs: appendAudit(prev.auditLogs, 'USER_SIGN_OUT', `${prevEmail} signed out`),
    }));
    notify('Signed out securely. Local session cleared.', 'info');
  };

  // Platform Admin: Provision new customer tenant
  const createPlatformTenant = ({ campaignName, customerType, localLevel, levelTier, province, contactName, contactEmail, planId }) => {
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

  const toggleTenantStatus = (tenantId) => {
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

  const topUpTenantSms = (tenantId, extraSms = 2000) => {
    setState((prev) => ({
      ...prev,
      platformTenants: prev.platformTenants.map((tn) =>
        tn.id === tenantId ? { ...tn, smsQuota: tn.smsQuota + extraSms } : tn
      ),
      auditLogs: appendAudit(prev.auditLogs, 'PLATFORM_SMS_TOPUP', `+${extraSms} SMS credits for ${tenantId}`),
    }));
    notify(`Added +${extraSms.toLocaleString()} SMS credits to ${tenantId}.`, 'success');
  };

  const markInvoicePaid = (invoiceId, method = 'ConnectIPS') => {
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

  const createPlatformInvoice = ({ tenantId, planName, period, amountNpr, method }) => {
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

  const updateTenantPlan = (tenantId, newPlanId) => {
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

  const updateTenantDetails = (tenantId, patch) => {
    setState((prev) => ({
      ...prev,
      platformTenants: prev.platformTenants.map((tn) =>
        tn.id === tenantId ? { ...tn, ...patch } : tn
      ),
      auditLogs: appendAudit(prev.auditLogs, 'PLATFORM_UPDATE_TENANT', `Updated ${tenantId} details`),
    }));
    notify(`Saved configuration for ${tenantId}.`, 'success');
  };

  const runTenantBackup = (tenantId) => {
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

  const sendInvoiceReminder = (invoiceId) => {
    setState((prev) => ({
      ...prev,
      platformInvoices: prev.platformInvoices.map((inv) =>
        inv.id === invoiceId ? { ...inv, lastRemindedAt: `${activeClock.dateAd} ${activeClock.time}` } : inv
      ),
      auditLogs: appendAudit(prev.auditLogs, 'PLATFORM_INVOICE_REMINDER', `Payment reminder sent for ${invoiceId}`),
    }));
    notify(`Payment reminder dispatched for ${invoiceId}.`, 'info');
  };

  const voidInvoice = (invoiceId) => {
    setState((prev) => ({
      ...prev,
      platformInvoices: prev.platformInvoices.map((inv) =>
        inv.id === invoiceId ? { ...inv, status: 'void' } : inv
      ),
      auditLogs: appendAudit(prev.auditLogs, 'PLATFORM_VOID_INVOICE', `Voided invoice ${invoiceId}`),
    }));
    notify(`Invoice ${invoiceId} voided.`, 'warning');
  };

  const updatePlanDetails = (planId, patch) => {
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
        activeRole,
        activeClock,
        metrics,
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
