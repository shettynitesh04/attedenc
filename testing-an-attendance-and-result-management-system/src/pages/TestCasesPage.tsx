import React, { useEffect, useState } from 'react';
import { Plus, Search, Play, Download, Upload, Trash2, Bug, Pencil } from 'lucide-react';
import * as XLSX from 'xlsx';
import { apiClient, getInMemoryToken } from '../services/api.ts';
import { useToast } from '../context/ToastContext.tsx';
import type { TestCase, TestStatus, TestingType } from '../types/index.ts';
import { StatusIndicator } from '../components/StatusIndicator.tsx';
import { Modal } from '../components/Modal.tsx';
import { exportSheetsToExcel, exportTableToPdf } from '../utils/exportUtils.ts';

export function TestCasesPage() {
  const { addToast } = useToast();
  const [cases, setCases] = useState<TestCase[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [editTarget, setEditTarget] = useState<TestCase | null>(null);
  const [execTarget, setExecTarget] = useState<TestCase | null>(null);
  const [defectTarget, setDefectTarget] = useState<TestCase | null>(null);

  const [editForm, setEditForm] = useState({
    case_code: '',
    requirement_id: '',
    scenario: '',
    description: '',
    preconditions: '',
    test_steps: '',
    test_input_data: '',
    expected_result: '',
    actual_result: '',
    priority: 'High' as TestCase['priority'],
    test_type: 'Functional' as TestingType,
    execution_status: 'Not Executed' as TestStatus,
    assigned_to: '',
    remarks: '',
  });

  const [form, setForm] = useState({
    case_code: '',
    requirement_id: 'REQ-FUNC-01',
    scenario: '',
    description: '',
    preconditions: 'User is authenticated and test dataset is seeded.',
    test_steps: '1. Open target module\n2. Enter valid input\n3. Submit and verify DB state',
    test_input_data: 'Standard test payload',
    expected_result: '',
    priority: 'High' as TestCase['priority'],
    test_type: 'Functional' as TestingType,
    assigned_to: 'Rohan Deshmukh',
  });

  const [execForm, setExecForm] = useState({
    status: 'Passed' as Exclude<TestStatus, 'Not Executed'>,
    actual_result: '',
    remarks: '',
    duration_ms: 85,
  });
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);

  const [defectForm, setDefectForm] = useState({
    title: '',
    severity: 'High' as 'Critical' | 'High' | 'Medium' | 'Low',
    priority: 'P1' as 'P1' | 'P2' | 'P3' | 'P4',
    module_name: 'Results',
    steps_to_reproduce: '',
    expected_behavior: '',
    actual_behavior: '',
  });

  const load = async () => {
    try {
      const qs = new URLSearchParams({
        ...(search ? { search } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(typeFilter ? { type: typeFilter } : {}),
      });
      const res = await apiClient.get<{ testCases: TestCase[] }>(`/qa/test-cases?${qs.toString()}`);
      setCases(res.testCases);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to load test cases.');
    }
  };

  useEffect(() => {
    load();
  }, [search, statusFilter, typeFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiClient.post<{ case_code: string }>('/qa/test-cases', {
        ...form,
        case_code: form.case_code.trim() || undefined,
      });
      addToast('success', `Test Case ${res.case_code} created.`);
      setShowCreate(false);
      setForm({ ...form, case_code: '', scenario: '', description: '', expected_result: '' });
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to create test case.');
    }
  };

  const openEditTestCase = (tc: TestCase) => {
    setEditTarget(tc);
    setEditForm({
      case_code: tc.case_code,
      requirement_id: tc.requirement_id,
      scenario: tc.scenario,
      description: tc.description,
      preconditions: tc.preconditions,
      test_steps: tc.test_steps,
      test_input_data: tc.test_input_data,
      expected_result: tc.expected_result,
      actual_result: tc.actual_result || '',
      priority: tc.priority,
      test_type: tc.test_type,
      execution_status: tc.execution_status,
      assigned_to: tc.assigned_to,
      remarks: tc.remarks || '',
    });
  };

  const handleUpdateTestCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    try {
      await apiClient.put(`/qa/test-cases/${editTarget.id}`, editForm);
      addToast('success', `Test Case ${editForm.case_code} updated.`);
      setEditTarget(null);
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to update test case.');
    }
  };

  const handleExecute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!execTarget) return;
    try {
      await apiClient.post(`/qa/test-cases/${execTarget.id}/execute`, execForm);
      if (evidenceFile) {
        const fd = new FormData();
        fd.append('file', evidenceFile);
        fd.append('test_case_id', String(execTarget.id));
        const token = getInMemoryToken();
        await fetch('/api/v1/qa/evidence', {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: fd,
        });
      }
      addToast('success', `${execTarget.case_code} recorded as ${execForm.status}.`);
      setExecTarget(null);
      setEvidenceFile(null);
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Execution failed.');
    }
  };

  const handleLogDefect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!defectTarget) return;
    try {
      const res = await apiClient.post<{ defect_code: string }>('/qa/defects', {
        test_case_id: defectTarget.id,
        title: defectForm.title,
        description: `Defect raised from ${defectTarget.case_code}: ${defectTarget.scenario}`,
        steps_to_reproduce: defectForm.steps_to_reproduce,
        expected_behavior: defectForm.expected_behavior,
        actual_behavior: defectForm.actual_behavior,
        severity: defectForm.severity,
        priority: defectForm.priority,
        module_name: defectForm.module_name,
      });
      addToast('success', `Defect ${res.defect_code} logged and linked to ${defectTarget.case_code}.`);
      setDefectTarget(null);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Could not log defect.');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const rows = XLSX.utils.sheet_to_json<Record<string, string>>(wb.Sheets[wb.SheetNames[0]]);
      const mapped = rows.map((r) => ({
        case_code: r.case_code || r['Test Case ID'],
        requirement_id: r.requirement_id || 'REQ-IMP-01',
        scenario: r.scenario || r['Test Scenario'] || 'Imported Scenario',
        description: r.description || r['Test Scenario'] || 'Imported test case',
        preconditions: r.preconditions || 'Standard system state',
        test_steps: r.test_steps || '1. Execute step',
        test_input_data: r.test_input_data || 'Default',
        expected_result: r.expected_result || 'Expected outcome verified',
        priority: (r.priority as TestCase['priority']) || 'Medium',
        test_type: (r.test_type as TestingType) || 'Functional',
      }));
      const res = await apiClient.post<{ importedCount: number }>('/qa/test-cases/import', { testCases: mapped });
      addToast('success', `Imported ${res.importedCount} test cases.`);
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Import failed.');
    }
  };

  const exportCasesExcel = () => {
    exportSheetsToExcel({
      sheets: [
        {
          name: 'Test Cases',
          rows: cases.map((c) => ({
            Test_Case_ID: c.case_code,
            Requirement_ID: c.requirement_id,
            Test_Scenario: c.scenario,
            Type: c.test_type,
            Priority: c.priority,
            Status: c.execution_status,
            Preconditions: c.preconditions,
            Steps: c.test_steps,
            Input_Data: c.test_input_data,
            Expected_Result: c.expected_result,
            Actual_Result: c.actual_result,
            Tester: c.last_executed_by || c.assigned_to,
            Remarks: c.remarks,
          })),
          colWidths: [14, 14, 34, 14, 10, 16, 28, 38, 24, 34, 34, 18, 24],
        },
      ],
      filename: 'Test_Cases_Repository.xlsx',
    });
  };

  const exportCasesPdf = () => {
    exportTableToPdf({
      title: 'Software Test Case Specification & Execution Register',
      subtitle: `Total Test Cases: ${cases.length}`,
      columns: ['ID', 'Req', 'Scenario', 'Type', 'Priority', 'Status', 'Actual Result'],
      rows: cases.map((c) => [
        c.case_code,
        c.requirement_id,
        c.scenario,
        c.test_type,
        c.priority,
        c.execution_status,
        c.actual_result || '-',
      ]),
      filename: 'Test_Case_Report.pdf',
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Test Case Management
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {cases.length} test cases (including TC001–TC020) · Manual execution, evidence attachment &amp; defect linkage
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
            <Upload className="w-3.5 h-3.5" />
            <span>Import</span>
            <input type="file" accept=".csv,.xlsx,.xls" onChange={handleImportFile} className="hidden" />
          </label>
          <button onClick={exportCasesExcel} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium">
            <Download className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
          <button onClick={exportCasesPdf} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium">
            <Download className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button onClick={() => setShowCreate(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">
            <Plus className="w-3.5 h-3.5" />
            <span>New Test Case</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search TC ID, scenario, or requirement..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs">
          <option value="">All Statuses</option>
          <option value="Not Executed">Not Executed</option>
          <option value="Passed">Passed</option>
          <option value="Failed">Failed</option>
          <option value="Blocked">Blocked</option>
          <option value="Retest Required">Retest Required</option>
        </select>
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs">
          <option value="">All Testing Types</option>
          {['Unit', 'Integration', 'Functional', 'System', 'Regression', 'Performance', 'Security', 'Usability', 'Acceptance'].map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
              <th className="py-3 px-4 font-medium">ID</th>
              <th className="py-3 px-4 font-medium">Scenario &amp; Steps</th>
              <th className="py-3 px-4 font-medium">Type · Priority</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium">Tester</th>
              <th className="py-3 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {cases.map((tc) => (
              <tr key={tc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 align-top">
                <td className="py-3 px-4 font-mono font-semibold whitespace-nowrap">
                  <div>{tc.case_code}</div>
                  <div className="text-[11px] text-slate-400 font-normal">{tc.requirement_id}</div>
                </td>
                <td className="py-3 px-4 max-w-md">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{tc.scenario}</div>
                  <div className="text-slate-500 mt-0.5 line-clamp-2">{tc.expected_result}</div>
                  {tc.actual_result && (
                    <div className="text-slate-600 dark:text-slate-300 mt-1 text-[11px]">
                      Actual: {tc.actual_result}
                    </div>
                  )}
                </td>
                <td className="py-3 px-4 whitespace-nowrap text-slate-600 dark:text-slate-300">
                  {tc.test_type} · {tc.priority}
                </td>
                <td className="py-3 px-4 whitespace-nowrap">
                  <StatusIndicator status={tc.execution_status} />
                </td>
                <td className="py-3 px-4 whitespace-nowrap text-slate-500">
                  {tc.last_executed_by || tc.assigned_to}
                </td>
                <td className="py-3 px-4 text-right whitespace-nowrap">
                  <button
                    onClick={() => {
                      setExecTarget(tc);
                      setExecForm({
                        status: tc.execution_status === 'Failed' ? 'Failed' : 'Passed',
                        actual_result: tc.actual_result || tc.expected_result,
                        remarks: tc.remarks || '',
                        duration_ms: 85,
                      });
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white font-medium mr-1.5"
                  >
                    <Play className="w-3 h-3" />
                    <span>Execute</span>
                  </button>
                  <button
                    onClick={() => openEditTestCase(tc)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 mr-1"
                    title="Edit Test Case"
                    aria-label={`Edit ${tc.case_code}`}
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() => {
                      setDefectTarget(tc);
                      setDefectForm({
                        title: `Failure in ${tc.case_code}: ${tc.scenario}`,
                        severity: tc.priority === 'Critical' ? 'Critical' : 'High',
                        priority: 'P1',
                        module_name: tc.test_type,
                        steps_to_reproduce: tc.test_steps,
                        expected_behavior: tc.expected_result,
                        actual_behavior: tc.actual_result || 'Observed unexpected failure.',
                      });
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 mr-1"
                    title="Log Defect"
                  >
                    <Bug className="w-3 h-3 text-red-600" />
                  </button>
                  <button
                    onClick={async () => {
                      await apiClient.delete(`/qa/test-cases/${tc.id}`);
                      addToast('success', `${tc.case_code} deleted.`);
                      load();
                    }}
                    className="inline-flex items-center p-1 rounded text-slate-400 hover:text-red-600"
                    aria-label={`Delete ${tc.case_code}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Create Test Case Modal */}
      <Modal open={showCreate} title="Create Test Case" onClose={() => setShowCreate(false)}>
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Test Case ID (Optional)</label>
              <input value={form.case_code} onChange={(e) => setForm({ ...form, case_code: e.target.value })} placeholder="Auto TC021..." className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">Requirement ID</label>
              <input required value={form.requirement_id} onChange={(e) => setForm({ ...form, requirement_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">Test Type</label>
              <select value={form.test_type} onChange={(e) => setForm({ ...form, test_type: e.target.value as TestingType })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {['Unit', 'Integration', 'Functional', 'System', 'Regression', 'Performance', 'Security', 'Usability', 'Acceptance'].map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Test Scenario</label>
            <input required value={form.scenario} onChange={(e) => setForm({ ...form, scenario: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div>
            <label className="block font-medium mb-1">Description</label>
            <input required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div>
            <label className="block font-medium mb-1">Test Steps</label>
            <textarea rows={3} required value={form.test_steps} onChange={(e) => setForm({ ...form, test_steps: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div>
            <label className="block font-medium mb-1">Expected Result</label>
            <input required value={form.expected_result} onChange={(e) => setForm({ ...form, expected_result: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">Create Test Case</button>
          </div>
        </form>
      </Modal>

      {/* Execute Test Case Modal */}
      <Modal
        open={Boolean(execTarget)}
        title={execTarget ? `Execute ${execTarget.case_code}: ${execTarget.scenario}` : 'Execute Test Case'}
        subtitle={execTarget ? `Preconditions: ${execTarget.preconditions}` : ''}
        onClose={() => setExecTarget(null)}
      >
        {execTarget && (
          <form onSubmit={handleExecute} className="space-y-4 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div><span className="font-semibold">Steps:</span> <pre className="whitespace-pre-wrap font-sans mt-0.5">{execTarget.test_steps}</pre></div>
              <div><span className="font-semibold">Input:</span> <span className="font-mono">{execTarget.test_input_data}</span></div>
              <div><span className="font-semibold">Expected:</span> {execTarget.expected_result}</div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Execution Outcome</label>
                <select value={execForm.status} onChange={(e) => setExecForm({ ...execForm, status: e.target.value as Exclude<TestStatus, 'Not Executed'> })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  <option value="Passed">Passed</option>
                  <option value="Failed">Failed</option>
                  <option value="Blocked">Blocked</option>
                  <option value="Retest Required">Retest Required</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Duration (ms)</label>
                <input type="number" min={1} value={execForm.duration_ms} onChange={(e) => setExecForm({ ...execForm, duration_ms: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Actual Result</label>
              <textarea required rows={2} value={execForm.actual_result} onChange={(e) => setExecForm({ ...execForm, actual_result: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Attach Execution Evidence (Screenshot / Log / JSON)</label>
              <input type="file" onChange={(e) => setEvidenceFile(e.target.files?.[0] || null)} className="block w-full text-xs" />
            </div>
            <div>
              <label className="block font-medium mb-1">Remarks</label>
              <input value={execForm.remarks} onChange={(e) => setExecForm({ ...execForm, remarks: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setExecTarget(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">Record Execution</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Log Defect Modal */}
      <Modal
        open={Boolean(defectTarget)}
        title={defectTarget ? `Log Defect for ${defectTarget.case_code}` : 'Log Defect'}
        onClose={() => setDefectTarget(null)}
      >
        <form onSubmit={handleLogDefect} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium mb-1">Defect Title</label>
            <input required value={defectForm.title} onChange={(e) => setDefectForm({ ...defectForm, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Severity</label>
              <select value={defectForm.severity} onChange={(e) => setDefectForm({ ...defectForm, severity: e.target.value as 'Critical' | 'High' | 'Medium' | 'Low' })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Priority</label>
              <select value={defectForm.priority} onChange={(e) => setDefectForm({ ...defectForm, priority: e.target.value as 'P1' | 'P2' | 'P3' | 'P4' })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="P1">P1</option>
                <option value="P2">P2</option>
                <option value="P3">P3</option>
                <option value="P4">P4</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Module</label>
              <input value={defectForm.module_name} onChange={(e) => setDefectForm({ ...defectForm, module_name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Steps to Reproduce</label>
            <textarea rows={2} required value={defectForm.steps_to_reproduce} onChange={(e) => setDefectForm({ ...defectForm, steps_to_reproduce: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Expected Behavior</label>
              <input required value={defectForm.expected_behavior} onChange={(e) => setDefectForm({ ...defectForm, expected_behavior: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Actual Behavior</label>
              <input required value={defectForm.actual_behavior} onChange={(e) => setDefectForm({ ...defectForm, actual_behavior: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDefectTarget(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium">Submit Defect</button>
          </div>
        </form>
      </Modal>

      {/* Edit Test Case Modal */}
      <Modal
        open={Boolean(editTarget)}
        title={editTarget ? `Edit Test Case — ${editTarget.case_code}` : 'Edit Test Case'}
        onClose={() => setEditTarget(null)}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleUpdateTestCase} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium mb-1">Test Case ID</label>
              <input required value={editForm.case_code} onChange={(e) => setEditForm({ ...editForm, case_code: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">Requirement ID</label>
              <input required value={editForm.requirement_id} onChange={(e) => setEditForm({ ...editForm, requirement_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">Test Type</label>
              <select value={editForm.test_type} onChange={(e) => setEditForm({ ...editForm, test_type: e.target.value as TestingType })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {['Unit', 'Integration', 'Functional', 'System', 'Regression', 'Performance', 'Security', 'Usability', 'Acceptance'].map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Priority</label>
              <select value={editForm.priority} onChange={(e) => setEditForm({ ...editForm, priority: e.target.value as TestCase['priority'] })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Execution Status</label>
              <select value={editForm.execution_status} onChange={(e) => setEditForm({ ...editForm, execution_status: e.target.value as TestStatus })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="Not Executed">Not Executed</option>
                <option value="Passed">Passed</option>
                <option value="Failed">Failed</option>
                <option value="Blocked">Blocked</option>
                <option value="Retest Required">Retest Required</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Assigned Tester</label>
              <input value={editForm.assigned_to} onChange={(e) => setEditForm({ ...editForm, assigned_to: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Test Scenario</label>
            <input required value={editForm.scenario} onChange={(e) => setEditForm({ ...editForm, scenario: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div>
            <label className="block font-medium mb-1">Description</label>
            <input required value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Preconditions</label>
              <input value={editForm.preconditions} onChange={(e) => setEditForm({ ...editForm, preconditions: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Input Data</label>
              <input value={editForm.test_input_data} onChange={(e) => setEditForm({ ...editForm, test_input_data: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Test Steps</label>
            <textarea rows={3} required value={editForm.test_steps} onChange={(e) => setEditForm({ ...editForm, test_steps: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Expected Result</label>
              <input required value={editForm.expected_result} onChange={(e) => setEditForm({ ...editForm, expected_result: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Actual Result</label>
              <input value={editForm.actual_result} onChange={(e) => setEditForm({ ...editForm, actual_result: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Remarks</label>
            <input value={editForm.remarks} onChange={(e) => setEditForm({ ...editForm, remarks: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditTarget(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">Save Test Case</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
