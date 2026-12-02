import React, { useState } from 'react';
import {
  LayoutDashboard,
  GraduationCap,
  Users,
  Building2,
  BookOpen,
  CalendarCheck,
  FileSpreadsheet,
  Award,
  FlaskConical,
  ClipboardCheck,
  Activity,
  Cpu,
  Bug,
  FileText,
  Bell,
  History,
  Settings,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import type { NavPageId, RoleSlug } from '../types/index.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';

interface NavItem {
  id: NavPageId;
  label: string;
  section: 'Academic' | 'Testing & QA' | 'Governance';
  icon: React.ComponentType<{ className?: string }>;
  roles: RoleSlug[];
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', section: 'Academic', icon: LayoutDashboard, roles: ['super_admin', 'dept_admin', 'faculty', 'student', 'tester'] },
  { id: 'attendance', label: 'Attendance', section: 'Academic', icon: CalendarCheck, roles: ['super_admin', 'dept_admin', 'faculty', 'student'] },
  { id: 'students', label: 'Students', section: 'Academic', icon: GraduationCap, roles: ['super_admin', 'dept_admin', 'faculty'] },
  { id: 'faculty', label: 'Faculty', section: 'Academic', icon: Users, roles: ['super_admin', 'dept_admin'] },
  { id: 'departments', label: 'Departments', section: 'Academic', icon: Building2, roles: ['super_admin', 'dept_admin'] },
  { id: 'subjects', label: 'Subjects', section: 'Academic', icon: BookOpen, roles: ['super_admin', 'dept_admin', 'faculty'] },
  { id: 'examinations', label: 'Examinations', section: 'Academic', icon: FileSpreadsheet, roles: ['super_admin', 'dept_admin', 'faculty'] },
  { id: 'results', label: 'Results', section: 'Academic', icon: Award, roles: ['super_admin', 'dept_admin', 'faculty', 'student'] },
  { id: 'software_testing', label: 'Software Testing', section: 'Testing & QA', icon: FlaskConical, roles: ['super_admin', 'dept_admin', 'tester'] },
  { id: 'test_cases', label: 'Test Cases', section: 'Testing & QA', icon: ClipboardCheck, roles: ['super_admin', 'tester'] },
  { id: 'test_execution', label: 'Test Execution', section: 'Testing & QA', icon: Activity, roles: ['super_admin', 'tester'] },
  { id: 'automation_testing', label: 'Automation Testing', section: 'Testing & QA', icon: Cpu, roles: ['super_admin', 'tester'] },
  { id: 'defect_tracking', label: 'Defect Tracking', section: 'Testing & QA', icon: Bug, roles: ['super_admin', 'dept_admin', 'tester'] },
  { id: 'test_reports', label: 'Test Reports', section: 'Testing & QA', icon: FileText, roles: ['super_admin', 'dept_admin', 'tester'] },
  { id: 'notifications', label: 'Notifications', section: 'Governance', icon: Bell, roles: ['super_admin', 'dept_admin', 'faculty', 'student', 'tester'] },
  { id: 'audit_logs', label: 'Audit Logs', section: 'Governance', icon: History, roles: ['super_admin', 'dept_admin', 'tester'] },
  { id: 'settings', label: 'Settings', section: 'Governance', icon: Settings, roles: ['super_admin', 'dept_admin', 'faculty', 'student', 'tester'] },
];

interface DashboardLayoutProps {
  activePage: NavPageId;
  onNavigate: (page: NavPageId) => void;
  unreadNotifications: number;
  children: React.ReactNode;
}

export function DashboardLayout({
  activePage,
  onNavigate,
  unreadNotifications,
  children,
}: DashboardLayoutProps) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const visibleItems = NAV_ITEMS.filter((item) =>
    user ? item.roles.includes(user.roleSlug) : false
  );

  const activeItem = NAV_ITEMS.find((n) => n.id === activePage);
  const sections: Array<NavItem['section']> = ['Academic', 'Testing & QA', 'Governance'];

  const handleSelect = (id: NavPageId) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="h-16 px-5 flex items-center border-b border-slate-200 dark:border-slate-800">
          <span className="font-display font-bold text-base tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            ARMS &amp; QA Platform
          </span>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main Navigation">
          {sections.map((section) => {
            const items = visibleItems.filter((i) => i.section === section);
            if (items.length === 0) return null;
            return (
              <div key={section}>
                <div className="px-3 mb-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  {section}
                </div>
                <div className="space-y-0.5">
                  {items.map((item) => {
                    const Icon = item.icon;
                    const isActive = activePage === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => handleSelect(item.id)}
                        className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                          isActive
                            ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.id === 'notifications' && unreadNotifications > 0 && (
                          <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                            {unreadNotifications}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
          <div className="font-medium text-slate-900 dark:text-slate-100 truncate">{user?.fullName}</div>
          <div className="truncate mt-0.5">{user?.roleName}</div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-white dark:bg-slate-900 h-full border-r border-slate-200 dark:border-slate-800 flex flex-col">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="font-display font-bold text-base text-slate-900 dark:text-white">
                ARMS &amp; QA Platform
              </span>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close navigation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleSelect(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      isActive
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="relative overflow-hidden h-16 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-4 shrink-0">
          <img
            src="/assets/aistudio/image_0ad127c4.png"
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center opacity-20 dark:opacity-15"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-white/95 via-white/88 to-white/95 dark:from-slate-900/95 dark:via-slate-900/88 dark:to-slate-900/95" />
          <div className="relative z-10 flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 truncate">
              <span className="hidden sm:inline">{activeItem?.section || 'Workspace'}</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeItem?.label || 'Overview'}
              </span>
            </div>
          </div>

          <div className="relative z-10 flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              onClick={() => onNavigate('notifications')}
              className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Open notifications"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="ml-1 font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                  {unreadNotifications}
                </span>
              )}
            </button>

            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            <button
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
