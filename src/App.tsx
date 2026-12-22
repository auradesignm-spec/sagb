import React, { useEffect } from 'react';
import { AdminIncidentsView } from './components/AdminIncidentsView';
import { AdminLeavesView } from './components/AdminLeavesView';
import { AdminReportsView } from './components/AdminReportsView';
import { AdminRequestsView } from './components/AdminRequestsView';
import { AdminRolesView } from './components/AdminRolesView';
import { AuthPortal } from './components/AuthPortal';
import { ChatView } from './components/ChatView';
import { DashboardView } from './components/DashboardView';
import { DirectMessagesView } from './components/DirectMessagesView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EventsView } from './components/EventsView';
import { ExecutiveSuiteView } from './components/ExecutiveSuiteView';
import { IdeasDeptView } from './components/IdeasDeptView';
import { ManagementDeptView } from './components/ManagementDeptView';
import { OnboardingView } from './components/OnboardingView';
import { PendingApprovalView } from './components/PendingApprovalView';
import { PlanningDeptView } from './components/PlanningDeptView';
import { PointsLeaderboardView } from './components/PointsLeaderboardView';
import { ProfileView } from './components/ProfileView';
import { SidebarLayout } from './components/SidebarLayout';
import { AnimeBackdrop } from './components/AnimeBackdrop';
import { BrandLogo } from './components/BrandLogo';
import { CelebrationBurst } from './components/CelebrationBurst';
import { PortalProvider, usePortal } from './context/PortalContext';
import { OFFICIAL_SAGB_SITE_NAME } from './lib/branding';
import { pickText, useLang } from './lib/i18n';
import { isAdmin } from './lib/permissions';

const PortalRouter: React.FC = () => {
  const { branding, resolvedLogoUrl, authReady, workspaceLoading, sessionMode, currentUser, activeRoute } = usePortal();
  const lang = useLang();
  const displaySiteName =
    branding.siteName === OFFICIAL_SAGB_SITE_NAME
      ? pickText(lang, 'ساجب', 'SAGB')
      : branding.siteName;

  if (!authReady || (sessionMode === 'firebase' && workspaceLoading && !currentUser)) {
    return (
      <div
        dir={lang === 'en' ? 'ltr' : 'rtl'}
        className="min-h-screen bg-[#070709] text-white flex items-center justify-center p-6"
      >
        <div className="space-y-3 text-center">
          <div className="flex justify-center">
            <BrandLogo
              logoUrl={resolvedLogoUrl}
              logoMark={branding.logoMark}
              siteName={branding.siteName}
              size="lg"
            />
          </div>
          <p className="text-sm text-[#A1A1AA]">
            {lang === 'en' ? (
              <>
                Preparing <bdi dir="auto">{displaySiteName}</bdi> Portal...
              </>
            ) : (
              <>
                جارٍ تجهيز بوابة <bdi dir="auto">{displaySiteName}</bdi>...
              </>
            )}
          </p>
        </div>
      </div>
    );
  }

  if (sessionMode === 'unauthenticated' || !currentUser) {
    return <AuthPortal />;
  }

  if (!isAdmin(currentUser) && !currentUser.onboardingCompleted) {
    return <OnboardingView />;
  }

  if (!isAdmin(currentUser) && currentUser.approvalStatus !== 'approved') {
    return <PendingApprovalView />;
  }

  const renderPage = () => {
    switch (activeRoute) {
      case 'dashboard':
        return <DashboardView />;
      case 'chat':
        return <ChatView />;
      case 'messages':
        return <DirectMessagesView />;
      case 'events':
        return <EventsView />;
      case 'executive':
        return <ExecutiveSuiteView />;
      case 'admin-reports':
        return <AdminReportsView />;
      case 'admin-incidents':
        return <AdminIncidentsView />;
      case 'admin-requests':
        return <AdminRequestsView />;
      case 'admin-roles':
        return <AdminRolesView />;
      case 'admin-leaves':
        return <AdminLeavesView />;
      case 'admin-points':
        return <PointsLeaderboardView />;
      case 'profile':
        return <ProfileView />;
      case 'dept-management':
        return <ManagementDeptView />;
      case 'dept-planning':
        return <PlanningDeptView />;
      case 'dept-ideas':
        return <IdeasDeptView />;
      default:
        return <DashboardView />;
    }
  };

  return <SidebarLayout>{renderPage()}</SidebarLayout>;
};

export default function App() {
  useEffect(() => {
    const preventGesture = (e: Event) => e.preventDefault();
    document.addEventListener('gesturestart', preventGesture, { passive: false });
    return () => document.removeEventListener('gesturestart', preventGesture);
  }, []);

  return (
    <ErrorBoundary>
      <PortalProvider>
        <AnimeBackdrop />
        <div className="relative z-10 min-h-screen max-w-full overflow-x-clip">
          <PortalRouter />
        </div>
        <CelebrationBurst />
      </PortalProvider>
    </ErrorBoundary>
  );
}
