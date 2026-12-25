import React, { useState } from 'react';
import {
  LayoutDashboard,
  Map,
  ClipboardCheck,
  Search,
  Wrench,
  Wallet,
  CalendarDays,
  Vote,
  FileBarChart2,
  Settings2,
  Wifi,
  WifiOff,
  RefreshCw,
  Clock,
  FlaskConical,
  RotateCcw,
  Languages,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Info,
  X,
  LogOut,
  Globe,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Menu,
} from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';
import { ROLES, CLOCK_SCENARIOS } from '../data/demoData';
import { formatBsOnly } from '../utils/bsDate';

const NAV_GROUPS = [
  {
    labelEn: 'Field Operations',
    labelNe: 'क्षेत्रीय अभियान',
    keys: ['overview', 'map', 'field', 'voters'],
  },
  {
    labelEn: 'Ground Issues & Desk',
    labelNe: 'मुद्दा र डेस्क',
    keys: ['issues', 'finance', 'events', 'polling', 'reports', 'admin'],
  },
];

const TAB_ICONS = {
  overview: LayoutDashboard,
  map: Map,
  field: ClipboardCheck,
  voters: Search,
  issues: Wrench,
  finance: Wallet,
  events: CalendarDays,
  polling: Vote,
  reports: FileBarChart2,
  admin: Settings2,
};

export default function Layout({ children }) {
  const {
    state,
    t,
    isDemoMode,
    activeRole,
    activeClock,
    toast,
    setToast,
    setLang,
    setRoleId,
    setActiveTab,
    setClockId,
    setTrainingMode,
    setOfflineMode,
    syncOfflineQueue,
    resetDemo,
    setPortalView,
    logout,
  } = useCampaign();

  const [simOpen, setSimOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const lang = state.lang;
  const isWindowOpen = activeClock.windowState === 'ACTIVE';
  const pendingCount = state.offlineQueue.length + state.pendingDeviceWipes.length;

  const sidebarBody = (
    <div className="flex flex-col h-full bg-[#19232f] text-[#d8dee6] select-none">
      {/* Campaign Identity */}
      <div className="px-4 py-4 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded bg-[#9e1b24] text-white flex items-center justify-center font-editorial font-bold text-base shrink-0">
            नि
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">
              {lang === 'ne' ? state.config.localLevelNameNe : state.config.localLevelNameEn}
            </p>
            <p className="text-[11px] text-[#8d99a8] truncate">
              {formatBsOnly(activeClock.dateAd, lang)} · {activeClock.time}
            </p>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
        {NAV_GROUPS.map((grp) => {
          const visibleKeys = grp.keys.filter((k) => activeRole.allowedTabs.includes(k));
          if (visibleKeys.length === 0) return null;
          return (
            <div key={grp.labelEn} className="space-y-1">
              <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-[#748294]">
                {lang === 'ne' ? grp.labelNe : grp.labelEn}
              </p>
              {visibleKeys.map((tabKey) => {
                const Icon = TAB_ICONS[tabKey];
                const isActive = state.activeTab === tabKey;
                return (
                  <button
                    key={tabKey}
                    type="button"
                    onClick={() => {
                      setActiveTab(tabKey);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded text-[13px] font-medium transition cursor-pointer ${
                      isActive
                        ? 'bg-white/12 text-white font-semibold'
                        : 'text-[#b5c0cd] hover:bg-white/6 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#f3d078]' : 'text-[#8391a2]'}`} />
                    <span className="truncate">{t.nav[tabKey]}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Subtle Demo Controls Drawer */}
      <div className="border-t border-white/10 p-3 space-y-2.5 bg-[#141c26]">
        <button
          type="button"
          onClick={() => setSimOpen(!simOpen)}
          className="w-full flex items-center justify-between text-[11px] font-medium text-[#a5b2c2] hover:text-white cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {t.layout.testRoleSwitcher}
          </span>
          {simOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
        </button>

        {simOpen && (
          <div className="space-y-2 pt-1 text-[11px]">
            {isDemoMode && (
              <>
                <div>
                  <label className="block text-[#7e8b9b] mb-0.5">{t.layout.previewRole}</label>
                  <select
                    aria-label="Active Role"
                    value={state.roleId}
                    onChange={(e) => setRoleId(e.target.value)}
                    className="w-full px-2 py-1.5 rounded bg-[#1f2b3a] border border-white/10 text-white text-[11px]"
                  >
                    {ROLES.map((r) => (
                      <option key={r.id} value={r.id}>
                        {lang === 'ne' ? r.nameNe : r.nameEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[#7e8b9b] mb-0.5">{t.layout.clockScenario}</label>
                  <select
                    aria-label="Campaign Clock Scenario"
                    value={state.clockId}
                    onChange={(e) => setClockId(e.target.value)}
                    className="w-full px-2 py-1.5 rounded bg-[#1f2b3a] border border-white/10 text-white text-[11px]"
                  >
                    {CLOCK_SCENARIOS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {lang === 'ne' ? c.labelNe : c.labelEn}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setTrainingMode(!state.trainingMode)}
                className={`py-1.5 px-2 rounded font-medium flex items-center justify-center gap-1 cursor-pointer ${
                  state.trainingMode ? 'bg-[#f3d078] text-[#14171a]' : 'bg-[#1f2b3a] text-[#c5d0dc]'
                }`}
              >
                <FlaskConical className="w-3 h-3" />
                {state.trainingMode ? t.layout.practiceOn : t.layout.practice}
              </button>
              <button
                type="button"
                onClick={() => setOfflineMode(!state.offlineMode)}
                className={`py-1.5 px-2 rounded font-medium flex items-center justify-center gap-1 cursor-pointer ${
                  state.offlineMode ? 'bg-[#9e1b24] text-white' : 'bg-[#1f2b3a] text-[#c5d0dc]'
                }`}
              >
                {state.offlineMode ? <WifiOff className="w-3 h-3" /> : <Wifi className="w-3 h-3" />}
                {state.offlineMode ? t.common.offline : t.common.online}
              </button>
            </div>

            {isDemoMode && (
              <button
                type="button"
                onClick={resetDemo}
                className="w-full py-1.5 rounded bg-white/5 hover:bg-white/10 text-[#9aa8b8] flex items-center justify-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> {t.layout.resetDemoData}
              </button>
            )}
          </div>
        )}

        {/* Signed in user + Sign Out */}
        <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-white truncate">
              {lang === 'ne' ? activeRole.nameNe : activeRole.nameEn}
            </p>
            <p className="text-[10px] text-[#7e8b9b] truncate">{state.authUser?.email}</p>
          </div>
          <button
            type="button"
            onClick={logout}
            title={t.common.signOut}
            className="p-1.5 rounded bg-white/5 hover:bg-[#9e1b24] text-[#b5c0cd] hover:text-white transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f4f3ef] text-[#181a1c]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">{sidebarBody}</aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full">{sidebarBody}</div>
          <div className="flex-1 bg-black/40" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Top Operational Header */}
        <header className="bg-white border-b border-[#e5e3dc] px-4 sm:px-6 py-3 sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 rounded border border-[#dedcd4] text-[#181a1c] cursor-pointer"
              aria-label={t.layout.openNavigation}
            >
              <Menu className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-base font-semibold text-[#111315] leading-tight">
                {t.nav[state.activeTab]}
              </h1>
              <p className="text-[11px] text-[#666b70]">
                {lang === 'ne' ? activeRole.scopeNe : activeRole.scopeEn}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Window Status Indicator */}
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium ${
                isWindowOpen
                  ? 'bg-[#edf5f0] text-[#155739]'
                  : 'bg-[#fdf5e6] text-[#7c4d0f]'
              }`}
            >
              <Clock className="w-3 h-3" />
              {t.windowStates[activeClock.windowState]}
            </span>

            {/* Sync Button (shown cleanly when queue has items or offline) */}
            {(pendingCount > 0 || state.offlineMode) && (
              <button
                type="button"
                onClick={syncOfflineQueue}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-semibold cursor-pointer ${
                  state.offlineMode
                    ? 'bg-[#9e1b24] text-white'
                    : 'bg-[#19232f] hover:bg-[#101720] text-white'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {state.offlineMode ? t.common.offline : `${t.syncNow} (${pendingCount})`}
              </button>
            )}

            <button
              type="button"
              onClick={() => setPortalView('public')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#dcdad2] bg-white hover:bg-[#faf9f6] text-xs font-medium text-[#2d3136] cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-[#156f4b]" />
              {t.common.publicWebsite}
            </button>

            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'ne' : 'en')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#dcdad2] bg-white hover:bg-[#faf9f6] text-xs font-medium text-[#2d3136] cursor-pointer"
            >
              <Languages className="w-3.5 h-3.5 text-[#666b70]" />
              {lang === 'en' ? 'नेपाली' : 'EN'}
            </button>
          </div>
        </header>

        {/* Active Practice / Offline Banner (only when active) */}
        {(state.trainingMode || state.offlineMode) && (
          <div className="px-4 sm:px-6 pt-3 flex flex-wrap gap-2">
            {state.trainingMode && (
              <div className="flex-1 min-w-[240px] bg-[#fdf5e6] border border-[#ebd7b0] text-[#6b420b] px-3 py-2 rounded text-xs">
                <strong>{t.layout.practiceBannerTitle}</strong> {t.layout.practiceBannerBody}
              </div>
            )}
            {state.offlineMode && (
              <div className="flex-1 min-w-[240px] bg-[#fdf2f2] border border-[#f2c4c4] text-[#82141c] px-3 py-2 rounded text-xs">
                <strong>{t.layout.offlineBannerTitle}</strong> {t.layout.offlineBannerBodyStart}
                {state.offlineQueue.length}
                {t.layout.offlineBannerBodyEnd}
              </div>
            )}
          </div>
        )}

        {/* Workspace Content */}
        <main className="flex-1 px-4 sm:px-6 py-5 max-w-[1320px] w-full">{children}</main>
      </div>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-md">
          <div
            className={`flex items-start gap-2.5 px-4 py-3 rounded shadow-lg text-xs font-medium ${
              toast.tone === 'error'
                ? 'bg-[#82141c] text-white'
                : toast.tone === 'warning'
                ? 'bg-[#78490c] text-white'
                : toast.tone === 'success'
                ? 'bg-[#14432d] text-white'
                : 'bg-[#19232f] text-white'
            }`}
          >
            {toast.tone === 'error' && <XCircle className="w-4 h-4 shrink-0 mt-0.5" />}
            {toast.tone === 'warning' && <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />}
            {toast.tone === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
            {toast.tone === 'info' && <Info className="w-4 h-4 shrink-0 mt-0.5" />}
            <p className="flex-1 leading-relaxed">{toast.message}</p>
            <button type="button" onClick={() => setToast(null)} className="text-white/70 hover:text-white cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
