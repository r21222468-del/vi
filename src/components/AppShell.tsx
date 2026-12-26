import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  Building2,
  Calculator,
  CalendarCheck,
  FileText,
  FolderKanban,
  Globe2,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  SearchCheck,
  Settings,
  ShieldAlert,
  Users,
  X,
  Bell,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { ROLE_LABELS } from '../lib/constants';
import { markNotificationRead } from '../services/firestoreService';
import type { NavPageId } from '../types/models';

const NAV_ITEMS: Array<{
  id: NavPageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  hideForInvestor?: boolean;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'research', label: 'Research Workspace', icon: SearchCheck },
  { id: 'agents', label: 'Five-Agent Analysis', icon: Bot },
  { id: 'competitors', label: 'Competitor Intelligence', icon: BarChart3 },
  { id: 'market', label: 'Market Analysis', icon: Globe2 },
  { id: 'providers', label: 'Provider CRM', icon: Building2, hideForInvestor: true },
  { id: 'financials', label: 'Financial Model', icon: Calculator },
  { id: 'weekly', label: 'Weekly Metrics', icon: CalendarCheck, hideForInvestor: true },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'tasks', label: 'Tasks & Collaboration', icon: FolderKanban, hideForInvestor: true },
  { id: 'investor', label: 'Investor Reports', icon: Activity },
  { id: 'risk', label: 'Risk & Compliance', icon: ShieldAlert },
  { id: 'activity', label: 'Activity Log', icon: History, hideForInvestor: true },
  { id: 'team', label: 'Team Management', icon: Users, hideForInvestor: true },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function AppShell({
  activePage,
  onNavigate,
  children,
}: {
  activePage: NavPageId;
  onNavigate: (page: NavPageId) => void;
  children: React.ReactNode;
}) {
  const { member, user, logout } = useAuth();
  const { isInvestor, notifications, syncError } = useWorkspace();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const visibleItems = NAV_ITEMS.filter((item) => !(isInvestor && item.hideForInvestor));
  const unreadCount = notifications.filter((n) => !n.read).length;
  const activeLabel = NAV_ITEMS.find((n) => n.id === activePage)?.label || 'Dashboard';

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

      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5" aria-label="Primary navigation">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2 text-[13px] font-medium rounded-md transition-colors whitespace-nowrap text-left cursor-pointer ${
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

          <div className="flex items-center gap-3 shrink-0 relative">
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
    </div>
  );
}
