import React, { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { apiClient } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { Faculty, Subject } from '../types/index.ts';
import { Modal } from '../components/Modal.tsx';

interface AssignmentRow {
  id: number;
  faculty_id: number;
  subject_id: number;
  section_id: number;
  academic_year_id: number;
  faculty_name: string;
  employee_code: string;
  subject_code: string;
  subject_name: string;
  section_name: string;
  year_label: string;
}

interface MetaData {
  subjects: Subject[];
  assignments: AssignmentRow[];
  departments: Array<{ id: number; name: string }>;
  courses: Array<{ id: number; name: string }>;
  semesters: Array<{ id: number; name: string }>;
  sections: Array<{ id: number; name: string }>;
  academicYears: Array<{ id: number; year_label: string }>;
}

export function SubjectsPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const canEdit = user?.roleSlug === 'super_admin' || user?.roleSlug === 'dept_admin';

  const [meta, setMeta] = useState<MetaData | null>(null);
  const [faculty, setFaculty] = useState<Faculty[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [editSubjectTarget, setEditSubjectTarget] = useState<Subject | null>(null);
  const [editAssignTarget, setEditAssignTarget] = useState<AssignmentRow | null>(null);

  const [subForm, setSubForm] = useState({
    department_id: 1,
    course_id: 1,
    semester_id: 1,
    code: '',
    short_code: '',
    name: '',
    credits: 4,
    max_internal: 30,
    max_external: 50,
    max_assignment: 10,
    max_practical: 10,
    room_allocation: 'A409',
  });

  const [editSubForm, setEditSubForm] = useState({
    department_id: 1,
    course_id: 1,
    semester_id: 1,
    code: '',
    short_code: '',
    name: '',
    credits: 4,
    max_internal: 30,
    max_external: 50,
    max_assignment: 10,
    max_practical: 10,
    room_allocation: '',
  });

  const [assignForm, setAssignForm] = useState({
    faculty_id: 1,
    subject_id: 1,
    section_id: 1,
    academic_year_id: 1,
  });

  const [editAssignForm, setEditAssignForm] = useState({
    faculty_id: 1,
    subject_id: 1,
    section_id: 1,
    academic_year_id: 1,
  });

  const load = async () => {
    try {
      const [m, f] = await Promise.all([
        apiClient.get<MetaData>('/academics/meta'),
        apiClient.get<{ faculty: Faculty[] }>('/faculty'),
      ]);
      setMeta(m);
      setFaculty(f.faculty);
      if (m.academicYears[0]) setAssignForm((p) => ({ ...p, academic_year_id: m.academicYears[0].id }));
      if (f.faculty[0]) setAssignForm((p) => ({ ...p, faculty_id: f.faculty[0].id }));
      if (m.subjects[0]) setAssignForm((p) => ({ ...p, subject_id: m.subjects[0].id }));
      if (m.sections[0]) setAssignForm((p) => ({ ...p, section_id: m.sections[0].id }));
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to load subjects.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const createSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/subjects', subForm);
      addToast('success', `Subject ${subForm.code.toUpperCase()} created.`);
      setShowCreate(false);
      setSubForm({ ...subForm, code: '', short_code: '', name: '' });
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to create subject.');
    }
  };

  const openEditSubject = (s: Subject) => {
    setEditSubjectTarget(s);
    setEditSubForm({
      department_id: s.department_id,
      course_id: s.course_id,
      semester_id: s.semester_id,
      code: s.code,
      short_code: s.short_code || '',
      name: s.name,
      credits: s.credits,
      max_internal: s.max_internal,
      max_external: s.max_external,
      max_assignment: s.max_assignment,
      max_practical: s.max_practical,
      room_allocation: s.room_allocation || '',
    });
  };

  const updateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editSubjectTarget) return;
    try {
      await apiClient.put(`/subjects/${editSubjectTarget.id}`, editSubForm);
      addToast('success', `Subject ${editSubForm.code} updated.`);
      setEditSubjectTarget(null);
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to update subject.');
    }
  };

  const assignFaculty = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/subject-assignments', assignForm);
      addToast('success', 'Faculty subject allocation saved.');
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Allocation failed.');
    }
  };

  const openEditAssign = (a: AssignmentRow) => {
    setEditAssignTarget(a);
    setEditAssignForm({
      faculty_id: a.faculty_id,
      subject_id: a.subject_id,
      section_id: a.section_id,
      academic_year_id: a.academic_year_id,
    });
  };

  const updateAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editAssignTarget) return;
    try {
      await apiClient.put(`/subject-assignments/${editAssignTarget.id}`, editAssignForm);
      addToast('success', 'Subject allocation updated.');
      setEditAssignTarget(null);
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to update allocation.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Subjects &amp; Course Allocations</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {meta?.subjects.length || 0} 5CSE10 &amp; Semester V courses &amp; labs · Short codes, room allocations, marks distribution &amp; faculty ownership
          </p>
        </div>
        {canEdit && (
          <button
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Subject</span>
          </button>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
              <th className="py-3 px-4 font-medium">Course Code</th>
              <th className="py-3 px-4 font-medium">Short</th>
              <th className="py-3 px-4 font-medium">Subject Title</th>
              <th className="py-3 px-4 font-medium">Room</th>
              <th className="py-3 px-4 font-medium text-right">Credits</th>
              <th className="py-3 px-4 font-medium text-right">Max (Int/Ext/Asgn/Prac)</th>
              {canEdit && <th className="py-3 px-4 font-medium text-right">Action</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {meta?.subjects.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <td className="py-3 px-4 font-mono font-semibold whitespace-nowrap">{s.code}</td>
                <td className="py-3 px-4 font-mono text-blue-600 dark:text-blue-400">{s.short_code || '—'}</td>
                <td className="py-3 px-4 font-medium">{s.name}</td>
                <td className="py-3 px-4 text-slate-500 font-mono">{s.room_allocation || '—'}</td>
                <td className="py-3 px-4 text-right font-mono">{s.credits}</td>
                <td className="py-3 px-4 text-right font-mono">
                  {s.max_internal}/{s.max_external}/{s.max_assignment}/{s.max_practical}
                </td>
                {canEdit && (
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      onClick={() => openEditSubject(s)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 mr-1"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      onClick={async () => {
                        try {
                          await apiClient.delete(`/subjects/${s.id}`);
                          addToast('success', 'Subject deleted.');
                          load();
                        } catch (err) {
                          addToast('error', err instanceof Error ? err.message : 'Cannot delete subject.');
                        }
                      }}
                      className="p-1.5 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      aria-label={`Delete ${s.code}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Faculty-Subject Allocations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 overflow-x-auto">
          <h2 className="text-sm font-semibold mb-3">Active Faculty Subject Allocations</h2>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2">Faculty</th>
                <th className="py-2">Subject</th>
                <th className="py-2">Section</th>
                <th className="py-2 text-right">Year</th>
                {canEdit && <th className="py-2 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {meta?.assignments.map((a) => (
                <tr key={a.id}>
                  <td className="py-2.5 font-medium">{a.faculty_name} ({a.employee_code})</td>
                  <td className="py-2.5">{a.subject_code} · {a.subject_name}</td>
                  <td className="py-2.5 font-mono">{a.section_name}</td>
                  <td className="py-2.5 text-right font-mono text-slate-500">{a.year_label}</td>
                  {canEdit && (
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <button
                        onClick={() => openEditAssign(a)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 mr-1"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        onClick={async () => {
                          await apiClient.delete(`/subject-assignments/${a.id}`);
                          addToast('success', 'Allocation removed.');
                          load();
                        }}
                        className="p-1 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        aria-label="Delete allocation"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {canEdit && meta && (
          <form onSubmit={assignFaculty} className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 text-xs h-fit">
            <h2 className="text-sm font-semibold">Assign Faculty to Section</h2>
            <select value={assignForm.faculty_id} onChange={(e) => setAssignForm({ ...assignForm, faculty_id: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {faculty.map((f) => <option key={f.id} value={f.id}>{f.full_name}</option>)}
            </select>
            <select value={assignForm.subject_id} onChange={(e) => setAssignForm({ ...assignForm, subject_id: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {meta.subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
            </select>
            <select value={assignForm.section_id} onChange={(e) => setAssignForm({ ...assignForm, section_id: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {meta.sections.map((sec) => <option key={sec.id} value={sec.id}>{sec.name}</option>)}
            </select>
            <button type="submit" className="w-full py-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">
              Assign Subject
            </button>
          </form>
        )}
      </div>

      {/* Create Subject Modal */}
      <Modal open={showCreate} title="Create Subject" onClose={() => setShowCreate(false)}>
        <form onSubmit={createSubject} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Course Code</label>
              <input required value={subForm.code} onChange={(e) => setSubForm({ ...subForm, code: e.target.value })} placeholder="24BECSE508" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">Short Code</label>
              <input value={subForm.short_code} onChange={(e) => setSubForm({ ...subForm, short_code: e.target.value })} placeholder="e.g. CCT" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium mb-1">Subject Name</label>
              <input required value={subForm.name} onChange={(e) => setSubForm({ ...subForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Department</label>
              <select value={subForm.department_id} onChange={(e) => setSubForm({ ...subForm, department_id: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {meta?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Room Allocation</label>
              <input value={subForm.room_allocation} onChange={(e) => setSubForm({ ...subForm, room_allocation: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">Credits</label>
              <input type="number" min={0} max={10} value={subForm.credits} onChange={(e) => setSubForm({ ...subForm, credits: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">Save Subject</button>
          </div>
        </form>
      </Modal>

      {/* Edit Subject Modal */}
      <Modal open={Boolean(editSubjectTarget)} title={editSubjectTarget ? `Edit Subject — ${editSubjectTarget.code}` : 'Edit Subject'} onClose={() => setEditSubjectTarget(null)}>
        <form onSubmit={updateSubject} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Course Code</label>
              <input required value={editSubForm.code} onChange={(e) => setEditSubForm({ ...editSubForm, code: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">Short Code</label>
              <input value={editSubForm.short_code} onChange={(e) => setEditSubForm({ ...editSubForm, short_code: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium mb-1">Subject Title</label>
              <input required value={editSubForm.name} onChange={(e) => setEditSubForm({ ...editSubForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Room Allocation</label>
              <input value={editSubForm.room_allocation} onChange={(e) => setEditSubForm({ ...editSubForm, room_allocation: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">Credits</label>
              <input type="number" min={0} max={10} value={editSubForm.credits} onChange={(e) => setEditSubForm({ ...editSubForm, credits: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium mb-1">Max Int</label>
              <input type="number" min={0} max={100} value={editSubForm.max_internal} onChange={(e) => setEditSubForm({ ...editSubForm, max_internal: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">Max Ext</label>
              <input type="number" min={0} max={100} value={editSubForm.max_external} onChange={(e) => setEditSubForm({ ...editSubForm, max_external: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">Max Asgn</label>
              <input type="number" min={0} max={50} value={editSubForm.max_assignment} onChange={(e) => setEditSubForm({ ...editSubForm, max_assignment: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">Max Prac</label>
              <input type="number" min={0} max={50} value={editSubForm.max_practical} onChange={(e) => setEditSubForm({ ...editSubForm, max_practical: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditSubjectTarget(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">Save Subject</button>
          </div>
        </form>
      </Modal>

      {/* Edit Subject Allocation Modal */}
      <Modal open={Boolean(editAssignTarget)} title="Edit Faculty Subject Allocation" onClose={() => setEditAssignTarget(null)}>
        <form onSubmit={updateAssign} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium mb-1">Faculty Member</label>
            <select value={editAssignForm.faculty_id} onChange={(e) => setEditAssignForm({ ...editAssignForm, faculty_id: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {faculty.map((f) => <option key={f.id} value={f.id}>{f.full_name} ({f.employee_code})</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Subject</label>
            <select value={editAssignForm.subject_id} onChange={(e) => setEditAssignForm({ ...editAssignForm, subject_id: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {meta?.subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Section</label>
            <select value={editAssignForm.section_id} onChange={(e) => setEditAssignForm({ ...editAssignForm, section_id: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {meta?.sections.map((sec) => <option key={sec.id} value={sec.id}>{sec.name}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditAssignTarget(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">Save Allocation</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
