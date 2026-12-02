import React, { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Upload,
  Download,
  Trash2,
  Eye,
  Pencil,
  CalendarCheck,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { apiClient } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { AttendanceSummaryRow, NavPageId, Student } from '../types/index.ts';
import { Modal } from '../components/Modal.tsx';
import { StatusIndicator } from '../components/StatusIndicator.tsx';
import { exportSheetsToExcel, exportTableToPdf } from '../utils/exportUtils.ts';

interface MetaResponse {
  departments: Array<{ id: number; code: string; name: string }>;
  courses: Array<{ id: number; code: string; name: string; department_id: number }>;
  semesters: Array<{ id: number; name: string; semester_number: number }>;
  sections: Array<{ id: number; name: string; course_id: number; semester_id: number; class_advisor?: string }>;
}

interface StudentProfileData {
  student: Student;
  attendanceSummary: Array<{ subject_code: string; subject_name: string; conducted: number; present: number; percentage: number; shortage: boolean }>;
  results: Array<{ examination_title: string; subject_code: string; subject_name: string; total_marks: number; max_marks: number; percentage: number; grade: string; result_status: string }>;
  sgpa: number;
}

export function StudentsPage({ onNavigate }: { onNavigate?: (page: NavPageId) => void }) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const canEdit = user?.roleSlug === 'super_admin' || user?.roleSlug === 'dept_admin';

  const [students, setStudents] = useState<Student[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [attendanceSummary, setAttendanceSummary] = useState<AttendanceSummaryRow[]>([]);
  const [minThreshold, setMinThreshold] = useState(75);
  const [loading, setLoading] = useState(true);

  const [showCreate, setShowCreate] = useState(false);
  const [editTarget, setEditTarget] = useState<Student | null>(null);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [profileData, setProfileData] = useState<StudentProfileData | null>(null);

  const [exportingExcel, setExportingExcel] = useState(false);

  const [form, setForm] = useState({
    student_uid: '',
    full_name: '',
    email: '',
    phone: '',
    gender: 'Other',
    date_of_birth: '2005-05-15',
    department_id: 1,
    course_id: 1,
    semester_id: 1,
    section_id: 1,
    guardian_name: '',
    address: '',
  });

  const [editForm, setEditForm] = useState({
    student_uid: '',
    full_name: '',
    email: '',
    phone: '',
    gender: 'Other',
    date_of_birth: '2005-05-15',
    department_id: 1,
    course_id: 1,
    semester_id: 1,
    section_id: 1,
    guardian_name: '',
    address: '',
    status: 'Active' as 'Active' | 'Inactive' | 'Graduated',
  });

  const [bulkJsonText, setBulkJsonText] = useState(
    JSON.stringify(
      [
        {
          student_uid: '061',
          full_name: 'Riya Deshmukh',
          email: 'riya.d@arms-qa.edu',
          phone: '+91-9900112233',
          department_id: 1,
          course_id: 1,
          semester_id: 1,
          section_id: 1,
        },
      ],
      null,
      2
    )
  );

  const loadStudents = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: '15',
        ...(search ? { search } : {}),
        ...(deptFilter ? { departmentId: deptFilter } : {}),
      });
      const res = await apiClient.get<{ students: Student[]; total: number }>(`/students?${qs.toString()}`);
      setStudents(res.students);
      setTotal(res.total);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to load students.');
    } finally {
      setLoading(false);
    }
  };

  const loadAttendanceOverview = async () => {
    try {
      const res = await apiClient.get<{ summary: AttendanceSummaryRow[]; minThreshold: number }>('/attendance/summary');
      setAttendanceSummary(res.summary);
      setMinThreshold(res.minThreshold);
    } catch {
      // Non-fatal
    }
  };

  useEffect(() => {
    apiClient.get<MetaResponse>('/academics/meta').then(setMeta).catch(() => {});
    loadAttendanceOverview();
  }, []);

  useEffect(() => {
    loadStudents();
  }, [page, search, deptFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiClient.post<{ student_uid: string }>('/students', {
        ...form,
        student_uid: form.student_uid.trim() || undefined,
      });
      addToast('success', `Student ${res.student_uid} registered.`);
      setShowCreate(false);
      setForm({ ...form, student_uid: '', full_name: '', email: '', phone: '' });
      loadStudents();
      loadAttendanceOverview();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to register student.');
    }
  };

  const openEditModal = (s: Student) => {
    setEditTarget(s);
    setEditForm({
      student_uid: s.student_uid,
      full_name: s.full_name,
      email: s.email,
      phone: s.phone || '',
      gender: s.gender || 'Other',
      date_of_birth: s.date_of_birth || '2005-01-01',
      department_id: s.department_id,
      course_id: s.course_id,
      semester_id: s.semester_id,
      section_id: s.section_id,
      guardian_name: s.guardian_name || '',
      address: s.address || '',
      status: (s.status as 'Active' | 'Inactive' | 'Graduated') || 'Active',
    });
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    try {
      await apiClient.put(`/students/${editTarget.id}`, editForm);
      addToast('success', `Updated student ${editForm.student_uid}.`);
      setEditTarget(null);
      setProfileData(null);
      loadStudents();
      loadAttendanceOverview();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to update student.');
    }
  };

  const handleDelete = async (s: Student) => {
    try {
      await apiClient.delete(`/students/${s.id}`);
      addToast('success', `Removed ${s.student_uid}.`);
      loadStudents();
      loadAttendanceOverview();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Could not delete student.');
    }
  };

  const openProfile = async (id: number) => {
    try {
      const res = await apiClient.get<StudentProfileData>(`/students/${id}`);
      setProfileData(res);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to load student profile.');
    }
  };

  const handleBulkFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet);
      setBulkJsonText(JSON.stringify(rows, null, 2));
      addToast('info', `Parsed ${rows.length} rows from ${file.name}. Review and click Import.`);
    } catch {
      addToast('error', 'Failed to parse CSV/Excel file.');
    }
  };

  const handleBulkImport = async () => {
    try {
      const parsed = JSON.parse(bulkJsonText);
      const res = await apiClient.post<{ importedCount: number }>('/students/bulk-import', {
        students: Array.isArray(parsed) ? parsed : [],
      });
      addToast('success', `Imported ${res.importedCount} students cleanly.`);
      setShowBulkModal(false);
      loadStudents();
      loadAttendanceOverview();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Bulk import failed.');
    }
  };

  const exportStudentsExcel = async () => {
    setExportingExcel(true);
    try {
      const res = await apiClient.get<{
        students: Array<{
          id: number;
          student_uid: string;
          full_name: string;
          email: string;
          phone: string;
          department_code: string;
          semester_name: string;
          year_label: string;
          date_of_birth: string;
          address: string;
          attendance_pct: number;
          avg_internal_marks: number;
          cgpa: number;
        }>;
      }>('/students/export');

      exportSheetsToExcel({
        sheets: [
          {
            name: 'Students Directory',
            colWidths: [12, 22, 10, 28, 18, 13, 13, 10, 14, 34, 14, 15, 10],
            rows: res.students.map((st) => ({
              'Student ID': st.id,
              'Full Name': st.full_name,
              USN: st.student_uid,
              Email: st.email,
              'Phone Number': st.phone || '',
              Department: st.department_code,
              Semester: st.semester_name,
              Year: st.year_label,
              'Date of Birth': st.date_of_birth || '',
              Address: st.address || '',
              Attendance: `${st.attendance_pct}%`,
              'Internal Marks': st.avg_internal_marks,
              CGPA: st.cgpa,
            })),
          },
        ],
        filename: '60_Students_Academic_Records.xlsx',
      });
      addToast('success', `Exported ${res.students.length} student records to Excel.`);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to export Excel.');
    } finally {
      setExportingExcel(false);
    }
  };

  const downloadAcademicReport = (p: StudentProfileData) => {
    exportTableToPdf({
      title: `Academic & Attendance Report — ${p.student.full_name}`,
      subtitle: `USN ${p.student.student_uid} · ${p.student.department_name} · Section ${p.student.section_name}`,
      metadata: [
        { label: 'USN', value: p.student.student_uid },
        { label: 'Email', value: p.student.email },
        { label: 'Cumulative SGPA', value: p.sgpa.toFixed(2) },
      ],
      columns: ['Subject', 'Conducted', 'Present', 'Attendance %', 'Exam Marks', 'Grade', 'Status'],
      rows: p.attendanceSummary.map((a) => {
        const res = p.results.find((r) => r.subject_code === a.subject_code);
        return [
          `${a.subject_code} ${a.subject_name}`,
          a.conducted,
          a.present,
          `${a.percentage}%`,
          res ? `${res.total_marks}/${res.max_marks}` : 'Pending',
          res?.grade || '-',
          res?.result_status || (a.shortage ? 'Shortage' : 'Nominal'),
        ];
      }),
      filename: `Academic_Report_${p.student.student_uid}.pdf`,
    });
  };

  const attMap = new Map<number, AttendanceSummaryRow>(attendanceSummary.map((row) => [row.student_id, row]));
  const totalConducted = attendanceSummary.reduce((acc, r) => acc + r.conducted_classes, 0);
  const totalPresent = attendanceSummary.reduce((acc, r) => acc + r.present_classes, 0);
  const overallAttPct = totalConducted > 0 ? ((totalPresent / totalConducted) * 100).toFixed(1) : '0.0';
  const shortageCount = attendanceSummary.filter((r) => r.is_shortage).length;
  const activeSection = meta?.sections.find((s) => s.name === '5CSE10') || meta?.sections[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Student Attendance &amp; USN Management
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {total} enrolled students ({activeSection?.name || '5CSE10'} · Advisor:{' '}
            {activeSection?.class_advisor || 'Anuradha B'}) · USNs preserved intact
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={exportStudentsExcel}
            disabled={exportingExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportingExcel ? 'Exporting...' : 'Export Excel (60 Students)'}</span>
          </button>
          {canEdit && (
            <>
              <button
                onClick={() => setShowBulkModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Bulk Import</span>
              </button>
              <button
                onClick={() => setShowCreate(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Register Student</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Student Attendance Management ABOVE Student Data */}
      <section
        aria-label="Student Attendance Management"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
              <CalendarCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Student Attendance Management ({activeSection?.name || '5CSE10'})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real-time attendance tracking, {minThreshold}% eligibility monitor &amp; daily register above USN directory
              </p>
            </div>
          </div>
          {onNavigate && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => onNavigate('attendance')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
              >
                <span>Open Attendance Register</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => onNavigate('attendance')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                <span>Shortage Report ({shortageCount})</span>
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800">
            <div className="text-slate-500 dark:text-slate-400">Overall Section Attendance</div>
            <div className="text-xl font-bold font-mono text-slate-900 dark:text-white mt-1 tabular-nums">
              {overallAttPct}%
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800">
            <div className="text-slate-500 dark:text-slate-400">Shortage Alerts (&lt;{minThreshold}%)</div>
            <div className={`text-xl font-bold font-mono mt-1 tabular-nums ${shortageCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600'}`}>
              {shortageCount} Students
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800">
            <div className="text-slate-500 dark:text-slate-400">Tracked USN Profiles</div>
            <div className="text-xl font-bold font-mono text-slate-900 dark:text-white mt-1 tabular-nums">
              {attendanceSummary.length} USNs
            </div>
          </div>
        </div>
      </section>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search by USN (e.g. 001), full name, or email..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
        <select
          value={deptFilter}
          onChange={(e) => { setDeptFilter(e.target.value); setPage(1); }}
          className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm"
        >
          <option value="">All Departments</option>
          {meta?.departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.code} — {d.name}
            </option>
          ))}
        </select>
      </div>

      {/* Student Data Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 font-medium">USN</th>
                <th className="py-3 px-4 font-medium">Full Name</th>
                <th className="py-3 px-4 font-medium">Department · Section</th>
                <th className="py-3 px-4 font-medium text-right">Attendance %</th>
                <th className="py-3 px-4 font-medium">Email</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    Loading students...
                  </td>
                </tr>
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No matching students found.
                  </td>
                </tr>
              ) : (
                students.map((s) => {
                  const att = attMap.get(s.id);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {s.student_uid}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">{s.full_name}</td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {s.department_code} · {s.section_name}
                      </td>
                      <td className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${att?.is_shortage ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {att && att.conducted_classes > 0 ? `${att.percentage}%` : '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-500 dark:text-slate-400">{s.email}</td>
                      <td className="py-3 px-4">
                        <StatusIndicator status={s.status} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          onClick={() => openProfile(s.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-100 dark:hover:bg-slate-800 mr-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Profile</span>
                        </button>
                        {canEdit && (
                          <>
                            <button
                              onClick={() => openEditModal(s)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-100 dark:hover:bg-slate-800 mr-1"
                              aria-label={`Edit ${s.full_name}`}
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              onClick={() => handleDelete(s)}
                              className="inline-flex items-center p-1.5 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                              aria-label={`Delete ${s.full_name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {total > 15 && (
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span>
              Page {page} of {Math.ceil(total / 15)} ({total} total USNs)
            </span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                disabled={page >= Math.ceil(total / 15)}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Register Student Modal */}
      <Modal
        open={showCreate}
        title="Register New Student"
        subtitle="Leave USN blank to auto-generate next sequential 3-digit identifier."
        onClose={() => setShowCreate(false)}
      >
        <form onSubmit={handleCreate} className="space-y-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">USN (Optional)</label>
              <input
                type="text"
                value={form.student_uid}
                onChange={(e) => setForm({ ...form, student_uid: e.target.value })}
                placeholder="e.g. 061"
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
              <label className="block text-xs font-medium mb-1">Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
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
                {meta?.departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Course</label>
              <select
                value={form.course_id}
                onChange={(e) => setForm({ ...form, course_id: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {meta?.courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Semester</label>
              <select
                value={form.semester_id}
                onChange={(e) => setForm({ ...form, semester_id: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {meta?.semesters.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Section</label>
              <select
                value={form.section_id}
                onChange={(e) => setForm({ ...form, section_id: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {meta?.sections.map((sec) => (
                  <option key={sec.id} value={sec.id}>{sec.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">
              Save Student
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Student Modal */}
      <Modal
        open={Boolean(editTarget)}
        title={editTarget ? `Edit Student — ${editTarget.student_uid}` : 'Edit Student'}
        subtitle="Modify USN, personal contact information, academic placement, or enrollment status."
        onClose={() => setEditTarget(null)}
      >
        <form onSubmit={handleUpdate} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">USN</label>
              <input
                type="text"
                required
                value={editForm.student_uid}
                onChange={(e) => setEditForm({ ...editForm, student_uid: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Full Name</label>
              <input
                type="text"
                required
                value={editForm.full_name}
                onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Email</label>
              <input
                type="email"
                required
                value={editForm.email}
                onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Phone</label>
              <input
                type="text"
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Gender</label>
              <select
                value={editForm.gender}
                onChange={(e) => setEditForm({ ...editForm, gender: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Status</label>
              <select
                value={editForm.status}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value as 'Active' | 'Inactive' | 'Graduated' })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
                <option value="Graduated">Graduated</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Department</label>
              <select
                value={editForm.department_id}
                onChange={(e) => setEditForm({ ...editForm, department_id: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {meta?.departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Section</label>
              <select
                value={editForm.section_id}
                onChange={(e) => setEditForm({ ...editForm, section_id: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {meta?.sections.map((sec) => (
                  <option key={sec.id} value={sec.id}>{sec.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Guardian Name</label>
              <input
                type="text"
                value={editForm.guardian_name}
                onChange={(e) => setEditForm({ ...editForm, guardian_name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Address</label>
              <input
                type="text"
                value={editForm.address}
                onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditTarget(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">
              Save Changes
            </button>
          </div>
        </form>
      </Modal>

      {/* Bulk Import Modal */}
      <Modal
        open={showBulkModal}
        title="Bulk Student Import (CSV / Excel / JSON)"
        subtitle="Executes inside an atomic database transaction — rolls back automatically on duplicate USNs."
        onClose={() => setShowBulkModal(false)}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">Upload .xlsx or .csv file</label>
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleBulkFileUpload}
              className="block w-full text-xs text-slate-600 dark:text-slate-300"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Payload Preview (JSON Array)</label>
            <textarea
              rows={8}
              value={bulkJsonText}
              onChange={(e) => setBulkJsonText(e.target.value)}
              className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button onClick={() => setShowBulkModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">
              Cancel
            </button>
            <button onClick={handleBulkImport} className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">
              Execute Atomic Import
            </button>
          </div>
        </div>
      </Modal>

      {/* Student Profile & Academic Report Modal */}
      <Modal
        open={Boolean(profileData)}
        title={profileData ? `${profileData.student.full_name} (${profileData.student.student_uid})` : 'Student Profile'}
        subtitle={profileData ? `USN ${profileData.student.student_uid} · ${profileData.student.department_name} · ${profileData.student.section_name}` : ''}
        onClose={() => setProfileData(null)}
        maxWidthClass="max-w-3xl"
      >
        {profileData && (
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="space-y-1">
                <div>USN: <span className="font-mono font-semibold">{profileData.student.student_uid}</span></div>
                <div>Email: <span className="font-medium">{profileData.student.email}</span> · Phone: <span className="font-mono">{profileData.student.phone || '—'}</span></div>
                <div>DOB: <span className="font-mono">{profileData.student.date_of_birth || '—'}</span> · Address: <span className="font-medium">{profileData.student.address || '—'}</span></div>
                <div>Cumulative SGPA: <span className="font-mono font-bold text-sm">{profileData.sgpa.toFixed(2)}</span></div>
              </div>
              <div className="flex items-center gap-2">
                {canEdit && (
                  <button
                    onClick={() => openEditModal(profileData.student)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit Student</span>
                  </button>
                )}
                <button
                  onClick={() => downloadAcademicReport(profileData)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Academic PDF</span>
                </button>
              </div>
            </div>

            <div>
              <h3 className="font-semibold text-sm mb-2">Subject-Wise Attendance</h3>
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2">Subject</th>
                    <th className="py-2 text-right">Conducted</th>
                    <th className="py-2 text-right">Present</th>
                    <th className="py-2 text-right">Percentage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {profileData.attendanceSummary.map((a) => (
                    <tr key={a.subject_code}>
                      <td className="py-2">{a.subject_code} · {a.subject_name}</td>
                      <td className="py-2 text-right font-mono">{a.conducted}</td>
                      <td className="py-2 text-right font-mono">{a.present}</td>
                      <td className={`py-2 text-right font-mono font-semibold ${a.shortage ? 'text-red-600' : 'text-emerald-600'}`}>
                        {a.percentage}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <h3 className="font-semibold text-sm mb-2">Examination Results</h3>
              {profileData.results.length === 0 ? (
                <p className="text-slate-500">No published examination results available.</p>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2">Subject</th>
                      <th className="py-2 text-right">Marks</th>
                      <th className="py-2 text-right">%</th>
                      <th className="py-2 text-right">Grade</th>
                      <th className="py-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {profileData.results.map((r, i) => (
                      <tr key={i}>
                        <td className="py-2">{r.subject_code} · {r.subject_name}</td>
                        <td className="py-2 text-right font-mono">{r.total_marks}/{r.max_marks}</td>
                        <td className="py-2 text-right font-mono">{r.percentage}%</td>
                        <td className="py-2 text-right font-mono font-semibold">{r.grade}</td>
                        <td className="py-2 text-right"><StatusIndicator status={r.result_status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
