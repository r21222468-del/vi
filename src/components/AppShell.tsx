import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  Building2,
  Calculator,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Compass,
  FileText,
  FolderKanban,
  GitBranch,
  Globe2,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Rocket,
  Search,
  SearchCheck,
  Settings,
  ShieldAlert,
  Users,
  X,
  Bell,
  Rows3,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePreferences } from '../contexts/PreferencesContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { ROLE_LABELS } from '../lib/constants';
import { evaluateEmployeeWorkflow } from '../lib/workflow';
import { markNotificationRead } from '../services/firestoreService';
import { GlobalSearchModal } from './GlobalSearchModal';
import { TrainingWalkthroughModal } from './TrainingWalkthroughModal';
import type { NavPageId } from '../types/models';

const GUIDED_STEP_ITEMS: Array<{
  id: NavPageId;
  step: number;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'research', step: 1, label: 'Market Research', icon: SearchCheck },
  { id: 'competitors', step: 2, label: 'Competitors', icon: BarChart3 },
  { id: 'providers', step: 3, label: 'Hospitals', icon: Building2 },
  { id: 'financials', step: 4, label: 'Financial Model', icon: Calculator },
  { id: 'weekly', step: 5, label: 'Weekly Actuals', icon: CalendarCheck },
];

const ADVANCED_ITEMS: Array<{
  id: NavPageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  hideForInvestor?: boolean;
}> = [
  { id: 'dashboard', label: 'Analytics Dashboard', icon: LayoutDashboard },
  { id: 'agents', label: 'Five-Agent Analysis', icon: Bot },
  { id: 'market', label: 'Market Analysis', icon: Globe2 },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'forms', label: 'Form Builder & Agent', icon: ClipboardList, hideForInvestor: true },
  { id: 'tasks', label: 'Tasks & Collaboration', icon: FolderKanban, hideForInvestor: true },
  { id: 'investor', label: 'Investor Reports', icon: Activity },
  { id: 'risk', label: 'Risk & Compliance', icon: ShieldAlert },
  { id: 'activity', label: 'Activity Log', icon: History, hideForInvestor: true },
  { id: 'team', label: 'Team Management', icon: Users, hideForInvestor: true },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const ALL_LABELS: Record<NavPageId, string> = {
  hub: 'Visual Hub',
  value_chain: 'Value Chain & Risks',
  research: 'Step 1 · Market Research',
  competitors: 'Step 2 · Competitors',
  providers: 'Step 3 · Hospitals',
  financials: 'Step 4 · Financial Model',
  weekly: 'Step 5 · Weekly Actuals',
  dashboard: 'Analytics Dashboard',
  agents: 'Five-Agent Analysis',
  market: 'Market Analysis',
  documents: 'Documents',
  forms: 'Form Builder & Agent',
  tasks: 'Tasks & Collaboration',
  investor: 'Investor Reports',
  risk: 'Risk & Compliance',
  activity: 'Activity Log',
  team: 'Team Management',
  settings: 'Settings',
};

export function AppShell({
  activePage,
  onNavigate,
  onOpenWizard,
  children,
}: {
  activePage: NavPageId;
  onNavigate: (page: NavPageId) => void;
  onOpenWizard?: () => void;
  children: React.ReactNode;
}) {
  const { member, user, logout } = useAuth();
  const { density, toggleDensity } = usePreferences();
  const {
    isInvestor,
    notifications,
    syncError,
    researchEntries,
    competitors,
    providers,
    assumptions,
    weeklyMetrics,
  } = useWorkspace();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [trainingOpen, setTrainingOpen] = useState(false);
  const isAdvancedPage = ADVANCED_ITEMS.some((item) => item.id === activePage);
  const [showAdvanced, setShowAdvanced] = useState(isAdvancedPage);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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

  const visibleAdvanced = ADVANCED_ITEMS.filter((item) => !(isInvestor && item.hideForInvestor));
  const unreadCount = notifications.filter((n) => !n.read).length;
  const activeLabel = ALL_LABELS[activePage] || 'Visual Hub';

  const handleSelect = (id: NavPageId) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0b1528] text-slate-200 select-none">
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
        <span className="text-[15px] font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
          MedTravel Intelligence
        </span>
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-4" aria-label="Primary navigation">
        {!isInvestor && (
          <>
            {/* Single Visual Command Center */}
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => handleSelect('hub')}
                aria-current={activePage === 'hub' ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-[13px] font-semibold rounded-md transition-colors whitespace-nowrap text-left cursor-pointer ${
                  activePage === 'hub'
                    ? 'bg-[#1d4ed8] text-white'
                    : 'bg-white/10 text-white hover:bg-white/15'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Compass className="w-4 h-4 shrink-0" />
                  <span className="truncate">Visual Hub</span>
                </span>
                <span className="font-mono text-[11px] text-blue-200">
                  {workflow.completedSteps}/{workflow.totalSteps}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleSelect('value_chain')}
                aria-current={activePage === 'value_chain' ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-[13px] font-medium rounded-md transition-colors whitespace-nowrap text-left cursor-pointer ${
                  activePage === 'value_chain'
                    ? 'bg-[#1d4ed8] text-white'
                    : 'text-slate-200 hover:bg-[#16253e] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <GitBranch className="w-4 h-4 shrink-0 opacity-90" />
                  <span className="truncate">Value Chain &amp; Risks</span>
                </span>
              </button>
            </div>

            {/* Easy Step-by-Step Guide */}
            <div className="space-y-0.5">
              <div className="px-3 pb-1 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                Guided Steps
              </div>
              {GUIDED_STEP_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                const evalStep = workflow.steps.find((s) => s.pageId === item.id);
                const done = evalStep?.status === 'complete';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-[13px] font-medium rounded-md transition-colors whitespace-nowrap text-left cursor-pointer ${
                      active
                        ? 'bg-[#1d4ed8] text-white'
                        : 'text-slate-300 hover:bg-[#16253e] hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0 opacity-90" />
                      <span className="truncate">
                        {item.step}. {item.label}
                      </span>
                    </span>
                    {done && (
                      <CheckCircle2
                        className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-emerald-200' : 'text-emerald-400'}`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* All Tools (Collapsible for simplicity) */}
        <div className="space-y-0.5">
          {!isInvestor ? (
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full flex items-center justify-between px-3 py-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              <span>All Tools</span>
              {showAdvanced || isAdvancedPage ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
          ) : (
            <div className="px-3 pb-1 text-[10px] font-mono uppercase tracking-wider text-slate-400">
              Investor Access
            </div>
          )}

          {(isInvestor || showAdvanced || isAdvancedPage) &&
            visibleAdvanced.map((item) => {
              const Icon = item.icon;
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-[13px] font-medium rounded-md transition-colors whitespace-nowrap text-left cursor-pointer ${
                    active
                      ? 'bg-[#1d4ed8] text-white'
                      : 'text-slate-300 hover:bg-[#16253e] hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0 opacity-90" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
        </div>
      </nav>

      <div className="p-3 border-t border-white/10 shrink-0">
        <div className="px-2 py-2 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">
              {member?.displayName || user?.displayName || 'Member'}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {member ? ROLE_LABELS[member.role] : 'Authenticated'}
            </div>
          </div>
          <button
            type="button"
            aria-label="Sign out"
            onClick={() => void logout()}
            className="p-2 text-slate-400 hover:text-white hover:bg-[#16253e] rounded-md cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f4f6fa] text-slate-900">
      {/* Desktop persistent navy sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen border-r border-slate-900">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-50 w-64 max-w-[82vw] h-full">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-14 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">MedTravel</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 truncate">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search workspace"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200/70 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline">Search</span>
              <span className="hidden lg:inline text-[10px] font-mono text-slate-400">⌘K</span>
            </button>
            <button
              type="button"
              onClick={toggleDensity}
              aria-label={`Switch table density (currently ${density})`}
              title={`Table density: ${density === 'compact' ? 'Compact' : 'Comfortable'}`}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Rows3 className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xl:inline">{density === 'compact' ? 'Compact' : 'Comfortable'}</span>
            </button>
            {!isInvestor && (
              <button
                type="button"
                onClick={() => setTrainingOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden md:inline">Training</span>
              </button>
            )}
            {!isInvestor && onOpenWizard && (
              <button
                type="button"
                onClick={onOpenWizard}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1d4ed8] bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Rocket className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Guided Wizard</span>
                <span className="sm:hidden">Wizard</span>
              </button>
            )}
            <button
              type="button"
              aria-label="Open notifications"
              onClick={() => setNotifOpen((v) => !v)}
              className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="ml-1 text-[10px] font-mono font-semibold text-white bg-[#1d4ed8] px-1 rounded">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-11 w-80 max-w-[90vw] bg-white border border-slate-200 rounded-lg shadow-lg p-3 z-40">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                  <span className="text-xs font-semibold text-slate-900">Notifications</span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">No notifications yet.</p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`p-2 rounded text-xs ${n.read ? 'bg-slate-50 text-slate-600' : 'bg-blue-50 text-slate-900'}`}
                      >
                        <div className="font-medium">{n.message}</div>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                          <span>{n.actorName}</span>
                          {!n.read && (
                            <button
                              type="button"
                              onClick={() => void markNotificationRead(n.id)}
                              className="text-blue-700 hover:underline cursor-pointer"
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {syncError && (
          <div className="mx-4 lg:mx-8 mt-4 px-4 py-2.5 text-xs bg-red-50 border border-red-200 text-red-900 rounded-md">
            Sync error: {syncError}
          </div>
        )}

        <main className="flex-1 px-4 py-6 lg:px-8 lg:py-7 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={onNavigate}
      />
      <TrainingWalkthroughModal
        open={trainingOpen}
        onClose={() => setTrainingOpen(false)}
        onNavigate={onNavigate}
      />
    </div>
  );
}
