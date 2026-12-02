import React, { useEffect, useState } from 'react';
import { Plus, MessageSquare } from 'lucide-react';
import { apiClient, getInMemoryToken } from '../services/api.ts';
import { useToast } from '../context/ToastContext.tsx';
import type { Defect, TestCase } from '../types/index.ts';
import { StatusIndicator } from '../components/StatusIndicator.tsx';
import { Modal } from '../components/Modal.tsx';

interface DefectDetails {
  defect: Defect;
  comments: Array<{ id: number; author_name: string; author_role: string; comment: string; created_at: string }>;
  evidence: Array<{ id: number; file_name: string; file_path: string; uploaded_by: string; created_at: string }>;
}

export function DefectTrackingPage() {
  const { addToast } = useToast();
  const [defects, setDefects] = useState<Defect[]>([]);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [details, setDetails] = useState<DefectDetails | null>(null);
  const [newComment, setNewComment] = useState('');
  const [editLifecycle, setEditLifecycle] = useState({
    status: 'Open' as Defect['status'],
    resolution_details: '',
    retesting_status: 'Pending',
  });
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);

  const [createForm, setCreateForm] = useState({
    test_case_id: '',
    title: '',
    description: '',
    steps_to_reproduce: '',
    expected_behavior: '',
    actual_behavior: '',
    severity: 'High' as Defect['severity'],
    priority: 'P2' as Defect['priority'],
    module_name: 'Attendance',
    assigned_developer: 'Backend Engineering',
  });

  const load = async () => {
    try {
      const qs = new URLSearchParams({
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(severityFilter ? { severity: severityFilter } : {}),
      });
      const [dRes, tcRes] = await Promise.all([
        apiClient.get<{ defects: Defect[] }>(`/qa/defects?${qs.toString()}`),
        apiClient.get<{ testCases: TestCase[] }>('/qa/test-cases'),
      ]);
      setDefects(dRes.defects);
      setTestCases(tcRes.testCases);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to load defects.');
    }
  };

  useEffect(() => {
    load();
  }, [statusFilter, severityFilter]);

  const openDetail = async (id: number) => {
    try {
      const res = await apiClient.get<DefectDetails>(`/qa/defects/${id}/details`);
      setDetails(res);
      setEditLifecycle({
        status: res.defect.status,
        resolution_details: res.defect.resolution_details || '',
        retesting_status: res.defect.retesting_status || 'Pending',
      });
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to open defect.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiClient.post<{ defect_code: string }>('/qa/defects', {
        ...createForm,
        test_case_id: createForm.test_case_id ? Number(createForm.test_case_id) : null,
      });
      addToast('success', `Defect ${res.defect_code} created.`);
      setShowCreate(false);
      setCreateForm({
        ...createForm,
        title: '',
        description: '',
        steps_to_reproduce: '',
        expected_behavior: '',
        actual_behavior: '',
      });
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to create defect.');
    }
  };

  const handleUpdateLifecycle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!details) return;
    try {
      await apiClient.put(`/qa/defects/${details.defect.id}`, editLifecycle);
      if (evidenceFile) {
        const fd = new FormData();
        fd.append('file', evidenceFile);
        fd.append('defect_id', String(details.defect.id));
        const token = getInMemoryToken();
        await fetch('/api/v1/qa/evidence', {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: fd,
        });
        setEvidenceFile(null);
      }
      addToast('success', `${details.defect.defect_code} updated to ${editLifecycle.status}.`);
      openDetail(details.defect.id);
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to update defect.');
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!details || !newComment.trim()) return;
    try {
      await apiClient.post(`/qa/defects/${details.defect.id}/comments`, { comment: newComment });
      setNewComment('');
      openDetail(details.defect.id);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Could not post comment.');
    }
  };

  const openCount = defects.filter((d) => d.status !== 'Closed').length;
  const criticalHigh = defects.filter((d) => ['Critical', 'High'].includes(d.severity) && d.status !== 'Closed').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Bug &amp; Defect Tracking
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {defects.length} logged defects · {openCount} open · {criticalHigh} Critical/High unresolved
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium w-fit"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Report Defect</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs">
          <option value="">All Statuses</option>
          {['New', 'Open', 'In Progress', 'Fixed', 'Retest', 'Reopened', 'Closed'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs">
          <option value="">All Severities</option>
          {['Critical', 'High', 'Medium', 'Low'].map((sev) => (
            <option key={sev} value={sev}>{sev}</option>
          ))}
        </select>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
              <th className="py-3 px-4 font-medium">Defect ID</th>
              <th className="py-3 px-4 font-medium">Title &amp; Module</th>
              <th className="py-3 px-4 font-medium">Severity · Priority</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium">Assigned</th>
              <th className="py-3 px-4 font-medium text-right">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {defects.map((d) => (
              <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <td className="py-3 px-4 font-mono font-semibold whitespace-nowrap">
                  <div>{d.defect_code}</div>
                  {d.case_code && <div className="text-[11px] text-blue-600 dark:text-blue-400 font-normal">{d.case_code}</div>}
                </td>
                <td className="py-3 px-4 max-w-md">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{d.title}</div>
                  <div className="text-slate-500 mt-0.5">{d.module_name} · {d.comment_count} comments</div>
                </td>
                <td className="py-3 px-4 whitespace-nowrap">
                  <StatusIndicator status={d.severity} /> <span className="font-mono text-slate-400 ml-1">{d.priority}</span>
                </td>
                <td className="py-3 px-4 whitespace-nowrap"><StatusIndicator status={d.status} /></td>
                <td className="py-3 px-4 text-slate-500 whitespace-nowrap">{d.assigned_developer}</td>
                <td className="py-3 px-4 text-right">
                  <button
                    onClick={() => openDetail(d.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <MessageSquare className="w-3 h-3" />
                    <span>Lifecycle</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Create Defect Modal */}
      <Modal open={showCreate} title="Report New Defect" onClose={() => setShowCreate(false)}>
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Linked Test Case (Optional)</label>
              <select value={createForm.test_case_id} onChange={(e) => setCreateForm({ ...createForm, test_case_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="">None</option>
                {testCases.map((tc) => <option key={tc.id} value={tc.id}>{tc.case_code} — {tc.scenario}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Module</label>
              <input value={createForm.module_name} onChange={(e) => setCreateForm({ ...createForm, module_name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Defect Title</label>
            <input required value={createForm.title} onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div>
            <label className="block font-medium mb-1">Description</label>
            <textarea rows={2} required value={createForm.description} onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div>
            <label className="block font-medium mb-1">Steps to Reproduce</label>
            <textarea rows={2} required value={createForm.steps_to_reproduce} onChange={(e) => setCreateForm({ ...createForm, steps_to_reproduce: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Expected Behavior</label>
              <input required value={createForm.expected_behavior} onChange={(e) => setCreateForm({ ...createForm, expected_behavior: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Actual Behavior</label>
              <input required value={createForm.actual_behavior} onChange={(e) => setCreateForm({ ...createForm, actual_behavior: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Severity</label>
              <select value={createForm.severity} onChange={(e) => setCreateForm({ ...createForm, severity: e.target.value as Defect['severity'] })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Priority</label>
              <select value={createForm.priority} onChange={(e) => setCreateForm({ ...createForm, priority: e.target.value as Defect['priority'] })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="P1">P1</option>
                <option value="P2">P2</option>
                <option value="P3">P3</option>
                <option value="P4">P4</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Assigned Developer</label>
              <input value={createForm.assigned_developer} onChange={(e) => setCreateForm({ ...createForm, assigned_developer: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium">Create Defect</button>
          </div>
        </form>
      </Modal>

      {/* Defect Lifecycle & Comments Modal */}
      <Modal
        open={Boolean(details)}
        title={details ? `${details.defect.defect_code}: ${details.defect.title}` : 'Defect'}
        subtitle={details ? `Module: ${details.defect.module_name} · Severity: ${details.defect.severity}` : ''}
        onClose={() => setDetails(null)}
        maxWidthClass="max-w-3xl"
      >
        {details && (
          <div className="space-y-5 text-xs">
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
              <div><span className="font-semibold">Description:</span> {details.defect.description}</div>
              <div><span className="font-semibold">Steps:</span> <pre className="whitespace-pre-wrap font-sans mt-0.5">{details.defect.steps_to_reproduce}</pre></div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div><span className="font-semibold">Expected:</span> {details.defect.expected_behavior}</div>
                <div><span className="font-semibold">Actual:</span> {details.defect.actual_behavior}</div>
              </div>
            </div>

            <form onSubmit={handleUpdateLifecycle} className="space-y-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <h3 className="text-sm font-semibold">Update Lifecycle &amp; Resolution</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Status</label>
                  <select value={editLifecycle.status} onChange={(e) => setEditLifecycle({ ...editLifecycle, status: e.target.value as Defect['status'] })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                    {['New', 'Open', 'In Progress', 'Fixed', 'Retest', 'Reopened', 'Closed'].map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Retesting Status</label>
                  <input value={editLifecycle.retesting_status} onChange={(e) => setEditLifecycle({ ...editLifecycle, retesting_status: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Resolution Details</label>
                <input value={editLifecycle.resolution_details} onChange={(e) => setEditLifecycle({ ...editLifecycle, resolution_details: e.target.value })} placeholder="Root cause & fix summary..." className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-medium mb-1">Attach Screenshot / Evidence</label>
                <input type="file" onChange={(e) => setEvidenceFile(e.target.files?.[0] || null)} className="block w-full text-xs" />
              </div>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">
                Save Lifecycle Update
              </button>
            </form>

            {details.evidence.length > 0 && (
              <div>
                <h3 className="font-semibold mb-1.5">Attached Evidence</h3>
                <ul className="space-y-1">
                  {details.evidence.map((ev) => (
                    <li key={ev.id} className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {ev.file_name} (uploaded by {ev.uploaded_by})
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="space-y-3">
              <h3 className="text-sm font-semibold">Discussion &amp; Retest Notes</h3>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {details.comments.map((c) => (
                  <div key={c.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div className="font-semibold">{c.author_name} <span className="font-normal text-slate-500">· {c.author_role}</span></div>
                    <div className="text-slate-700 dark:text-slate-300 mt-0.5">{c.comment}</div>
                  </div>
                ))}
              </div>
              <form onSubmit={handleAddComment} className="flex gap-2">
                <input value={newComment} onChange={(e) => setNewComment(e.target.value)} placeholder="Add comment or retest note..." className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-700 text-white font-medium">Post</button>
              </form>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
