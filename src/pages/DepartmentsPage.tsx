import React, { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { apiClient } from '../services/api.ts';
import { useToast } from '../context/ToastContext.tsx';
import { Modal } from '../components/Modal.tsx';

interface DeptRow { id: number; code: string; name: string; head_name: string; description: string }
interface CourseRow { id: number; department_id: number; code: string; name: string; department_code: string; duration_years: number; total_semesters: number }
interface SectionRow { id: number; course_id: number; semester_id: number; name: string; course_code: string; semester_name: string; capacity: number; class_advisor?: string }
interface YearRow { id: number; year_label: string; start_date: string; end_date: string; is_current: number }
interface SemesterRow { id: number; academic_year_id: number; semester_number: number; name: string; year_label: string; start_date: string; end_date: string; is_active: number }
interface CalendarRow { id: number; title: string; event_type: string; event_date: string; description: string }

interface AcademicsMeta {
  academicYears: YearRow[];
  semesters: SemesterRow[];
  departments: DeptRow[];
  courses: CourseRow[];
  sections: SectionRow[];
  calendar: CalendarRow[];
}

export function DepartmentsPage() {
  const { addToast } = useToast();
  const [meta, setMeta] = useState<AcademicsMeta | null>(null);
  const [tab, setTab] = useState<'departments' | 'courses' | 'sections' | 'years' | 'calendar'>('departments');

  const [deptForm, setDeptForm] = useState({ code: '', name: '', head_name: '', description: '' });
  const [courseForm, setCourseForm] = useState({ department_id: 1, code: '', name: '', duration_years: 4, total_semesters: 8 });
  const [secForm, setSecForm] = useState({ course_id: 1, semester_id: 1, name: '', capacity: 60, class_advisor: '' });
  const [calForm, setCalForm] = useState({ title: '', event_type: 'Examination', event_date: '2026-12-15', description: '' });

  // Edit modals
  const [editDept, setEditDept] = useState<DeptRow | null>(null);
  const [editCourse, setEditCourse] = useState<CourseRow | null>(null);
  const [editSec, setEditSec] = useState<SectionRow | null>(null);
  const [editYear, setEditYear] = useState<YearRow | null>(null);
  const [editSem, setEditSem] = useState<SemesterRow | null>(null);
  const [editCal, setEditCal] = useState<CalendarRow | null>(null);

  const load = async () => {
    try {
      const res = await apiClient.get<AcademicsMeta>('/academics/meta');
      setMeta(res);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to load academic structure.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const addDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/academics/departments', deptForm);
      addToast('success', `Department ${deptForm.code.toUpperCase()} added.`);
      setDeptForm({ code: '', name: '', head_name: '', description: '' });
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to create department.');
    }
  };

  const addCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/academics/courses', courseForm);
      addToast('success', `Course ${courseForm.code.toUpperCase()} added.`);
      setCourseForm({ ...courseForm, code: '', name: '' });
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to create course.');
    }
  };

  const addSection = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/academics/sections', secForm);
      addToast('success', `Section ${secForm.name.toUpperCase()} added.`);
      setSecForm({ ...secForm, name: '', class_advisor: '' });
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to create section.');
    }
  };

  const addCalendarEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/academics/calendar', calForm);
      addToast('success', 'Academic calendar event added.');
      setCalForm({ ...calForm, title: '', description: '' });
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to add event.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Departments &amp; Academic Structure
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Manage and edit departments, courses, academic years, semesters, sections &amp; advisor, and calendar events
          </p>
        </div>
        <div className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
          {([
            ['departments', 'Departments'],
            ['courses', 'Courses'],
            ['sections', 'Sections'],
            ['years', 'Years & Semesters'],
            ['calendar', 'Calendar'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap transition-colors ${
                tab === key ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'departments' && meta && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                  <th className="py-3 px-4 font-medium">Code</th>
                  <th className="py-3 px-4 font-medium">Department Name</th>
                  <th className="py-3 px-4 font-medium">Head</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {meta.departments.map((d) => (
                  <tr key={d.id}>
                    <td className="py-3 px-4 font-mono font-semibold">{d.code}</td>
                    <td className="py-3 px-4 font-medium">{d.name}</td>
                    <td className="py-3 px-4 text-slate-500">{d.head_name || '-'}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        onClick={() => setEditDept({ ...d })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 mr-1"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        onClick={async () => {
                          try {
                            await apiClient.delete(`/academics/departments/${d.id}`);
                            addToast('success', 'Department deleted.');
                            load();
                          } catch (err) {
                            addToast('error', err instanceof Error ? err.message : 'Cannot delete.');
                          }
                        }}
                        className="p-1.5 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form onSubmit={addDepartment} className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 text-xs h-fit">
            <h2 className="text-sm font-semibold">Add Department</h2>
            <input required placeholder="Code (e.g. AI)" value={deptForm.code} onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            <input required placeholder="Department Name" value={deptForm.name} onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input placeholder="Head of Department" value={deptForm.head_name} onChange={(e) => setDeptForm({ ...deptForm, head_name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">
              <Plus className="w-3.5 h-3.5" />
              <span>Create Department</span>
            </button>
          </form>
        </div>
      )}

      {tab === 'courses' && meta && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                  <th className="py-3 px-4 font-medium">Code</th>
                  <th className="py-3 px-4 font-medium">Course</th>
                  <th className="py-3 px-4 font-medium">Department</th>
                  <th className="py-3 px-4 font-medium text-right">Semesters</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {meta.courses.map((c) => (
                  <tr key={c.id}>
                    <td className="py-3 px-4 font-mono font-semibold">{c.code}</td>
                    <td className="py-3 px-4 font-medium">{c.name}</td>
                    <td className="py-3 px-4 text-slate-500">{c.department_code}</td>
                    <td className="py-3 px-4 text-right font-mono">{c.total_semesters}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => setEditCourse({ ...c })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form onSubmit={addCourse} className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 text-xs h-fit">
            <h2 className="text-sm font-semibold">Add Course</h2>
            <select value={courseForm.department_id} onChange={(e) => setCourseForm({ ...courseForm, department_id: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {meta.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <input required placeholder="Course Code (e.g. MTECH-CSE)" value={courseForm.code} onChange={(e) => setCourseForm({ ...courseForm, code: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            <input required placeholder="Course Title" value={courseForm.name} onChange={(e) => setCourseForm({ ...courseForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <button type="submit" className="w-full py-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">Create Course</button>
          </form>
        </div>
      )}

      {tab === 'sections' && meta && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                  <th className="py-3 px-4 font-medium">Section</th>
                  <th className="py-3 px-4 font-medium">Class Advisor</th>
                  <th className="py-3 px-4 font-medium">Course · Semester</th>
                  <th className="py-3 px-4 font-medium text-right">Capacity</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {meta.sections.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 px-4 font-mono font-semibold">{s.name}</td>
                    <td className="py-3 px-4 font-medium">{s.class_advisor || '—'}</td>
                    <td className="py-3 px-4 text-slate-500">{s.course_code} · {s.semester_name}</td>
                    <td className="py-3 px-4 text-right font-mono">{s.capacity}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => setEditSec({ ...s })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form onSubmit={addSection} className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 text-xs h-fit">
            <h2 className="text-sm font-semibold">Add Section</h2>
            <select value={secForm.course_id} onChange={(e) => setSecForm({ ...secForm, course_id: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {meta.courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select value={secForm.semester_id} onChange={(e) => setSecForm({ ...secForm, semester_id: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {meta.semesters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <input required placeholder="Section Name (e.g. 5CSE25)" value={secForm.name} onChange={(e) => setSecForm({ ...secForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            <input placeholder="Class Advisor Name" value={secForm.class_advisor} onChange={(e) => setSecForm({ ...secForm, class_advisor: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <button type="submit" className="w-full py-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">Create Section</button>
          </form>
        </div>
      )}

      {tab === 'years' && meta && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-sm font-semibold mb-3">Academic Years</h2>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2">Label</th>
                  <th className="py-2">Window</th>
                  <th className="py-2">Status</th>
                  <th className="py-2 text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {meta.academicYears.map((y) => (
                  <tr key={y.id}>
                    <td className="py-2.5 font-mono font-semibold">{y.year_label}</td>
                    <td className="py-2.5 font-mono">{y.start_date} – {y.end_date}</td>
                    <td className="py-2.5">{y.is_current ? 'Active' : 'Archived'}</td>
                    <td className="py-2.5 text-right">
                      <button onClick={() => setEditYear({ ...y })} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800">
                        <Pencil className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-sm font-semibold mb-3">Semesters</h2>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2">Sem</th>
                  <th className="py-2">Name</th>
                  <th className="py-2">Academic Year</th>
                  <th className="py-2 text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {meta.semesters.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 font-mono">{s.semester_number}</td>
                    <td className="py-2.5 font-medium">{s.name}</td>
                    <td className="py-2.5 font-mono text-slate-500">{s.year_label}</td>
                    <td className="py-2.5 text-right">
                      <button onClick={() => setEditSem({ ...s })} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800">
                        <Pencil className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'calendar' && meta && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-sm font-semibold mb-3">Academic &amp; QA Calendar</h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {meta.calendar.map((ev) => (
                <div key={ev.id} className="py-3 flex items-start justify-between gap-4">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{ev.title}</div>
                    <div className="text-slate-500 mt-0.5">{ev.event_type} · {ev.description}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-slate-600 dark:text-slate-300">{ev.event_date}</span>
                    <button onClick={() => setEditCal({ ...ev })} className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800">
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      onClick={async () => {
                        await apiClient.delete(`/academics/calendar/${ev.id}`);
                        addToast('success', 'Calendar event deleted.');
                        load();
                      }}
                      className="p-1.5 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <form onSubmit={addCalendarEvent} className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 text-xs h-fit">
            <h2 className="text-sm font-semibold">Add Calendar Event</h2>
            <input required placeholder="Event Title" value={calForm.title} onChange={(e) => setCalForm({ ...calForm, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <select value={calForm.event_type} onChange={(e) => setCalForm({ ...calForm, event_type: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              <option value="Semester">Semester</option>
              <option value="Examination">Examination</option>
              <option value="Holiday">Holiday</option>
              <option value="Audit">Audit</option>
              <option value="QA Milestone">QA Milestone</option>
            </select>
            <input type="date" required value={calForm.event_date} onChange={(e) => setCalForm({ ...calForm, event_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            <textarea placeholder="Description" value={calForm.description} onChange={(e) => setCalForm({ ...calForm, description: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <button type="submit" className="w-full py-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">Add Event</button>
          </form>
        </div>
      )}

      {/* Edit Department Modal */}
      <Modal open={Boolean(editDept)} title="Edit Department" onClose={() => setEditDept(null)}>
        {editDept && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiClient.put(`/academics/departments/${editDept.id}`, editDept);
                addToast('success', 'Department updated.');
                setEditDept(null);
                load();
              } catch (err) {
                addToast('error', err instanceof Error ? err.message : 'Update failed.');
              }
            }}
            className="space-y-3 text-xs"
          >
            <input required value={editDept.code} onChange={(e) => setEditDept({ ...editDept, code: e.target.value })} placeholder="Code" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            <input required value={editDept.name} onChange={(e) => setEditDept({ ...editDept, name: e.target.value })} placeholder="Name" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input value={editDept.head_name || ''} onChange={(e) => setEditDept({ ...editDept, head_name: e.target.value })} placeholder="Head of Department" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <textarea value={editDept.description || ''} onChange={(e) => setEditDept({ ...editDept, description: e.target.value })} placeholder="Description" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditDept(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-medium">Save</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit Course Modal */}
      <Modal open={Boolean(editCourse)} title="Edit Course" onClose={() => setEditCourse(null)}>
        {editCourse && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiClient.put(`/academics/courses/${editCourse.id}`, editCourse);
                addToast('success', 'Course updated.');
                setEditCourse(null);
                load();
              } catch (err) {
                addToast('error', err instanceof Error ? err.message : 'Update failed.');
              }
            }}
            className="space-y-3 text-xs"
          >
            <input required value={editCourse.code} onChange={(e) => setEditCourse({ ...editCourse, code: e.target.value })} placeholder="Code" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            <input required value={editCourse.name} onChange={(e) => setEditCourse({ ...editCourse, name: e.target.value })} placeholder="Title" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input type="number" min={2} max={12} value={editCourse.total_semesters} onChange={(e) => setEditCourse({ ...editCourse, total_semesters: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditCourse(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-medium">Save</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit Section Modal */}
      <Modal open={Boolean(editSec)} title="Edit Section & Class Advisor" onClose={() => setEditSec(null)}>
        {editSec && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiClient.put(`/academics/sections/${editSec.id}`, editSec);
                addToast('success', 'Section updated.');
                setEditSec(null);
                load();
              } catch (err) {
                addToast('error', err instanceof Error ? err.message : 'Update failed.');
              }
            }}
            className="space-y-3 text-xs"
          >
            <div>
              <label className="block font-medium mb-1">Section Name</label>
              <input required value={editSec.name} onChange={(e) => setEditSec({ ...editSec, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">Class Advisor</label>
              <input value={editSec.class_advisor || ''} onChange={(e) => setEditSec({ ...editSec, class_advisor: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Capacity</label>
              <input type="number" min={5} max={300} value={editSec.capacity} onChange={(e) => setEditSec({ ...editSec, capacity: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditSec(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-medium">Save</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit Academic Year Modal */}
      <Modal open={Boolean(editYear)} title="Edit Academic Year" onClose={() => setEditYear(null)}>
        {editYear && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiClient.put(`/academics/academic-years/${editYear.id}`, {
                  year_label: editYear.year_label,
                  start_date: editYear.start_date,
                  end_date: editYear.end_date,
                  is_current: editYear.is_current === 1,
                });
                addToast('success', 'Academic year updated.');
                setEditYear(null);
                load();
              } catch (err) {
                addToast('error', err instanceof Error ? err.message : 'Update failed.');
              }
            }}
            className="space-y-3 text-xs"
          >
            <input required value={editYear.year_label} onChange={(e) => setEditYear({ ...editYear, year_label: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            <div className="grid grid-cols-2 gap-3">
              <input type="date" required value={editYear.start_date} onChange={(e) => setEditYear({ ...editYear, start_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              <input type="date" required value={editYear.end_date} onChange={(e) => setEditYear({ ...editYear, end_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={editYear.is_current === 1} onChange={(e) => setEditYear({ ...editYear, is_current: e.target.checked ? 1 : 0 })} />
              <span>Active Academic Year</span>
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditYear(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-medium">Save</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit Semester Modal */}
      <Modal open={Boolean(editSem)} title="Edit Semester" onClose={() => setEditSem(null)}>
        {editSem && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiClient.put(`/academics/semesters/${editSem.id}`, {
                  semester_number: editSem.semester_number,
                  name: editSem.name,
                  start_date: editSem.start_date,
                  end_date: editSem.end_date,
                });
                addToast('success', 'Semester updated.');
                setEditSem(null);
                load();
              } catch (err) {
                addToast('error', err instanceof Error ? err.message : 'Update failed.');
              }
            }}
            className="space-y-3 text-xs"
          >
            <input required value={editSem.name} onChange={(e) => setEditSem({ ...editSem, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <div className="grid grid-cols-2 gap-3">
              <input type="date" required value={editSem.start_date} onChange={(e) => setEditSem({ ...editSem, start_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              <input type="date" required value={editSem.end_date} onChange={(e) => setEditSem({ ...editSem, end_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditSem(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-medium">Save</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit Calendar Event Modal */}
      <Modal open={Boolean(editCal)} title="Edit Calendar Event" onClose={() => setEditCal(null)}>
        {editCal && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiClient.put(`/academics/calendar/${editCal.id}`, editCal);
                addToast('success', 'Calendar event updated.');
                setEditCal(null);
                load();
              } catch (err) {
                addToast('error', err instanceof Error ? err.message : 'Update failed.');
              }
            }}
            className="space-y-3 text-xs"
          >
            <input required value={editCal.title} onChange={(e) => setEditCal({ ...editCal, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <select value={editCal.event_type} onChange={(e) => setEditCal({ ...editCal, event_type: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              <option value="Semester">Semester</option>
              <option value="Examination">Examination</option>
              <option value="Holiday">Holiday</option>
              <option value="Audit">Audit</option>
              <option value="QA Milestone">QA Milestone</option>
            </select>
            <input type="date" required value={editCal.event_date} onChange={(e) => setEditCal({ ...editCal, event_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            <textarea value={editCal.description || ''} onChange={(e) => setEditCal({ ...editCal, description: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditCal(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-medium">Save</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
