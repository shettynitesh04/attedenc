import React, { useEffect, useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { apiClient } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { Examination, Subject } from '../types/index.ts';
import { StatusIndicator } from '../components/StatusIndicator.tsx';
import { Modal } from '../components/Modal.tsx';

export function ExaminationsPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const canCreate = user?.roleSlug === 'super_admin' || user?.roleSlug === 'dept_admin';

  const [exams, setExams] = useState<Examination[]>([]);
  const [examSubjects, setExamSubjects] = useState<Array<{ examination_id: number; subject_id: number }>>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [semesters, setSemesters] = useState<Array<{ id: number; name: string }>>([]);
  const [years, setYears] = useState<Array<{ id: number; year_label: string }>>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [editTarget, setEditTarget] = useState<Examination | null>(null);

  const [form, setForm] = useState({
    title: '',
    exam_type: 'Mid-Term',
    academic_year_id: 1,
    semester_id: 1,
    start_date: '2026-12-10',
    end_date: '2026-12-18',
    subject_ids: [] as number[],
  });

  const [editForm, setEditForm] = useState({
    title: '',
    exam_type: 'Mid-Term',
    academic_year_id: 1,
    semester_id: 1,
    start_date: '2026-12-10',
    end_date: '2026-12-18',
    status: 'Scheduled' as 'Scheduled' | 'Ongoing' | 'Completed' | 'Published',
    subject_ids: [] as number[],
  });

  const load = async () => {
    try {
      const [exRes, metaRes] = await Promise.all([
        apiClient.get<{ examinations: Examination[]; examinationSubjects: Array<{ examination_id: number; subject_id: number }> }>('/examinations'),
        apiClient.get<{
          subjects: Subject[];
          semesters: Array<{ id: number; name: string }>;
          academicYears: Array<{ id: number; year_label: string }>;
        }>('/academics/meta'),
      ]);
      setExams(exRes.examinations);
      setExamSubjects(exRes.examinationSubjects);
      setSubjects(metaRes.subjects);
      setSemesters(metaRes.semesters);
      setYears(metaRes.academicYears);
      if (metaRes.academicYears[0]) {
        setForm((p) => ({ ...p, academic_year_id: metaRes.academicYears[0].id }));
      }
      if (metaRes.semesters[0]) {
        setForm((p) => ({ ...p, semester_id: metaRes.semesters[0].id }));
      }
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to load examinations.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/examinations', form);
      addToast('success', 'Examination scheduled.');
      setShowCreate(false);
      setForm({ ...form, title: '', subject_ids: [] });
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to schedule exam.');
    }
  };

  const openEdit = (ex: Examination) => {
    setEditTarget(ex);
    const mappedSubIds = examSubjects.filter((es) => es.examination_id === ex.id).map((es) => es.subject_id);
    setEditForm({
      title: ex.title,
      exam_type: ex.exam_type,
      academic_year_id: ex.academic_year_id,
      semester_id: ex.semester_id,
      start_date: ex.start_date,
      end_date: ex.end_date,
      status: (ex.status as 'Scheduled' | 'Ongoing' | 'Completed' | 'Published') || 'Scheduled',
      subject_ids: mappedSubIds,
    });
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    try {
      await apiClient.put(`/examinations/${editTarget.id}`, editForm);
      addToast('success', `Updated examination "${editForm.title}".`);
      setEditTarget(null);
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to update examination.');
    }
  };

  const toggleSubject = (id: number) => {
    setForm((p) => ({
      ...p,
      subject_ids: p.subject_ids.includes(id) ? p.subject_ids.filter((x) => x !== id) : [...p.subject_ids, id],
    }));
  };

  const toggleEditSubject = (id: number) => {
    setEditForm((p) => ({
      ...p,
      subject_ids: p.subject_ids.includes(id) ? p.subject_ids.filter((x) => x !== id) : [...p.subject_ids, id],
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Examinations</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Schedule &amp; edit university assessments, map subjects, and track publication status
          </p>
        </div>
        {canCreate && (
          <button
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Schedule Exam</span>
          </button>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
              <th className="py-3 px-4 font-medium">Title</th>
              <th className="py-3 px-4 font-medium">Type</th>
              <th className="py-3 px-4 font-medium">Academic Year · Semester</th>
              <th className="py-3 px-4 font-medium">Window</th>
              <th className="py-3 px-4 font-medium">Status</th>
              {canCreate && <th className="py-3 px-4 font-medium text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {exams.map((ex) => (
              <tr key={ex.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <td className="py-3 px-4 font-semibold">{ex.title}</td>
                <td className="py-3 px-4">{ex.exam_type}</td>
                <td className="py-3 px-4 text-slate-500">{ex.year_label} · {ex.semester_name}</td>
                <td className="py-3 px-4 font-mono">{ex.start_date} to {ex.end_date}</td>
                <td className="py-3 px-4"><StatusIndicator status={ex.status} /></td>
                {canCreate && (
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      onClick={() => openEdit(ex)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={showCreate} title="Schedule Examination" onClose={() => setShowCreate(false)}>
        <form onSubmit={handleCreate} className="space-y-4 text-sm">
          <div>
            <label className="block text-xs font-medium mb-1">Examination Title</label>
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Supplementary Exam Jan 2027" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Type</label>
              <select value={form.exam_type} onChange={(e) => setForm({ ...form, exam_type: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="Internal">Internal</option>
                <option value="Mid-Term">Mid-Term</option>
                <option value="Final">Final</option>
                <option value="Practical">Practical</option>
                <option value="Supplementary">Supplementary</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Academic Year</label>
              <select value={form.academic_year_id} onChange={(e) => setForm({ ...form, academic_year_id: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {years.map((y) => <option key={y.id} value={y.id}>{y.year_label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Semester</label>
              <select value={form.semester_id} onChange={(e) => setForm({ ...form, semester_id: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {semesters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Start Date</label>
              <input type="date" required value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">End Date</label>
              <input type="date" required value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Included Subjects</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs max-h-48 overflow-y-auto">
              {subjects.map((sub) => (
                <label key={sub.id} className="flex items-center gap-2 p-2 rounded border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <input type="checkbox" checked={form.subject_ids.includes(sub.id)} onChange={() => toggleSubject(sub.id)} />
                  <span>{sub.code} — {sub.name}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">Schedule Exam</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(editTarget)} title={editTarget ? `Edit Examination — ${editTarget.title}` : 'Edit Examination'} onClose={() => setEditTarget(null)}>
        <form onSubmit={handleUpdate} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium mb-1">Examination Title</label>
            <input required value={editForm.title} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium mb-1">Type</label>
              <select value={editForm.exam_type} onChange={(e) => setEditForm({ ...editForm, exam_type: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="Internal">Internal</option>
                <option value="Mid-Term">Mid-Term</option>
                <option value="Final">Final</option>
                <option value="Practical">Practical</option>
                <option value="Supplementary">Supplementary</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Status</label>
              <select value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value as 'Scheduled' | 'Ongoing' | 'Completed' | 'Published' })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="Scheduled">Scheduled</option>
                <option value="Ongoing">Ongoing</option>
                <option value="Completed">Completed</option>
                <option value="Published">Published</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Start Date</label>
              <input type="date" required value={editForm.start_date} onChange={(e) => setEditForm({ ...editForm, start_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">End Date</label>
              <input type="date" required value={editForm.end_date} onChange={(e) => setEditForm({ ...editForm, end_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1.5">Included Subjects</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto">
              {subjects.map((sub) => (
                <label key={sub.id} className="flex items-center gap-2 p-2 rounded border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <input type="checkbox" checked={editForm.subject_ids.includes(sub.id)} onChange={() => toggleEditSubject(sub.id)} />
                  <span>{sub.code} — {sub.name}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditTarget(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">Save Examination</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
