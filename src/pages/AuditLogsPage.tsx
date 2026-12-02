import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { apiClient } from '../services/api.ts';
import { useToast } from '../context/ToastContext.tsx';
import type { AuditLogItem } from '../types/index.ts';
import { StatusIndicator } from '../components/StatusIndicator.tsx';

export function AuditLogsPage() {
  const { addToast } = useToast();
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [search, setSearch] = useState('');

  const load = async () => {
    try {
      const qs = search ? `?search=${encodeURIComponent(search)}` : '';
      const res = await apiClient.get<{ logs: AuditLogItem[] }>(`/audit-logs${qs}`);
      setLogs(res.logs);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to load audit logs.');
    }
  };

  useEffect(() => {
    load();
  }, [search]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Immutable Audit Logs</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Complete trace of authentication events, attendance edits, result publications, test executions, and settings changes
        </p>
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search actor email, entity, or details..."
          className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm"
        />
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
              <th className="py-3 px-4 font-medium">Timestamp</th>
              <th className="py-3 px-4 font-medium">Actor · Role</th>
              <th className="py-3 px-4 font-medium">Action</th>
              <th className="py-3 px-4 font-medium">Entity</th>
              <th className="py-3 px-4 font-medium">Details</th>
              <th className="py-3 px-4 font-medium text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {logs.map((log) => (
              <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <td className="py-2.5 px-4 font-mono whitespace-nowrap text-slate-500">{log.created_at}</td>
                <td className="py-2.5 px-4 whitespace-nowrap">
                  {log.actor_email} <span className="text-slate-400">· {log.actor_role}</span>
                </td>
                <td className="py-2.5 px-4 font-mono font-semibold">{log.action}</td>
                <td className="py-2.5 px-4 font-mono text-slate-500">
                  {log.entity_type}{log.entity_id ? `:${log.entity_id}` : ''}
                </td>
                <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 max-w-md truncate">{log.details}</td>
                <td className="py-2.5 px-4 text-right"><StatusIndicator status={log.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
