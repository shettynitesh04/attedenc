import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { RefreshCw } from 'lucide-react';
import { apiClient } from '../services/api.ts';
import { useToast } from '../context/ToastContext.tsx';
import { StatusIndicator } from '../components/StatusIndicator.tsx';

interface QaAnalyticsResponse {
  metrics: {
    totalCases: number;
    executedCases: number;
    passedCases: number;
    failedCases: number;
    blockedCases: number;
    retestCases: number;
    pendingCases: number;
    executionPct: number;
    passPct: number;
    failurePct: number;
    totalDefects: number;
    openDefects: number;
    defectDensity: number;
    codeCoveragePct: number;
    regressionStatus: string;
  };
  charts: {
    executionPie: Array<{ name: string; value: number; color: string }>;
    passedVsFailedByType: Array<{ type: string; passed: number; failed: number; attention: number; pending: number }>;
    progressLine: Array<{ day: string; cumulativeRuns: number; passRate: number }>;
    defectSeverity: Array<{ name: string; value: number }>;
    defectStatus: Array<{ name: string; value: number }>;
    testingTypeComparison: Array<{ type: string; total: number; passed: number; failed: number }>;
    weeklyExecution: Array<{ day: string; totalRuns: number; passedRuns: number; failedRuns: number }>;
    codeCoverageBySuite: Array<{ suite: string; coverage: number; runs: number }>;
  };
  recentAutomation: Array<{
    run_batch_id: string;
    execution_mode: string;
    total: number;
    passed: number;
    failed: number;
    avgDurationMs: number;
    executedAt: string;
    executedBy: string;
  }>;
}

const SEVERITY_COLORS: Record<string, string> = {
  Critical: '#DC2626',
  High: '#EA580C',
  Medium: '#D97706',
  Low: '#2563EB',
};

export function TestExecutionPage() {
  const { addToast } = useToast();
  const [data, setData] = useState<QaAnalyticsResponse | null>(null);

  const load = async () => {
    try {
      const res = await apiClient.get<QaAnalyticsResponse>('/qa/analytics');
      setData(res);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to load QA analytics.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (!data) {
    return <div className="py-12 text-center text-sm text-slate-500">Loading real-time QA execution telemetry...</div>;
  }

  const m = data.metrics;
  const c = data.charts;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Test Execution Dashboard
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            8 live interactive Recharts analytics computed strictly from database test executions and defects
          </p>
        </div>
        <button
          onClick={load}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium w-fit"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Metrics</span>
        </button>
      </div>

      {/* KPI Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Total · Executed</div>
          <div className="mt-1 font-mono text-xl font-semibold">{m.totalCases} / {m.executedCases}</div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">{m.executionPct}% executed</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Passed · Pass %</div>
          <div className="mt-1 font-mono text-xl font-semibold text-emerald-600">{m.passedCases} ({m.passPct}%)</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Failed · Fail %</div>
          <div className="mt-1 font-mono text-xl font-semibold text-red-600">{m.failedCases} ({m.failurePct}%)</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Blocked · Pending</div>
          <div className="mt-1 font-mono text-xl font-semibold">{m.blockedCases} / {m.pendingCases}</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Defect Density</div>
          <div className="mt-1 font-mono text-xl font-semibold">{m.defectDensity}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">{m.openDefects} open / {m.totalDefects} total</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Coverage · Regression</div>
          <div className="mt-1 font-mono text-xl font-semibold">{m.codeCoveragePct}%</div>
          <div className="mt-0.5"><StatusIndicator status={m.regressionStatus} /></div>
        </div>
      </div>

      {/* 8 Interactive Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Test Case Execution Pie Chart */}
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h2 className="text-sm font-semibold mb-3">1. Test Case Execution Status (Pie)</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={c.executionPie} dataKey="value" nameKey="name" outerRadius={85} label>
                  {c.executionPie.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. Passed vs Failed Bar Chart */}
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h2 className="text-sm font-semibold mb-3">2. Passed vs Failed by Testing Type</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={c.passedVsFailedByType}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="type" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="passed" name="Passed" fill="#16A34A" />
                <Bar dataKey="failed" name="Failed" fill="#DC2626" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 3. Testing Progress Line Chart */}
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h2 className="text-sm font-semibold mb-3">3. Cumulative Testing Progress &amp; Pass Rate</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={c.progressLine}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="cumulativeRuns" name="Cumulative Runs" stroke="#2563EB" strokeWidth={2} />
                <Line type="monotone" dataKey="passRate" name="Pass Rate %" stroke="#16A34A" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 4. Defect Severity Doughnut Chart */}
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h2 className="text-sm font-semibold mb-3">4. Defect Severity Distribution (Doughnut)</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={c.defectSeverity} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85} label>
                  {c.defectSeverity.map((entry) => (
                    <Cell key={entry.name} fill={SEVERITY_COLORS[entry.name] || '#64748B'} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 5. Defect Status Distribution */}
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h2 className="text-sm font-semibold mb-3">5. Defect Lifecycle Status Distribution</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={c.defectStatus}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="value" name="Defects" fill="#D97706" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 6. Testing Type Comparison Chart */}
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h2 className="text-sm font-semibold mb-3">6. Testing Type Coverage Comparison</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={c.testingTypeComparison} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis dataKey="type" type="category" width={90} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="total" name="Total Cases" fill="#2563EB" />
                <Bar dataKey="passed" name="Passed" fill="#16A34A" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 7. Weekly Test Execution Chart */}
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h2 className="text-sm font-semibold mb-3">7. Weekly Test Execution Volume</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={c.weeklyExecution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Area type="monotone" dataKey="passedRuns" name="Passed" stackId="1" stroke="#16A34A" fill="#16A34A" fillOpacity={0.35} />
                <Area type="monotone" dataKey="failedRuns" name="Failed" stackId="1" stroke="#DC2626" fill="#DC2626" fillOpacity={0.35} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 8. Code Coverage Chart */}
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h2 className="text-sm font-semibold mb-3">8. Code &amp; Suite Verification Coverage (%)</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={c.codeCoverageBySuite}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="suite" tick={{ fontSize: 10 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="coverage" name="Coverage %" fill="#0EA5E9" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Automation & Execution History */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h2 className="text-sm font-semibold mb-3">Execution Batch History</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2 pr-4 font-medium">Batch ID</th>
                <th className="py-2 pr-4 font-medium">Mode</th>
                <th className="py-2 pr-4 font-medium text-right">Checks</th>
                <th className="py-2 pr-4 font-medium text-right">Passed / Failed</th>
                <th className="py-2 pr-4 font-medium text-right">Avg Duration</th>
                <th className="py-2 font-medium text-right">Executed By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.recentAutomation.map((b) => (
                <tr key={b.run_batch_id}>
                  <td className="py-2.5 pr-4 font-mono font-semibold">{b.run_batch_id}</td>
                  <td className="py-2.5 pr-4"><StatusIndicator status={b.execution_mode} /></td>
                  <td className="py-2.5 pr-4 text-right font-mono">{b.total}</td>
                  <td className="py-2.5 pr-4 text-right font-mono">
                    <span className="text-emerald-600">{b.passed}</span> / <span className="text-red-600">{b.failed}</span>
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono">{b.avgDurationMs} ms</td>
                  <td className="py-2.5 text-right text-slate-500">{b.executedBy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
