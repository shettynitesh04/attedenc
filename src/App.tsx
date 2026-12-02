/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import type { NavPageId, NotificationItem } from './types/index.ts';
import { apiClient } from './services/api.ts';
import { DashboardLayout, NAV_ITEMS } from './layouts/DashboardLayout.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { OverviewPage } from './pages/OverviewPage.tsx';
import { StudentsPage } from './pages/StudentsPage.tsx';
import { FacultyPage } from './pages/FacultyPage.tsx';
import { DepartmentsPage } from './pages/DepartmentsPage.tsx';
import { SubjectsPage } from './pages/SubjectsPage.tsx';
import { AttendancePage } from './pages/AttendancePage.tsx';
import { ExaminationsPage } from './pages/ExaminationsPage.tsx';
import { ResultsPage } from './pages/ResultsPage.tsx';
import { SoftwareTestingPage } from './pages/SoftwareTestingPage.tsx';
import { TestCasesPage } from './pages/TestCasesPage.tsx';
import { TestExecutionPage } from './pages/TestExecutionPage.tsx';
import { AutomationTestingPage } from './pages/AutomationTestingPage.tsx';
import { DefectTrackingPage } from './pages/DefectTrackingPage.tsx';
import { TestReportsPage } from './pages/TestReportsPage.tsx';
import { NotificationsPage } from './pages/NotificationsPage.tsx';
import { AuditLogsPage } from './pages/AuditLogsPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';

function WorkspaceRouter() {
  const { user } = useAuth();
  const [activePage, setActivePage] = useState<NavPageId>('overview');
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  useEffect(() => {
    if (!user) {
      setActivePage('overview');
      setUnreadNotifications(0);
      return;
    }
    const allowed = NAV_ITEMS.filter((item) => item.roles.includes(user.roleSlug)).map((i) => i.id);
    if (!allowed.includes(activePage)) {
      setActivePage('overview');
    }
    apiClient
      .get<{ notifications: NotificationItem[] }>('/notifications')
      .then((res) => setUnreadNotifications(res.notifications.filter((n) => n.is_read === 0).length))
      .catch(() => {});
  }, [user]);

  if (!user) {
    return <LoginPage />;
  }

  const renderPage = () => {
    switch (activePage) {
      case 'overview':
        return <OverviewPage onNavigate={setActivePage} />;
      case 'students':
        return <StudentsPage onNavigate={setActivePage} />;
      case 'faculty':
        return <FacultyPage />;
      case 'departments':
        return <DepartmentsPage />;
      case 'subjects':
        return <SubjectsPage />;
      case 'attendance':
        return <AttendancePage />;
      case 'examinations':
        return <ExaminationsPage />;
      case 'results':
        return <ResultsPage />;
      case 'software_testing':
        return <SoftwareTestingPage onNavigate={setActivePage} />;
      case 'test_cases':
        return <TestCasesPage />;
      case 'test_execution':
        return <TestExecutionPage />;
      case 'automation_testing':
        return <AutomationTestingPage />;
      case 'defect_tracking':
        return <DefectTrackingPage />;
      case 'test_reports':
        return <TestReportsPage />;
      case 'notifications':
        return <NotificationsPage onCountChange={setUnreadNotifications} />;
      case 'audit_logs':
        return <AuditLogsPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <OverviewPage onNavigate={setActivePage} />;
    }
  };

  return (
    <DashboardLayout
      activePage={activePage}
      onNavigate={setActivePage}
      unreadNotifications={unreadNotifications}
    >
      {renderPage()}
    </DashboardLayout>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <WorkspaceRouter />
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
