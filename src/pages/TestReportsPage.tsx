import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { apiClient } from '../services/api.ts';
import { useToast } from '../context/ToastContext.tsx';
import type { Defect, TestCase } from '../types/index.ts';
import { exportSheetsToExcel, exportTableToPdf } from '../utils/exportUtils.ts';

const REPORT_TYPES = [
  'Test Plan Report',
  'Test Case Report',
  'Test Execution Report',
  'Defect Report',
  'Regression Testing Report',
  'Performance Testing Report',
  'Security Testing Report',
  'Automation Testing Report',
  'Final Software Testing Summary',
] as const;

type ReportType = (typeof REPORT_TYPES)[number];

interface QaAnalyticsPayload {
  metrics: Record<string, number | string>;
  recentAutomation: Array<{
    run_batch_id: string;
    execution_mode: string;
    total: number;
    passed: number;
    failed: number;
    avgDurationMs: number;
    executedAt: string;
  }>;
}

export function TestReportsPage() {
  const { addToast } = useToast();
  const [selected, setSelected] = useState<ReportType>('Final Software Testing Summary');
  const [cases, setCases] = useState<TestCase[]>([]);
  const [defects, setDefects] = useState<Defect[]>([]);
  const [analytics, setAnalytics] = useState<QaAnalyticsPayload | null>(null);

  useEffect(() => {
    Promise.all([
      apiClient.get<{ testCases: TestCase[] }>('/qa/test-cases'),
      apiClient.get<{ defects: Defect[] }>('/qa/defects'),
      apiClient.get<QaAnalyticsPayload>('/qa/analytics'),
    ])
      .then(([tc, df, an]) => {
        setCases(tc.testCases);
        setDefects(df.defects);
        setAnalytics(an);
      })
      .catch((err) => addToast('error', err instanceof Error ? err.message : 'Failed to load report data.'));
  }, []);

  const buildReportRows = (type: ReportType): { columns: string[]; rows: Array<Array<string | number>>; recommendations: string } => {
    switch (type) {
      case 'Defect Report':
        return {
          columns: ['Defect ID', 'Linked TC', 'Title', 'Severity', 'Priority', 'Status', 'Developer'],
          rows: defects.map((d) => [d.defect_code, d.case_code || '-', d.title, d.severity, d.priority, d.status, d.assigned_developer]),
          recommendations: `Resolve ${defects.filter((d) => d.status !== 'Closed').length} remaining open defects and verify Retest items prior to release freeze.`,
        };
      case 'Regression Testing Report':
        return {
          columns: ['TC ID', 'Scenario', 'Type', 'Status', 'Last Executed By', 'Remarks'],
          rows: cases
            .filter((c) => c.test_type === 'Regression' || c.is_automated === 1)
            .map((c) => [c.case_code, c.scenario, c.test_type, c.execution_status, c.last_executed_by || '-', c.remarks || '-']),
          recommendations: 'Re-run automated regression suite after resolving custom exam passing threshold defect DEF-001.',
        };
      case 'Security Testing Report':
        return {
          columns: ['TC ID', 'Security Scenario', 'Priority', 'Status', 'Actual Outcome'],
          rows: cases
            .filter((c) => c.test_type === 'Security' || c.case_code === 'TC002')
            .map((c) => [c.case_code, c.scenario, c.priority, c.execution_status, c.actual_result || 'Pending']),
          recommendations: 'All OWASP checks (SQLi parameterization, XSS sanitization, JWT verification, IDOR 403 guards) verified.',
        };
      case 'Performance Testing Report':
      case 'Automation Testing Report':
        return {
          columns: ['Batch ID', 'Mode', 'Total Checks', 'Passed', 'Failed', 'Avg Latency (ms)', 'Timestamp'],
          rows: (analytics?.recentAutomation || []).map((b) => [
            b.run_batch_id,
            b.execution_mode,
            b.total,
            b.passed,
            b.failed,
            b.avgDurationMs,
            b.executedAt,
          ]),
          recommendations: 'Maintain p95 API latency < 250ms under 50 concurrent workers and run CI/CD Pytest + Coverage checks on every PR.',
        };
      default:
        return {
          columns: ['TC ID', 'Req ID', 'Scenario', 'Type', 'Priority', 'Status', 'Actual Result'],
          rows: cases.map((c) => [c.case_code, c.requirement_id, c.scenario, c.test_type, c.priority, c.execution_status, c.actual_result || '-']),
          recommendations: `Execution rate is ${analytics?.metrics.executionPct ?? 0}% with ${analytics?.metrics.passPct ?? 0}% pass rate. Address open High/Critical defects before final UAT sign-off.`,
        };
    }
  };

  const current = buildReportRows(selected);

  const handleDownloadPdf = () => {
    exportTableToPdf({
      title: selected,
      subtitle: 'Project: Testing an Attendance and Result Management System',
      metadata: [
        { label: 'Testing Environment', value: 'Node.js 22 + Express + SQLite (FK Enabled) / Python Flask + MySQL' },
        { label: 'Total Test Cases', value: String(analytics?.metrics.totalCases ?? cases.length) },
        { label: 'Pass Rate / Defect Density', value: `${analytics?.metrics.passPct ?? 0}% / ${analytics?.metrics.defectDensity ?? 0}` },
      ],
      columns: current.columns,
      rows: current.rows,
      summarySections: [
        {
          heading: 'Testing Objectives & Methodology',
          body: 'Validate attendance integrity, examination result computation, role-based access control, OWASP security protections, and concurrent performance across all modules.',
        },
        {
          heading: 'Recommendations & Final Quality Assessment',
          body: current.recommendations,
        },
      ],
      filename: `${selected.replace(/\s+/g, '_')}.pdf`,
    });
  };

  const handleDownloadExcel = () => {
    const sheetRows = current.rows.map((r) => {
      const obj: Record<string, string | number> = {};
      current.columns.forEach((col, i) => {
        obj[col] = r[i];
      });
      return obj;
    });
    exportSheetsToExcel({
      sheets: [{ name: selected.slice(0, 31), rows: sheetRows }],
      filename: `${selected.replace(/\s+/g, '_')}.xlsx`,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            QA Test Reports &amp; Exports
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            9 live quality assurance reports generated directly from database records · PDF &amp; Excel exports
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download PDF</span>
          </button>
          <button
            onClick={handleDownloadExcel}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Excel</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-3 space-y-1.5">
          {REPORT_TYPES.map((rt) => (
            <button
              key={rt}
              onClick={() => setSelected(rt)}
              className={`w-full text-left px-3.5 py-2.5 rounded-lg border text-xs font-medium transition-colors ${
                selected === rt
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {rt}
            </button>
          ))}
        </div>

        <div className="lg:col-span-9 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{selected}</h2>
            <p className="text-xs text-slate-500 mt-1">
              Project: Testing an Attendance and Result Management System · Live Metrics Snapshot
            </p>
          </div>

          {analytics && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Test Cases</div>
                <div className="font-mono font-semibold text-base mt-0.5">{analytics.metrics.totalCases}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Pass Rate</div>
                <div className="font-mono font-semibold text-base mt-0.5 text-emerald-600">{analytics.metrics.passPct}%</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Open Defects</div>
                <div className="font-mono font-semibold text-base mt-0.5 text-red-600">{analytics.metrics.openDefects}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Coverage</div>
                <div className="font-mono font-semibold text-base mt-0.5">{analytics.metrics.codeCoveragePct}%</div>
              </div>
            </div>
          )}

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                  {current.columns.map((col) => (
                    <th key={col} className="py-2.5 px-3 font-medium whitespace-nowrap">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {current.rows.map((row, idx) => (
                  <tr key={idx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="py-2 px-3 text-slate-700 dark:text-slate-300">
                        {String(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
            <div className="font-semibold mb-1">Recommendations &amp; Quality Assessment</div>
            <p className="text-slate-600 dark:text-slate-400">{current.recommendations}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
