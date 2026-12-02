import React, { useEffect, useState } from 'react';
import { Download, Edit3, Search, CheckSquare } from 'lucide-react';
import { apiClient } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { AttendanceRecord, AttendanceSummaryRow, Student, Subject } from '../types/index.ts';
import { StatusIndicator } from '../components/StatusIndicator.tsx';
import { Modal } from '../components/Modal.tsx';
import { exportSheetsToExcel, exportTableToPdf } from '../utils/exportUtils.ts';

export function AttendancePage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const isStudent = user?.roleSlug === 'student';
  const canMark = ['super_admin', 'dept_admin', 'faculty'].includes(user?.roleSlug || '');

  const [tab, setTab] = useState<'summary' | 'records' | 'mark'>(isStudent ? 'summary' : 'mark');
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [summary, setSummary] = useState<AttendanceSummaryRow[]>([]);
  const [minThreshold, setMinThreshold] = useState(75);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [sections, setSections] = useState<Array<{ id: number; name: string }>>([]);
  const [students, setStudents] = useState<Student[]>([]);

  const [selectedSubject, setSelectedSubject] = useState(1);
  const [selectedSection, setSelectedSection] = useState(1);
  const [selectedDate, setSelectedDate] = useState('2026-11-26');
  const [bulkStatusMap, setBulkStatusMap] = useState<Record<number, 'Present' | 'Absent' | 'Late' | 'On Duty'>>({});

  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [shortageOnly, setShortageOnly] = useState(false);

  const [editRecord, setEditRecord] = useState<AttendanceRecord | null>(null);
  const [editStatus, setEditStatus] = useState<'Present' | 'Absent' | 'Late' | 'On Duty'>('Present');
  const [editRemark, setEditRemark] = useState('');

  const loadData = async () => {
    try {
      const qs = new URLSearchParams({
        ...(search ? { search } : {}),
        ...(monthFilter ? { month: monthFilter } : {}),
      });
      const [recRes, sumRes, metaRes] = await Promise.all([
        apiClient.get<{ records: AttendanceRecord[] }>(`/attendance?${qs.toString()}`),
        apiClient.get<{ summary: AttendanceSummaryRow[]; minThreshold: number }>('/attendance/summary'),
        apiClient.get<{ subjects: Subject[]; sections: Array<{ id: number; name: string }> }>('/academics/meta'),
      ]);
      setRecords(recRes.records);
      setSummary(sumRes.summary);
      setMinThreshold(sumRes.minThreshold);
      setSubjects(metaRes.subjects);
      setSections(metaRes.sections);

      if (canMark) {
        const stuRes = await apiClient.get<{ students: Student[] }>(`/students?sectionId=${selectedSection}&limit=60`);
        setStudents(stuRes.students);
        const initial: Record<number, 'Present' | 'Absent' | 'Late' | 'On Duty'> = {};
        for (const s of stuRes.students) initial[s.id] = 'Present';
        setBulkStatusMap(initial);
      }
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to load attendance data.');
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedSection, search, monthFilter]);

  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (students.length === 0) {
      addToast('error', 'No students enrolled in selected section.');
      return;
    }
    try {
      const entries = students.map((s) => ({
        student_id: s.id,
        status: bulkStatusMap[s.id] || 'Present',
        remarks: 'Class register entry',
      }));
      const res = await apiClient.post<{ message: string }>('/attendance', {
        subject_id: selectedSubject,
        section_id: selectedSection,
        attendance_date: selectedDate,
        entries,
      });
      addToast('success', res.message);
      loadData();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Attendance submission blocked.');
    }
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editRecord) return;
    try {
      await apiClient.put(`/attendance/${editRecord.id}`, {
        status: editStatus,
        remarks: editRemark,
      });
      addToast('success', 'Attendance updated and audit entry recorded.');
      setEditRecord(null);
      setEditRemark('');
      loadData();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to modify attendance.');
    }
  };

  const filteredSummary = shortageOnly ? summary.filter((s) => s.is_shortage) : summary;

  const exportAttendancePdf = () => {
    exportTableToPdf({
      title: 'Attendance Summary & Shortage Report',
      subtitle: `Configured Minimum Requirement: ${minThreshold}% · Formula: (Present / Conducted) x 100`,
      columns: ['SRN', 'Student Name', 'Dept · Sec', 'Conducted', 'Present', 'Absent', 'Attendance %', 'Standing'],
      rows: filteredSummary.map((r) => [
        r.student_uid,
        r.student_name,
        `${r.department_code} · ${r.section_name}`,
        r.conducted_classes,
        r.present_classes,
        r.absent_classes,
        `${r.percentage}%`,
        r.is_shortage ? 'SHORTAGE' : 'Nominal',
      ]),
      filename: 'Attendance_Summary_Report.pdf',
    });
  };

  const exportAttendanceExcel = () => {
    exportSheetsToExcel({
      sheets: [
        {
          name: 'Attendance Summary',
          rows: filteredSummary.map((r) => ({
            SRN: r.student_uid,
            Student_Name: r.student_name,
            Department: r.department_code,
            Section: r.section_name,
            Conducted_Classes: r.conducted_classes,
            Present_Classes: r.present_classes,
            Absent_Classes: r.absent_classes,
            Percentage: r.percentage,
            Shortage_Flag: r.is_shortage ? 'YES' : 'NO',
          })),
        },
        {
          name: 'Detailed Logs',
          rows: records.map((rec) => ({
            Date: rec.attendance_date,
            SRN: rec.student_uid,
            Student_Name: rec.student_name,
            Subject: `${rec.subject_code} ${rec.subject_name}`,
            Section: rec.section_name,
            Status: rec.status,
            Remarks: rec.remarks,
          })),
        },
      ],
      filename: 'Attendance_Report.xlsx',
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Attendance Management
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Minimum threshold: {minThreshold}% · Duplicate date, unassigned subject &amp; audit protections active
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={exportAttendancePdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
          <button
            onClick={exportAttendanceExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs w-fit">
        {canMark && (
          <button
            onClick={() => setTab('mark')}
            className={`px-3 py-1.5 rounded-md font-medium ${tab === 'mark' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}
          >
            Daily / Bulk Entry
          </button>
        )}
        <button
          onClick={() => setTab('summary')}
          className={`px-3 py-1.5 rounded-md font-medium ${tab === 'summary' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}
        >
          Percentage &amp; Shortage ({summary.filter((s) => s.is_shortage).length})
        </button>
        <button
          onClick={() => setTab('records')}
          className={`px-3 py-1.5 rounded-md font-medium ${tab === 'records' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}
        >
          Attendance History ({records.length})
        </button>
      </div>

      {tab === 'mark' && canMark && (
        <form onSubmit={handleBulkSubmit} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-medium mb-1">Subject</label>
              <select
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Section</label>
              <select
                value={selectedSection}
                onChange={(e) => setSelectedSection(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {sections.map((sec) => (
                  <option key={sec.id} value={sec.id}>{sec.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Attendance Date</label>
              <input
                type="date"
                required
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                  <th className="py-2.5 px-4 font-medium">SRN</th>
                  <th className="py-2.5 px-4 font-medium">Student Name</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {students.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-8 text-center text-slate-500">No students enrolled in this section.</td>
                  </tr>
                ) : (
                  students.map((st) => (
                    <tr key={st.id}>
                      <td className="py-2.5 px-4 font-mono font-semibold">{st.student_uid}</td>
                      <td className="py-2.5 px-4 font-medium">{st.full_name}</td>
                      <td className="py-2.5 px-4">
                        <div className="flex flex-wrap gap-1.5">
                          {(['Present', 'Absent', 'Late', 'On Duty'] as const).map((statusOpt) => {
                            const active = bulkStatusMap[st.id] === statusOpt;
                            return (
                              <button
                                key={statusOpt}
                                type="button"
                                onClick={() => setBulkStatusMap((p) => ({ ...p, [st.id]: statusOpt }))}
                                className={`px-2.5 py-1 rounded border text-xs font-medium transition-colors ${
                                  active
                                    ? statusOpt === 'Absent'
                                      ? 'bg-red-600 border-red-600 text-white'
                                      : statusOpt === 'Late'
                                        ? 'bg-amber-600 border-amber-600 text-white'
                                        : 'bg-blue-600 border-blue-600 text-white'
                                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                                }`}
                              >
                                {statusOpt}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
            >
              <CheckSquare className="w-4 h-4" />
              <span>Save Attendance Batch</span>
            </button>
          </div>
        </form>
      )}

      {tab === 'summary' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={shortageOnly}
                onChange={(e) => setShortageOnly(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Show only Shortage students (&lt; {minThreshold}%)</span>
            </label>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                  <th className="py-3 px-4 font-medium">SRN</th>
                  <th className="py-3 px-4 font-medium">Student Name</th>
                  <th className="py-3 px-4 font-medium">Dept · Section</th>
                  <th className="py-3 px-4 font-medium text-right">Conducted</th>
                  <th className="py-3 px-4 font-medium text-right">Present</th>
                  <th className="py-3 px-4 font-medium text-right">Percentage</th>
                  <th className="py-3 px-4 font-medium text-right">Standing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredSummary.map((r) => (
                  <tr key={r.student_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-4 font-mono font-semibold">{r.student_uid}</td>
                    <td className="py-3 px-4 font-medium">{r.student_name}</td>
                    <td className="py-3 px-4 text-slate-500">{r.department_code} · {r.section_name}</td>
                    <td className="py-3 px-4 text-right font-mono">{r.conducted_classes}</td>
                    <td className="py-3 px-4 text-right font-mono">{r.present_classes}</td>
                    <td className={`py-3 px-4 text-right font-mono font-semibold ${r.is_shortage ? 'text-red-600' : 'text-emerald-600'}`}>
                      {r.percentage}%
                    </td>
                    <td className="py-3 px-4 text-right">
                      <StatusIndicator status={r.is_shortage ? 'Failed' : 'Passed'} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'records' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by SRN, student name, or subject code..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm"
              />
            </div>
            <input
              type="month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm font-mono"
            />
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium">Student</th>
                  <th className="py-3 px-4 font-medium">Subject · Section</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Remarks</th>
                  {canMark && <th className="py-3 px-4 font-medium text-right">Edit</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-4 font-mono">{rec.attendance_date}</td>
                    <td className="py-2.5 px-4 font-medium">{rec.student_uid} · {rec.student_name}</td>
                    <td className="py-2.5 px-4 text-slate-500">{rec.subject_code} · {rec.section_name}</td>
                    <td className="py-2.5 px-4"><StatusIndicator status={rec.status} /></td>
                    <td className="py-2.5 px-4 text-slate-500">{rec.remarks}</td>
                    {canMark && (
                      <td className="py-2.5 px-4 text-right">
                        <button
                          onClick={() => {
                            setEditRecord(rec);
                            setEditStatus(rec.status);
                            setEditRemark('');
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(editRecord)}
        title="Modify Attendance (Audited)"
        subtitle={editRecord ? `${editRecord.student_uid} · ${editRecord.subject_code} · ${editRecord.attendance_date}` : ''}
        onClose={() => setEditRecord(null)}
      >
        <form onSubmit={handleEditSave} className="space-y-4 text-sm">
          <div>
            <label className="block text-xs font-medium mb-1">Updated Status</label>
            <select
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as 'Present' | 'Absent' | 'Late' | 'On Duty')}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Present">Present</option>
              <option value="Absent">Absent</option>
              <option value="Late">Late</option>
              <option value="On Duty">On Duty</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Mandatory Audit Reason</label>
            <input
              type="text"
              required
              minLength={3}
              value={editRemark}
              onChange={(e) => setEditRemark(e.target.value)}
              placeholder="e.g. Approved medical leave / On Duty verification"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditRecord(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">Save &amp; Log Audit</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
