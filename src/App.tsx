import React, { useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { WorkspaceProvider, useWorkspace } from './contexts/WorkspaceContext';
import { AuthScreen } from './components/AuthScreen';
import { AppShell } from './components/AppShell';
import { ToastStack } from './components/ui';
import { DashboardView } from './pages/DashboardView';
import { ResearchWorkspaceView } from './pages/ResearchWorkspaceView';
import { FiveAgentView } from './pages/FiveAgentView';
import { CompetitorIntelView } from './pages/CompetitorIntelView';
import { MarketAnalysisView } from './pages/MarketAnalysisView';
import { ProviderCrmView } from './pages/ProviderCrmView';
import { FinancialModelView } from './pages/FinancialModelView';
import { WeeklyMetricsView } from './pages/WeeklyMetricsView';
import { DocumentsView } from './pages/DocumentsView';
import { TasksView } from './pages/TasksView';
import { InvestorReportsView } from './pages/InvestorReportsView';
import { RiskComplianceView } from './pages/RiskComplianceView';
import { ActivityLogView } from './pages/ActivityLogView';
import { TeamManagementView } from './pages/TeamManagementView';
import { SettingsView } from './pages/SettingsView';
import type { NavPageId } from './types/models';

function WorkspaceRouter() {
  const { authReady, user, member } = useAuth();
  const { isInvestor } = useWorkspace();
  const [page, setPage] = useState<NavPageId>('dashboard');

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

  const investorBlocked: NavPageId[] = ['providers', 'weekly', 'tasks', 'activity', 'team'];
  const activePage: NavPageId = isInvestor && investorBlocked.includes(page) ? 'investor' : page;

  const renderPage = () => {
    switch (activePage) {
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
        return <DashboardView onNavigate={setPage} />;
    }
  };

  return (
    <AppShell activePage={activePage} onNavigate={setPage}>
      {renderPage()}
      <ToastStack />
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <WorkspaceProvider>
          <WorkspaceRouter />
        </WorkspaceProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
