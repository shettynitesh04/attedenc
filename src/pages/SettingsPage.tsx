import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { apiClient } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { StatusIndicator } from '../components/StatusIndicator.tsx';

interface UserRow {
  id: number;
  full_name: string;
  email: string;
  is_active: number;
  failed_attempts: number;
  last_login_at: string | null;
  role_id: number;
  role_name: string;
  role_slug: string;
}

export function SettingsPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const isSuperAdmin = user?.roleSlug === 'super_admin';

  const [settings, setSettings] = useState<Record<string, string>>({});
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<Array<{ id: number; name: string }>>([]);
  const [loginHistory, setLoginHistory] = useState<Array<{ id: number; actor_email: string; action: string; details: string; status: string; created_at: string }>>([]);
  const [openApiJson, setOpenApiJson] = useState<string>('');

  const load = async () => {
    try {
      const [metaRes, histRes, specRes] = await Promise.all([
        apiClient.get<{ settings: Array<{ key: string; value: string }> }>('/academics/meta'),
        apiClient.get<{ history: typeof loginHistory }>('/auth/login-history'),
        apiClient.get<Record<string, unknown>>('/openapi.json'),
      ]);
      const map: Record<string, string> = {};
      for (const s of metaRes.settings) map[s.key] = s.value;
      setSettings(map);
      setLoginHistory(histRes.history);
      setOpenApiJson(JSON.stringify(specRes, null, 2));

      if (isSuperAdmin || user?.roleSlug === 'dept_admin') {
        const uRes = await apiClient.get<{ users: UserRow[]; roles: Array<{ id: number; name: string }> }>('/users');
        setUsers(uRes.users);
        setRoles(uRes.roles);
      }
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to load settings.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const saveAcademicRules = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.put('/academics/settings', settings);
      addToast('success', 'Academic & security thresholds saved.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to update settings.');
    }
  };

  const toggleUserStatus = async (u: UserRow) => {
    try {
      await apiClient.patch(`/users/${u.id}/status`, { is_active: u.is_active === 1 ? 0 : 1 });
      addToast('success', `Account ${u.is_active === 1 ? 'deactivated' : 'activated'}.`);
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Could not update user status.');
    }
  };

  const changeUserRole = async (userId: number, roleId: number) => {
    try {
      await apiClient.patch(`/users/${userId}/role`, { role_id: roleId });
      addToast('success', 'User role updated.');
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Role change failed.');
    }
  };

  const downloadBackup = async () => {
    try {
      const backup = await apiClient.get<Record<string, unknown>>('/admin/backup');
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `arms_qa_backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      addToast('success', 'Full database JSON backup downloaded.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Backup export failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            System Settings, Permissions &amp; API Docs
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Configurable academic rules, user activation/deactivation, login security history, DB backup &amp; OpenAPI 3.0
          </p>
        </div>
        {isSuperAdmin && (
          <button
            onClick={downloadBackup}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium w-fit"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export DB Backup (JSON)</span>
          </button>
        )}
      </div>

      {/* Academic Rules */}
      {isSuperAdmin && (
        <form onSubmit={saveAcademicRules} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-xs">
          <h2 className="text-sm font-semibold">Configurable Academic &amp; Security Rules</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block font-medium mb-1">Minimum Attendance (%)</label>
              <input
                type="number"
                value={settings.min_attendance_percentage || '75'}
                onChange={(e) => setSettings({ ...settings, min_attendance_percentage: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Default Passing (%)</label>
              <input
                type="number"
                value={settings.passing_percentage || '40'}
                onChange={(e) => setSettings({ ...settings, passing_percentage: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Max Failed Login Attempts</label>
              <input
                type="number"
                value={settings.max_login_attempts || '5'}
                onChange={(e) => setSettings({ ...settings, max_login_attempts: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Allow Negative Marks</label>
              <select
                value={settings.allow_negative_marks || 'false'}
                onChange={(e) => setSettings({ ...settings, allow_negative_marks: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="false">Disabled (Strict)</option>
                <option value="true">Enabled</option>
              </select>
            </div>
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">
            Save Configuration
          </button>
        </form>
      )}

      {/* User & Role Management */}
      {users.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="text-sm font-semibold">User Accounts &amp; Role Permissions</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Name</th>
                  <th className="py-2 pr-3 font-medium">Email</th>
                  <th className="py-2 pr-3 font-medium">Role</th>
                  <th className="py-2 pr-3 font-medium text-right">Failed Logins</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  {isSuperAdmin && <th className="py-2 font-medium text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 pr-3 font-medium">{u.full_name}</td>
                    <td className="py-2.5 pr-3 text-slate-500">{u.email}</td>
                    <td className="py-2.5 pr-3">
                      {isSuperAdmin ? (
                        <select
                          value={u.role_id}
                          onChange={(e) => changeUserRole(u.id, Number(e.target.value))}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                        >
                          {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                        </select>
                      ) : (
                        u.role_name
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono">{u.failed_attempts}</td>
                    <td className="py-2.5 pr-3"><StatusIndicator status={u.is_active === 1 ? 'Active' : 'Inactive'} /></td>
                    {isSuperAdmin && (
                      <td className="py-2.5 text-right">
                        <button
                          onClick={() => toggleUserStatus(u)}
                          className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          {u.is_active === 1 ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Login History & OpenAPI Spec */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="text-sm font-semibold">Login &amp; Failed Attempt Monitoring</h2>
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {loginHistory.map((h) => (
              <div key={h.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-mono font-medium truncate">{h.action} · {h.actor_email}</div>
                  <div className="text-slate-500 truncate">{h.details}</div>
                </div>
                <StatusIndicator status={h.status} />
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="text-sm font-semibold">Swagger / OpenAPI 3.0 Specification (/api/v1/openapi.json)</h2>
          <pre className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-mono max-h-72 overflow-auto">
            {openApiJson}
          </pre>
        </div>
      </div>
    </div>
  );
}
