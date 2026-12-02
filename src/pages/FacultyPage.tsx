import React, { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { apiClient } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { Faculty } from '../types/index.ts';
import { Modal } from '../components/Modal.tsx';
import { StatusIndicator } from '../components/StatusIndicator.tsx';

export function FacultyPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const canEdit = user?.roleSlug === 'super_admin' || user?.roleSlug === 'dept_admin';

  const [facultyList, setFacultyList] = useState<Faculty[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: number; code: string; name: string }>>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [editTarget, setEditTarget] = useState<Faculty | null>(null);

  const [form, setForm] = useState({
    employee_code: '',
    full_name: '',
    email: '',
    phone: '',
    department_id: 1,
    designation: 'Assistant Professor',
    qualification: 'M.Tech CSE',
  });

  const [editForm, setEditForm] = useState({
    employee_code: '',
    full_name: '',
    email: '',
    phone: '',
    department_id: 1,
    designation: 'Assistant Professor',
    qualification: 'M.Tech CSE',
    status: 'Active' as 'Active' | 'On Leave' | 'Inactive',
  });

  const load = async () => {
    try {
      const [facRes, metaRes] = await Promise.all([
        apiClient.get<{ faculty: Faculty[] }>('/faculty'),
        apiClient.get<{ departments: Array<{ id: number; code: string; name: string }> }>('/academics/meta'),
      ]);
      setFacultyList(facRes.faculty);
      setDepartments(metaRes.departments);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to load faculty.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiClient.post<{ employee_code: string }>('/faculty', {
        ...form,
        employee_code: form.employee_code.trim() || undefined,
      });
      addToast('success', `Faculty ${res.employee_code} registered.`);
      setShowCreate(false);
      setForm({ ...form, employee_code: '', full_name: '', email: '', phone: '' });
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to register faculty.');
    }
  };

  const openEdit = (f: Faculty) => {
    setEditTarget(f);
    setEditForm({
      employee_code: f.employee_code,
      full_name: f.full_name,
      email: f.email,
      phone: f.phone || '',
      department_id: f.department_id,
      designation: f.designation,
      qualification: f.qualification || '',
      status: (f.status as 'Active' | 'On Leave' | 'Inactive') || 'Active',
    });
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    try {
      await apiClient.put(`/faculty/${editTarget.id}`, editForm);
      addToast('success', `Updated faculty member ${editForm.full_name}.`);
      setEditTarget(null);
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to update faculty.');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiClient.delete(`/faculty/${id}`);
      addToast('success', 'Faculty member removed.');
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Faculty Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {facultyList.length} registered 5CSE10 &amp; Semester V faculty members · Course allocations &amp; advisor profiles
          </p>
        </div>
        {canEdit && (
          <button
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Faculty</span>
          </button>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
              <th className="py-3 px-4 font-medium">Employee Code</th>
              <th className="py-3 px-4 font-medium">Full Name</th>
              <th className="py-3 px-4 font-medium">Department · Designation</th>
              <th className="py-3 px-4 font-medium">Email</th>
              <th className="py-3 px-4 font-medium text-right">Assigned Classes</th>
              <th className="py-3 px-4 font-medium">Status</th>
              {canEdit && <th className="py-3 px-4 font-medium text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {facultyList.map((f) => (
              <tr key={f.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <td className="py-3 px-4 font-mono font-semibold">{f.employee_code}</td>
                <td className="py-3 px-4 font-medium">{f.full_name}</td>
                <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                  {f.department_code} · {f.designation}
                </td>
                <td className="py-3 px-4 text-slate-500">{f.email}</td>
                <td className="py-3 px-4 text-right font-mono">{f.assigned_subjects_count}</td>
                <td className="py-3 px-4"><StatusIndicator status={f.status} /></td>
                {canEdit && (
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      onClick={() => openEdit(f)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 mr-1"
                      aria-label={`Edit ${f.full_name}`}
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      onClick={() => handleDelete(f.id)}
                      className="p-1.5 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      aria-label={`Delete ${f.full_name}`}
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

      <Modal open={showCreate} title="Register Faculty Member" onClose={() => setShowCreate(false)}>
        <form onSubmit={handleCreate} className="space-y-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Employee Code (Optional)</label>
              <input
                type="text"
                value={form.employee_code}
                onChange={(e) => setForm({ ...form, employee_code: e.target.value })}
                placeholder="Auto-generated if blank"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Full Name</label>
              <input
                type="text"
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Email</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Department</label>
              <select
                value={form.department_id}
                onChange={(e) => setForm({ ...form, department_id: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Designation</label>
              <input
                type="text"
                value={form.designation}
                onChange={(e) => setForm({ ...form, designation: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Qualification</label>
              <input
                type="text"
                value={form.qualification}
                onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">Save Faculty</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(editTarget)} title={editTarget ? `Edit Faculty — ${editTarget.employee_code}` : 'Edit Faculty'} onClose={() => setEditTarget(null)}>
        <form onSubmit={handleUpdate} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Employee Code</label>
              <input required value={editForm.employee_code} onChange={(e) => setEditForm({ ...editForm, employee_code: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">Full Name</label>
              <input required value={editForm.full_name} onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Email</label>
              <input type="email" required value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Phone</label>
              <input value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Department</label>
              <select value={editForm.department_id} onChange={(e) => setEditForm({ ...editForm, department_id: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Status</label>
              <select value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value as 'Active' | 'On Leave' | 'Inactive' })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="Active">Active</option>
                <option value="On Leave">On Leave</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Designation</label>
              <input required value={editForm.designation} onChange={(e) => setEditForm({ ...editForm, designation: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Qualification</label>
              <input value={editForm.qualification} onChange={(e) => setEditForm({ ...editForm, qualification: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditTarget(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">Save Changes</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
