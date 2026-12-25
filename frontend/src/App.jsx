import React, { lazy, Suspense } from 'react';
import { CampaignProvider, useCampaign, PLATFORM_CONSOLE_ENABLED } from './context/CampaignContext';
import Layout from './components/Layout';
import LoginScreen from './components/LoginScreen';
import PublicCandidateSite from './components/PublicCandidateSite';
import PlatformLockedScreen from './components/PlatformLockedScreen';
import OverviewScreen from './components/OverviewScreen';
import FieldActivityScreen from './components/FieldActivityScreen';
import VoterLookupScreen from './components/VoterLookupScreen';
import IssuesFollowUpsScreen from './components/IssuesFollowUpsScreen';
import FinanceScreen from './components/FinanceScreen';
import EventsNoticesScreen from './components/EventsNoticesScreen';
import PollingDeskScreen from './components/PollingDeskScreen';
import AdminSetupScreen from './components/AdminSetupScreen';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';

const WardMapScreen = lazy(() => import('./components/WardMapScreen'));
const ReportsScreen = lazy(() => import('./components/ReportsScreen'));
const PlatformAdminScreen = lazy(() => import('./components/PlatformAdminScreen'));

function ActiveScreen() {
  const { state } = useCampaign();

  switch (state.activeTab) {
    case 'overview':
      return <OverviewScreen />;
    case 'map':
      return (
        <Suspense fallback={<div className="p-6 text-xs text-[#666b70]">Loading ward map…</div>}>
          <WardMapScreen />
        </Suspense>
      );
    case 'field':
      return <FieldActivityScreen />;
    case 'voters':
      return <VoterLookupScreen />;
    case 'issues':
      return <IssuesFollowUpsScreen />;
    case 'finance':
      return <FinanceScreen />;
    case 'events':
      return <EventsNoticesScreen />;
    case 'polling':
      return <PollingDeskScreen />;
    case 'reports':
      return (
        <Suspense fallback={<div className="p-6 text-xs text-[#666b70]">Loading reports & insights…</div>}>
          <ReportsScreen />
        </Suspense>
      );
    case 'admin':
      return <AdminSetupScreen />;
    default:
      return <OverviewScreen />;
  }
}

function GlobalToast() {
  const { toast, setToast } = useCampaign();
  if (!toast) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-md">
      <div
        className={`flex items-start gap-2.5 px-4 py-3 rounded-md shadow-lg border text-xs font-medium ${
          toast.tone === 'error'
            ? 'bg-[#82141c] text-white border-[#6b1016]'
            : toast.tone === 'warning'
            ? 'bg-[#78490c] text-white border-[#5c3708]'
            : toast.tone === 'success'
            ? 'bg-[#14432d] text-white border-[#0f3423]'
            : 'bg-[#162a45] text-white border-[#0f1e33]'
        }`}
      >
        {toast.tone === 'error' && <XCircle className="w-4 h-4 shrink-0 mt-0.5" />}
        {toast.tone === 'warning' && <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />}
        {toast.tone === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
        {toast.tone === 'info' && <Info className="w-4 h-4 shrink-0 mt-0.5" />}
        <p className="flex-1 leading-relaxed">{toast.message}</p>
        <button
          type="button"
          onClick={() => setToast(null)}
          className="text-white/70 hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

function PortalRouter() {
  const { state } = useCampaign();

  // Public candidate website does not require login
  if (state.portalView === 'public') {
    return (
      <>
        <PublicCandidateSite />
        <GlobalToast />
      </>
    );
  }

  // /platform/ is locked for operator only until enabled by developer
  if (state.portalView === 'platform' && !PLATFORM_CONSOLE_ENABLED) {
    return (
      <>
        <PlatformLockedScreen />
        <GlobalToast />
      </>
    );
  }

  // Private campaign tool & platform admin panel strictly require authentication
  if (!state.authUser) {
    return (
      <>
        <LoginScreen />
        <GlobalToast />
      </>
    );
  }

  // Platform Operator Panel for managing customers & billing
  if (state.portalView === 'platform' && state.authUser.portal === 'platform') {
    return (
      <>
        <Suspense fallback={<div className="p-6 text-xs text-[#666b70]">Loading platform console…</div>}>
          <PlatformAdminScreen />
        </Suspense>
        <GlobalToast />
      </>
    );
  }

  // Authenticated private campaign management dashboard
  return (
    <Layout>
      <ActiveScreen />
    </Layout>
  );
}

export default function App() {
  return (
    <CampaignProvider>
      <PortalRouter />
    </CampaignProvider>
  );
}
