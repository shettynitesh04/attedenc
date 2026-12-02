import { useState } from 'react';
import { Play, Shield, Zap, GitCompare, Terminal } from 'lucide-react';
import { apiClient } from '../services/api.ts';
import { useToast } from '../context/ToastContext.tsx';
import { StatusIndicator } from '../components/StatusIndicator.tsx';

interface SuiteRunReport {
  batchId: string;
  suiteType: string;
  startedAt: string;
  totalTests: number;
  passed: number;
  failed: number;
  durationMs: number;
  coveragePct: number;
  assertions: Array<{
    name: string;
    mappedCaseCode?: string;
    status: 'Passed' | 'Failed';
    durationMs: number;
    expected: string;
    actual: string;
    category: string;
  }>;
  performanceMetrics?: {
    concurrency: number;
    totalRequests: number;
    minMs: number;
    avgMs: number;
    p95Ms: number;
    maxMs: number;
    throughputRps: number;
    errorRatePct: number;
    heapUsedMb: number;
  };
  regressionDiffs?: Array<{
    caseCode: string;
    previousStatus: string;
    currentStatus: string;
    regressed: boolean;
  }>;
}

const SUITE_CARDS = [
  {
    id: 'unit' as const,
    title: 'Run Unit Suite',
    subtitle: 'Tests attendance %, boundary zero-division, grade equivalence partitions, SGPA, date checks, scrypt & JWT.',
    icon: Play,
  },
  {
    id: 'integration' as const,
    title: 'Run API Integration Suite',
    subtitle: 'Fires real HTTP requests verifying /health, JWT login, 409 duplicates, Zod 400 validation & atomic rollback.',
    icon: Terminal,
  },
  {
    id: 'security' as const,
    title: 'Run OWASP Security Suite',
    subtitle: 'Probes live endpoints with SQLi payloads, XSS inputs, tampered JWTs, IDOR student checks & unassigned faculty 403.',
    icon: Shield,
  },
  {
    id: 'performance' as const,
    title: 'Run Load & Performance Suite',
    subtitle: 'Dispatches concurrent virtual HTTP workers measuring real min/avg/p95/max latency, req/s throughput & heap RAM.',
    icon: Zap,
  },
  {
    id: 'regression' as const,
    title: 'Run Regression Suite',
    subtitle: 'Re-executes automated TC001–TC020 assertions and compares outcomes against prior baseline status.',
    icon: GitCompare,
  },
];

export function AutomationTestingPage() {
  const { addToast } = useToast();
  const [runningType, setRunningType] = useState<string | null>(null);
  const [concurrency, setConcurrency] = useState(20);
  const [lastReport, setLastReport] = useState<SuiteRunReport | null>(null);

  const runSuite = async (suiteType: 'unit' | 'integration' | 'security' | 'performance' | 'regression') => {
    setRunningType(suiteType);
    try {
      const report = await apiClient.post<SuiteRunReport>('/qa/automation/run', {
        suiteType,
        concurrency,
      });
      setLastReport(report);
      addToast(
        report.failed === 0 ? 'success' : 'error',
        `${suiteType.toUpperCase()} completed: ${report.passed}/${report.totalTests} passed in ${report.durationMs}ms.`
      );
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Automated run failed.');
    } finally {
      setRunningType(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Automated Testing Workbench
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Live in-process test execution engine · Real HTTP/DB assertions persisted to test_executions
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <label className="font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
            Load Concurrency: <span className="font-mono font-semibold">{concurrency} workers</span>
          </label>
          <input
            type="range"
            min={5}
            max={50}
            step={5}
            value={concurrency}
            onChange={(e) => setConcurrency(Number(e.target.value))}
            className="w-28"
          />
        </div>
      </div>

      {/* Suite Triggers */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {SUITE_CARDS.map((card) => {
          const Icon = card.icon;
          const isRunning = runningType === card.id;
          return (
            <div key={card.id} className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{card.title}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">{card.subtitle}</p>
              </div>
              <button
                disabled={Boolean(runningType)}
                onClick={() => runSuite(card.id)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50"
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{isRunning ? 'Executing Live Checks...' : card.title}</span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Live Execution Output */}
      {lastReport && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Batch {lastReport.batchId} ({lastReport.suiteType.toUpperCase()})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 font-mono">
                Duration: {lastReport.durationMs}ms · Coverage: {lastReport.coveragePct}% · Passed: {lastReport.passed}/{lastReport.totalTests}
              </p>
            </div>
            <StatusIndicator status={lastReport.failed === 0 ? 'Passed' : 'Failed'} />
          </div>

          {lastReport.performanceMetrics && (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Requests</div>
                <div className="font-mono font-semibold text-sm mt-0.5">{lastReport.performanceMetrics.totalRequests}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Min Latency</div>
                <div className="font-mono font-semibold text-sm mt-0.5">{lastReport.performanceMetrics.minMs} ms</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Avg Latency</div>
                <div className="font-mono font-semibold text-sm mt-0.5">{lastReport.performanceMetrics.avgMs} ms</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">P95 Latency</div>
                <div className="font-mono font-semibold text-sm mt-0.5">{lastReport.performanceMetrics.p95Ms} ms</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Throughput</div>
                <div className="font-mono font-semibold text-sm mt-0.5">{lastReport.performanceMetrics.throughputRps} req/s</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Error Rate</div>
                <div className="font-mono font-semibold text-sm mt-0.5">{lastReport.performanceMetrics.errorRatePct}%</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Node Heap</div>
                <div className="font-mono font-semibold text-sm mt-0.5">{lastReport.performanceMetrics.heapUsedMb} MB</div>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Assertion</th>
                  <th className="py-2 pr-3 font-medium">TC ID</th>
                  <th className="py-2 pr-3 font-medium">Expected</th>
                  <th className="py-2 pr-3 font-medium">Actual Outcome</th>
                  <th className="py-2 pr-3 font-medium text-right">Time</th>
                  <th className="py-2 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {lastReport.assertions.map((a, i) => (
                  <tr key={i}>
                    <td className="py-2.5 pr-3 font-medium">{a.name}</td>
                    <td className="py-2.5 pr-3 font-mono text-blue-600 dark:text-blue-400">{a.mappedCaseCode || '-'}</td>
                    <td className="py-2.5 pr-3 text-slate-500">{a.expected}</td>
                    <td className="py-2.5 pr-3 font-mono text-[11px]">{a.actual}</td>
                    <td className="py-2.5 pr-3 text-right font-mono">{a.durationMs} ms</td>
                    <td className="py-2.5 text-right"><StatusIndicator status={a.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {lastReport.regressionDiffs && lastReport.regressionDiffs.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold mb-2">Regression Baseline Comparison</h3>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2">Test Case</th>
                    <th className="py-2">Previous Status</th>
                    <th className="py-2">Current Run</th>
                    <th className="py-2 text-right">Regression Detected</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {lastReport.regressionDiffs.map((d) => (
                    <tr key={d.caseCode}>
                      <td className="py-2 font-mono font-semibold">{d.caseCode}</td>
                      <td className="py-2"><StatusIndicator status={d.previousStatus} /></td>
                      <td className="py-2"><StatusIndicator status={d.currentStatus} /></td>
                      <td className="py-2 text-right font-mono">{d.regressed ? 'YES (Flagged)' : 'No'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* External CI/CD & Python/Playwright/Locust/Postman Suites */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          Bundled External Automation, Load &amp; CI/CD Suites
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="font-semibold">Pytest + Coverage.py</div>
            <div className="font-mono text-[11px] text-slate-500 mt-1">tests/unit/test_calculations.py</div>
            <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 mt-2">
              coverage run -m pytest tests/unit -v
            </div>
          </div>
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="font-semibold">Playwright Browser E2E</div>
            <div className="font-mono text-[11px] text-slate-500 mt-1">tests/automation/test_playwright_e2e.py</div>
            <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 mt-2">
              pytest tests/automation -v
            </div>
          </div>
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="font-semibold">Locust Load Testing</div>
            <div className="font-mono text-[11px] text-slate-500 mt-1">tests/performance/locustfile.py</div>
            <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 mt-2">
              locust -f tests/performance/locustfile.py
            </div>
          </div>
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="font-semibold">Postman &amp; GitHub Actions</div>
            <div className="font-mono text-[11px] text-slate-500 mt-1">tests/postman/ARMS_QA_Collection.json</div>
            <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 mt-2">
              .github/workflows/ci_cd_qa.yml
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
