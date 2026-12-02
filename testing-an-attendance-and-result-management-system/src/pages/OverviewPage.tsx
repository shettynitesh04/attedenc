import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LineChart,
  Line,
} from 'recharts';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { apiClient } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import type { NavPageId } from '../types/index.ts';
import { StatusIndicator } from '../components/StatusIndicator.tsx';

interface OverviewResponse {
  totals: {
    students: number;
    faculty: number;
    departments: number;
    subjects: number;
    examinations: number;
  };
  overallAttendancePct: number;
  overallPassPct: number;
  minAttendanceThreshold: number;
  qaStats: {
    totalCases: number;
    executedCases: number;
    passedCases: number;
    failedCases: number;
    openDefects: number;
  };
  deptAttendanceChart: Array<{ department: string; attendancePct: number; conducted: number }>;
  subjectPerformance: Array<{ subjectCode: string; subjectName: string; avgPercentage: number; entries: number; passed: number }>;
  pendingActivities: Array<{ type: string; label: string }>;
  recentActivities: Array<{
    id: number;
    actor_email: string;
    actor_role: string;
    action: string;
    entity_type: string;
    details: string;
    status: string;
    created_at: string;
  }>;
  studentPersonal: {
    studentUid: string;
    attendancePct: number;
    shortage: boolean;
    sgpa: number;
    publishedResultsCount: number;
  } | null;
}

export function OverviewPage({ onNavigate }: { onNavigate: (page: NavPageId) => void }) {
  const { user } = useAuth();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOverview = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get<OverviewResponse>('/dashboard/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load overview metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 text-sm text-red-700 dark:text-red-400">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const isTester = user?.roleSlug === 'tester';
  const isStudent = user?.roleSlug === 'student';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            {isTester
              ? 'Quality Assurance Overview'
              : isStudent
                ? 'Student Academic Overview'
                : 'Institutional Operations Overview'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Signed in as {user?.fullName} · {user?.roleName} · Live SQLite metrics
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={loadOverview}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          {isTester ? (
            <button
              onClick={() => onNavigate('automation_testing')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap"
            >
              <span>Run Automated Tests</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : isStudent ? (
            <button
              onClick={() => onNavigate('results')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap"
            >
              <span>View My Results</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              onClick={() => onNavigate('attendance')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap"
            >
              <span>Mark Attendance</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Student Scoped Card */}
      {isStudent && data.studentPersonal && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="text-xs text-slate-500 dark:text-slate-400">SRN</div>
            <div className="mt-1.5 font-mono text-xl font-semibold text-slate-900 dark:text-white">
              {data.studentPersonal.studentUid}
            </div>
          </div>
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="text-xs text-slate-500 dark:text-slate-400">My Attendance Rate</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 dark:text-white">
              {data.studentPersonal.attendancePct}%
            </div>
            <div className="mt-1">
              <StatusIndicator status={data.studentPersonal.shortage ? 'Failed' : 'Passed'} />
            </div>
          </div>
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="text-xs text-slate-500 dark:text-slate-400">Published SGPA</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 dark:text-white">
              {data.studentPersonal.sgpa.toFixed(2)}
            </div>
          </div>
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="text-xs text-slate-500 dark:text-slate-400">Published Subjects</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 dark:text-white">
              {data.studentPersonal.publishedResultsCount}
            </div>
          </div>
        </div>
      )}

      {/* Primary KPI Grid */}
      {!isStudent && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="text-xs text-slate-500 dark:text-slate-400">Students</div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">{data.totals.students}</div>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="text-xs text-slate-500 dark:text-slate-400">Faculty</div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">{data.totals.faculty}</div>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="text-xs text-slate-500 dark:text-slate-400">Departments · Subjects</div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {data.totals.departments} / {data.totals.subjects}
            </div>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="text-xs text-slate-500 dark:text-slate-400">Overall Attendance</div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">{data.overallAttendancePct}%</div>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="text-xs text-slate-500 dark:text-slate-400">Exam Pass Rate</div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">{data.overallPassPct}%</div>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="text-xs text-slate-500 dark:text-slate-400">QA Cases · Open Bugs</div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {data.qaStats.passedCases}/{data.qaStats.totalCases} · {data.qaStats.openDefects}
            </div>
          </div>
        </div>
      )}

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Department Attendance Rate (%)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Minimum policy threshold: {data.minAttendanceThreshold}%
              </p>
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.deptAttendanceChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="department" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="attendancePct" name="Attendance %" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Subject-Wise Average Examination Score (%)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Computed from live recorded marksheets
              </p>
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.subjectPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="subjectCode" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Line type="monotone" dataKey="avgPercentage" name="Average %" stroke="#16A34A" strokeWidth={2.5} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Pending & Recent Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">Pending Activities</h2>
          {data.pendingActivities.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No pending operational or QA tasks.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.pendingActivities.map((act, idx) => (
                <li key={idx} className="py-3 text-xs flex items-start justify-between gap-2">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{act.label}</span>
                  <span className="font-mono text-slate-500 shrink-0">{act.type}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="lg:col-span-8 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Recent System Activities</h2>
            {!isStudent && (
              <button
                onClick={() => onNavigate('audit_logs')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                View Audit Trail
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3 font-medium">Action</th>
                  <th className="py-2 pr-3 font-medium">Actor</th>
                  <th className="py-2 pr-3 font-medium">Details</th>
                  <th className="py-2 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentActivities.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 pr-3 font-mono font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {log.actor_email}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-500 dark:text-slate-400 max-w-xs truncate">
                      {log.details}
                    </td>
                    <td className="py-2.5 text-right">
                      <StatusIndicator status={log.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
