import React, { useEffect, useState } from 'react';
import { Download, CheckCircle2, Plus, Pencil } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { apiClient } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { Examination, ResultRecord, Student, Subject } from '../types/index.ts';
import { StatusIndicator } from '../components/StatusIndicator.tsx';
import { Modal } from '../components/Modal.tsx';
import { exportSheetsToExcel, exportTableToPdf } from '../utils/exportUtils.ts';

interface LeaderboardRow {
  rank: number;
  student_id: number;
  student_uid: string;
  student_name: string;
  subjects_count: number;
  avg_percentage: number;
  grand_total: number;
  grand_max: number;
  sgpa: number;
}

function previewGrade(pct: number): string {
  if (pct >= 90) return 'O';
  if (pct >= 80) return 'A+';
  if (pct >= 70) return 'A';
  if (pct >= 60) return 'B+';
  if (pct >= 50) return 'B';
  if (pct >= 40) return 'C';
  return 'F';
}

export function ResultsPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const isStudent = user?.roleSlug === 'student';
  const canEnter = ['super_admin', 'dept_admin', 'faculty'].includes(user?.roleSlug || '');
  const canPublish = ['super_admin', 'dept_admin'].includes(user?.roleSlug || '');

  const [tab, setTab] = useState<'results' | 'entry' | 'leaderboard'>('results');
  const [results, setResults] = useState<ResultRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [exams, setExams] = useState<Examination[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [examFilter, setExamFilter] = useState('');

  const [entryForm, setEntryForm] = useState({
    examination_id: 1,
    student_id: 1,
    subject_id: 1,
    internal_marks: 25,
    external_marks: 42,
    assignment_marks: 8,
    practical_marks: 9,
  });

  const [editTarget, setEditTarget] = useState<ResultRecord | null>(null);
  const [editForm, setEditForm] = useState({
    internal_marks: 0,
    external_marks: 0,
    assignment_marks: 0,
    practical_marks: 0,
    is_approved: false,
    is_published: false,
  });

  const load = async () => {
    try {
      const qs = examFilter ? `?examinationId=${examFilter}` : '';
      const [resData, exData, metaData] = await Promise.all([
        apiClient.get<{ results: ResultRecord[]; leaderboard: LeaderboardRow[] }>(`/results${qs}`),
        apiClient.get<{ examinations: Examination[] }>('/examinations'),
        apiClient.get<{ subjects: Subject[] }>('/academics/meta'),
      ]);
      setResults(resData.results);
      setLeaderboard(resData.leaderboard);
      setExams(exData.examinations);
      setSubjects(metaData.subjects);
      if (canEnter) {
        const stData = await apiClient.get<{ students: Student[] }>('/students?limit=60');
        setStudents(stData.students);
      }
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to load results.');
    }
  };

  useEffect(() => {
    load();
  }, [examFilter]);

  const handleEnterMarks = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await apiClient.post<{ totalMarks: number; grade: string; resultStatus: string }>('/results', entryForm);
      addToast('success', `Saved result: ${r.totalMarks} marks (${r.grade} · ${r.resultStatus}).`);
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Marks validation failed.');
    }
  };

  const openEditResult = (r: ResultRecord) => {
    setEditTarget(r);
    setEditForm({
      internal_marks: r.internal_marks,
      external_marks: r.external_marks,
      assignment_marks: r.assignment_marks,
      practical_marks: r.practical_marks,
      is_approved: r.is_approved === 1,
      is_published: r.is_published === 1,
    });
  };

  const handleUpdateResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    try {
      const r = await apiClient.put<{ totalMarks: number; grade: string; resultStatus: string }>(
        `/results/${editTarget.id}`,
        editForm
      );
      addToast('success', `Updated marksheet: ${r.totalMarks} marks (${r.grade} · ${r.resultStatus}).`);
      setEditTarget(null);
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to update examination result.');
    }
  };

  const handlePublishExam = async () => {
    const targetId = Number(examFilter || exams[0]?.id || 1);
    try {
      const res = await apiClient.post<{ message: string }>('/results/approve-publish', { examination_id: targetId });
      addToast('success', res.message);
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to publish results.');
    }
  };

  const downloadMarksheetPdf = () => {
    exportTableToPdf({
      title: 'Official Examination Result Marksheet',
      subtitle: isStudent ? `Student: ${user?.fullName}` : 'Semester V Examination Grade Ledger',
      columns: ['USN', 'Student', 'Subject', 'Int/Ext/Asgn/Prac', 'Total', '%', 'Grade', 'Status'],
      rows: results.map((r) => [
        r.student_uid,
        r.student_name,
        r.subject_code,
        `${r.internal_marks}/${r.external_marks}/${r.assignment_marks}/${r.practical_marks}`,
        `${r.total_marks}/${r.max_marks}`,
        `${r.percentage}%`,
        r.grade,
        r.result_status,
      ]),
      filename: 'Examination_Marksheet.pdf',
    });
  };

  const downloadResultsExcel = () => {
    exportSheetsToExcel({
      sheets: [
        {
          name: 'Subject Results',
          rows: results.map((r) => ({
            Exam: r.examination_title,
            USN: r.student_uid,
            Student_Name: r.student_name,
            Subject_Code: r.subject_code,
            Internal: r.internal_marks,
            External: r.external_marks,
            Assignment: r.assignment_marks,
            Practical: r.practical_marks,
            Total: r.total_marks,
            Percentage: r.percentage,
            Grade: r.grade,
            Status: r.result_status,
          })),
        },
        {
          name: 'SGPA & Rank',
          rows: leaderboard.map((l) => ({
            Rank: l.rank,
            USN: l.student_uid,
            Student_Name: l.student_name,
            Average_Percentage: l.avg_percentage,
            SGPA: l.sgpa,
          })),
        },
      ],
      filename: 'Examination_Results.xlsx',
    });
  };

  const gradeBuckets = ['O', 'A+', 'A', 'B+', 'B', 'C', 'F'].map((g) => ({
    grade: g,
    count: results.filter((r) => r.grade === g).length,
  }));

  const editSubjectBounds = editTarget ? subjects.find((s) => s.id === editTarget.subject_id) : undefined;
  const editMaxTotal = editSubjectBounds
    ? editSubjectBounds.max_internal + editSubjectBounds.max_external + editSubjectBounds.max_assignment + editSubjectBounds.max_practical
    : editTarget?.max_marks || 100;
  const editPreviewTotal =
    Number(editForm.internal_marks || 0) +
    Number(editForm.external_marks || 0) +
    Number(editForm.assignment_marks || 0) +
    Number(editForm.practical_marks || 0);
  const editPreviewPct = editMaxTotal > 0 ? Number(((editPreviewTotal / editMaxTotal) * 100).toFixed(2)) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Examination Results &amp; Marksheets
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Automated grade computation, editable marksheets, boundary validation, SGPA ranking &amp; exports
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canPublish && (
            <button
              onClick={handlePublishExam}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Approve &amp; Publish</span>
            </button>
          )}
          <button
            onClick={downloadMarksheetPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Marksheet PDF</span>
          </button>
          <button
            onClick={downloadResultsExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
          <button onClick={() => setTab('results')} className={`px-3 py-1.5 rounded-md font-medium ${tab === 'results' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}>
            Marksheet Ledger
          </button>
          {canEnter && (
            <button onClick={() => setTab('entry')} className={`px-3 py-1.5 rounded-md font-medium ${tab === 'entry' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}>
              Enter Marks
            </button>
          )}
          {!isStudent && (
            <button onClick={() => setTab('leaderboard')} className={`px-3 py-1.5 rounded-md font-medium ${tab === 'leaderboard' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}>
              Ranks &amp; Analytics
            </button>
          )}
        </div>

        <select
          value={examFilter}
          onChange={(e) => setExamFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
        >
          <option value="">All Examinations</option>
          {exams.map((ex) => (
            <option key={ex.id} value={ex.id}>{ex.title}</option>
          ))}
        </select>
      </div>

      {tab === 'results' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                <th className="py-3 px-4 font-medium">USN · Student</th>
                <th className="py-3 px-4 font-medium">Subject</th>
                <th className="py-3 px-4 font-medium text-right">Int</th>
                <th className="py-3 px-4 font-medium text-right">Ext</th>
                <th className="py-3 px-4 font-medium text-right">Asgn</th>
                <th className="py-3 px-4 font-medium text-right">Prac</th>
                <th className="py-3 px-4 font-medium text-right">Total</th>
                <th className="py-3 px-4 font-medium text-right">Grade</th>
                <th className="py-3 px-4 font-medium text-right">Result</th>
                {canEnter && <th className="py-3 px-4 font-medium text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {results.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="py-2.5 px-4 font-medium">
                    <span className="font-mono font-semibold">{r.student_uid}</span> · {r.student_name}
                  </td>
                  <td className="py-2.5 px-4 text-slate-500">{r.subject_code} · {r.subject_name}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{r.internal_marks}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{r.external_marks}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{r.assignment_marks}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{r.practical_marks}</td>
                  <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums">{r.total_marks}/{r.max_marks}</td>
                  <td className="py-2.5 px-4 text-right font-mono font-semibold">{r.grade}</td>
                  <td className="py-2.5 px-4 text-right"><StatusIndicator status={r.result_status} /></td>
                  {canEnter && (
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        onClick={() => openEditResult(r)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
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
      )}

      {tab === 'entry' && canEnter && (
        <form onSubmit={handleEnterMarks} className="max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-xs">
          <h2 className="text-sm font-semibold">Subject-Wise Marks Entry</h2>
          <p className="text-slate-500">
            Validations active: rejects negative marks, marks exceeding subject maximums, duplicate exam entries, and unassigned faculty subjects.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Examination</label>
              <select value={entryForm.examination_id} onChange={(e) => setEntryForm({ ...entryForm, examination_id: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Student (USN)</label>
              <select value={entryForm.student_id} onChange={(e) => setEntryForm({ ...entryForm, student_id: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {students.map((st) => <option key={st.id} value={st.id}>{st.student_uid} — {st.full_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Subject</label>
              <select value={entryForm.subject_id} onChange={(e) => setEntryForm({ ...entryForm, subject_id: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {subjects.map((sub) => <option key={sub.id} value={sub.id}>{sub.code} — {sub.name}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium mb-1">Internal</label>
              <input type="number" step="0.5" value={entryForm.internal_marks} onChange={(e) => setEntryForm({ ...entryForm, internal_marks: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">External</label>
              <input type="number" step="0.5" value={entryForm.external_marks} onChange={(e) => setEntryForm({ ...entryForm, external_marks: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">Assignment</label>
              <input type="number" step="0.5" value={entryForm.assignment_marks} onChange={(e) => setEntryForm({ ...entryForm, assignment_marks: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">Practical</label>
              <input type="number" step="0.5" value={entryForm.practical_marks} onChange={(e) => setEntryForm({ ...entryForm, practical_marks: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
          </div>

          <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">
            <Plus className="w-3.5 h-3.5" />
            <span>Compute &amp; Save Result</span>
          </button>
        </form>
      )}

      {tab === 'leaderboard' && !isStudent && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                  <th className="py-3 px-4 font-medium">Rank</th>
                  <th className="py-3 px-4 font-medium">USN · Student</th>
                  <th className="py-3 px-4 font-medium text-right">Subjects</th>
                  <th className="py-3 px-4 font-medium text-right">Avg %</th>
                  <th className="py-3 px-4 font-medium text-right">SGPA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {leaderboard.map((row) => (
                  <tr key={row.student_id}>
                    <td className="py-2.5 px-4 font-mono font-bold">#{row.rank}</td>
                    <td className="py-2.5 px-4 font-medium">{row.student_uid} · {row.student_name}</td>
                    <td className="py-2.5 px-4 text-right font-mono">{row.subjects_count}</td>
                    <td className="py-2.5 px-4 text-right font-mono">{row.avg_percentage}%</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-blue-600 dark:text-blue-400">{row.sgpa.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="lg:col-span-5 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <h2 className="text-sm font-semibold mb-4">Grade Distribution</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={gradeBuckets}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="grade" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Students" fill="#2563EB" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Edit Marksheet & Result Modal */}
      <Modal
        open={Boolean(editTarget)}
        title={editTarget ? `Edit Marksheet — ${editTarget.student_uid}` : 'Edit Marksheet'}
        subtitle={editTarget ? `${editTarget.student_name} · ${editTarget.subject_code} (${editTarget.examination_title})` : ''}
        onClose={() => setEditTarget(null)}
      >
        {editTarget && (
          <form onSubmit={handleUpdateResult} className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block font-medium mb-1">
                  Internal (Max {editSubjectBounds?.max_internal ?? 30})
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={editForm.internal_marks}
                  onChange={(e) => setEditForm({ ...editForm, internal_marks: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">
                  External (Max {editSubjectBounds?.max_external ?? 50})
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={editForm.external_marks}
                  onChange={(e) => setEditForm({ ...editForm, external_marks: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">
                  Assignment (Max {editSubjectBounds?.max_assignment ?? 10})
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={editForm.assignment_marks}
                  onChange={(e) => setEditForm({ ...editForm, assignment_marks: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">
                  Practical (Max {editSubjectBounds?.max_practical ?? 10})
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={editForm.practical_marks}
                  onChange={(e) => setEditForm({ ...editForm, practical_marks: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <span className="text-slate-500">Live Marksheet Preview: </span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">
                  {editPreviewTotal}/{editMaxTotal} ({editPreviewPct}%)
                </span>
              </div>
              <div className="font-mono font-bold">
                Grade {previewGrade(editPreviewPct)} · {editPreviewPct >= 40 ? 'Pass' : 'Fail'}
              </div>
            </div>

            {canPublish && (
              <div className="flex items-center gap-6">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editForm.is_approved}
                    onChange={(e) => setEditForm({ ...editForm, is_approved: e.target.checked })}
                  />
                  <span>Approved by Controller</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editForm.is_published}
                    onChange={(e) => setEditForm({ ...editForm, is_published: e.target.checked })}
                  />
                  <span>Published to Student Portal</span>
                </label>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditTarget(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">
                Update Marksheet
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
