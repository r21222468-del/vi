import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PreferencesProvider } from './contexts/PreferencesContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { WorkspaceProvider, useWorkspace } from './contexts/WorkspaceContext';
import { AuthScreen } from './components/AuthScreen';
import { AppShell } from './components/AppShell';
import { StepGuideBar } from './components/StepGuideBar';
import { StartupWizardModal } from './components/StartupWizardModal';
import { ToastStack } from './components/ui';
import { VisualHubView } from './pages/VisualHubView';
import { ValueChainView } from './pages/ValueChainView';
import { DashboardView } from './pages/DashboardView';
import { ResearchWorkspaceView } from './pages/ResearchWorkspaceView';
import { FiveAgentView } from './pages/FiveAgentView';
import { CompetitorIntelView } from './pages/CompetitorIntelView';
import { MarketAnalysisView } from './pages/MarketAnalysisView';
import { ProviderCrmView } from './pages/ProviderCrmView';
import { FinancialModelView } from './pages/FinancialModelView';
import { WeeklyMetricsView } from './pages/WeeklyMetricsView';
import { DocumentsView } from './pages/DocumentsView';
import { FormBuilderView } from './pages/FormBuilderView';
import { TasksView } from './pages/TasksView';
import { InvestorReportsView } from './pages/InvestorReportsView';
import { RiskComplianceView } from './pages/RiskComplianceView';
import { ActivityLogView } from './pages/ActivityLogView';
import { TeamManagementView } from './pages/TeamManagementView';
import { SettingsView } from './pages/SettingsView';
import { evaluateEmployeeWorkflow, getWizardStorageKey, shouldAutoOpenWizard } from './lib/workflow';
import type { NavPageId } from './types/models';

const GUIDED_PAGES: NavPageId[] = ['research', 'competitors', 'providers', 'financials', 'weekly'];

function WorkspaceRouter() {
  const { authReady, user, member } = useAuth();
  const {
    isInvestor,
    loading,
    researchEntries,
    competitors,
    providers,
    assumptions,
    weeklyMetrics,
  } = useWorkspace();
  const [page, setPage] = useState<NavPageId>('hub');
  const [wizardOpen, setWizardOpen] = useState(false);
  const autoCheckedUidRef = useRef<string | null>(null);

  const workflow = useMemo(
    () =>
      evaluateEmployeeWorkflow({
        researchEntries,
        competitors,
        providers,
        assumptions,
        weeklyMetrics,
      }),
    [researchEntries, competitors, providers, assumptions, weeklyMetrics]
  );

  // Auto-open the interactive wizard once for new non-investor team members until dismissed or all 5 steps are complete
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !member || member.role === 'pending' || member.status === 'deactivated') {
      return;
    }
    if (loading || autoCheckedUidRef.current === user.uid) return;
    autoCheckedUidRef.current = user.uid;

    let dismissedFlag: string | null = null;
    try {
      dismissedFlag = window.localStorage.getItem(getWizardStorageKey(user.uid));
    } catch {
      dismissedFlag = null;
    }

    if (shouldAutoOpenWizard({ isInvestor, dismissedFlag, allReady: workflow.allReady })) {
      setWizardOpen(true);
    }
  }, [authReady, user, member, loading, isInvestor, workflow.allReady]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f6fa] text-sm text-slate-600">
        Loading MedTravel Intelligence...
      </div>
    );
  }

  if (!user || !user.emailVerified || !member || member.role === 'pending' || member.status === 'deactivated') {
    return <AuthScreen />;
  }

  const investorBlocked: NavPageId[] = ['hub', 'value_chain', 'providers', 'weekly', 'forms', 'tasks', 'activity', 'team'];
  const activePage: NavPageId = isInvestor && investorBlocked.includes(page) ? 'investor' : page;

  const renderPage = () => {
    switch (activePage) {
      case 'hub':
        return <VisualHubView onNavigate={setPage} onOpenWizard={() => setWizardOpen(true)} />;
      case 'value_chain':
        return <ValueChainView onNavigate={setPage} />;
      case 'dashboard':
        return <DashboardView onNavigate={setPage} />;
      case 'research':
        return <ResearchWorkspaceView />;
      case 'agents':
        return <FiveAgentView />;
      case 'competitors':
        return <CompetitorIntelView />;
      case 'market':
        return <MarketAnalysisView onNavigate={setPage} />;
      case 'providers':
        return <ProviderCrmView />;
      case 'financials':
        return <FinancialModelView />;
      case 'weekly':
        return <WeeklyMetricsView />;
      case 'documents':
        return <DocumentsView />;
      case 'forms':
        return <FormBuilderView />;
      case 'tasks':
        return <TasksView />;
      case 'investor':
        return <InvestorReportsView />;
      case 'risk':
        return <RiskComplianceView />;
      case 'activity':
        return <ActivityLogView />;
      case 'team':
        return <TeamManagementView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <VisualHubView onNavigate={setPage} onOpenWizard={() => setWizardOpen(true)} />;
    }
  };

  return (
    <AppShell
      activePage={activePage}
      onNavigate={setPage}
      onOpenWizard={() => setWizardOpen(true)}
    >
      {GUIDED_PAGES.includes(activePage) && <StepGuideBar pageId={activePage} onNavigate={setPage} />}
      {renderPage()}
      <StartupWizardModal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onNavigate={setPage}
      />
      <ToastStack />
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PreferencesProvider>
        <AuthProvider>
          <WorkspaceProvider>
            <WorkspaceRouter />
          </WorkspaceProvider>
        </AuthProvider>
      </PreferencesProvider>
    </ErrorBoundary>
  );
}
