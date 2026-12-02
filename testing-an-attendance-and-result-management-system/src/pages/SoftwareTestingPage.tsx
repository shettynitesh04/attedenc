import React, { useEffect, useState } from 'react';
import { Download, Pencil, Plus, Trash2 } from 'lucide-react';
import { apiClient } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { Defect, NavPageId, QaTopic, TestCase } from '../types/index.ts';
import { StatusIndicator } from '../components/StatusIndicator.tsx';
import { Modal } from '../components/Modal.tsx';
import { exportTableToPdf } from '../utils/exportUtils.ts';

interface TestPlanRow {
  id: number;
  plan_code: string;
  title: string;
  version: string;
  objective: string;
  scope: string;
  strategy: string;
  environment: string;
  entry_criteria: string;
  exit_criteria: string;
  status: 'Draft' | 'Active' | 'Approved' | 'Archived';
}

const ER_GROUPS = [
  {
    group: 'Identity & Access',
    tables: [
      { name: 'roles', pk: 'id', fk: '-', cols: 'name, slug, permissions_json' },
      { name: 'users', pk: 'id', fk: 'role_id -> roles.id', cols: 'full_name, email, password_hash, failed_attempts, locked_until' },
      { name: 'audit_logs', pk: 'id', fk: 'user_id -> users.id', cols: 'action, entity_type, entity_id, details, status' },
      { name: 'notifications', pk: 'id', fk: 'user_id -> users.id', cols: 'role_target, category, title, message, is_read' },
    ],
  },
  {
    group: 'Academic Hierarchy',
    tables: [
      { name: 'academic_years', pk: 'id', fk: '-', cols: 'year_label, start_date, end_date, is_current' },
      { name: 'departments', pk: 'id', fk: '-', cols: 'code, name, head_name' },
      { name: 'courses', pk: 'id', fk: 'department_id -> departments.id', cols: 'code, name, total_semesters' },
      { name: 'semesters', pk: 'id', fk: 'academic_year_id -> academic_years.id', cols: 'semester_number, name' },
      { name: 'sections', pk: 'id', fk: 'course_id, semester_id', cols: 'name, capacity, class_advisor' },
      { name: 'subjects', pk: 'id', fk: 'department_id, course_id, semester_id', cols: 'code, short_code, name, credits, room_allocation' },
    ],
  },
  {
    group: 'People, Attendance & Results',
    tables: [
      { name: 'students', pk: 'id', fk: 'user_id, department_id, course_id, semester_id, section_id', cols: 'student_uid (SRN), full_name, email' },
      { name: 'faculty', pk: 'id', fk: 'user_id, department_id', cols: 'employee_code, full_name, designation' },
      { name: 'subject_assignments', pk: 'id', fk: 'faculty_id, subject_id, section_id, academic_year_id', cols: 'UNIQUE(faculty, subject, section, year)' },
      { name: 'attendance', pk: 'id', fk: 'student_id, subject_id, section_id, faculty_id', cols: 'attendance_date, status, UNIQUE(student, subject, date)' },
      { name: 'examinations', pk: 'id', fk: 'academic_year_id, semester_id', cols: 'title, exam_type, status' },
      { name: 'examination_subjects', pk: 'id', fk: 'examination_id, subject_id', cols: 'exam_date, max_marks, passing_marks' },
      { name: 'results', pk: 'id', fk: 'examination_id, student_id, subject_id', cols: 'internal, external, assignment, practical, grade, result_status' },
    ],
  },
  {
    group: 'Software Testing & Defect Lifecycle',
    tables: [
      { name: 'test_plans', pk: 'id', fk: 'owner_id -> users.id', cols: 'plan_code, title, objective, scope, strategy' },
      { name: 'test_suites', pk: 'id', fk: 'test_plan_id -> test_plans.id', cols: 'suite_code, name, testing_type' },
      { name: 'test_cases', pk: 'id', fk: 'suite_id -> test_suites.id', cols: 'case_code, requirement_id, scenario, execution_status' },
      { name: 'test_executions', pk: 'id', fk: 'test_case_id, suite_id', cols: 'run_batch_id, execution_mode, status, duration_ms, coverage_pct' },
      { name: 'defects', pk: 'id', fk: 'test_case_id, test_execution_id', cols: 'defect_code, severity, priority, status' },
      { name: 'defect_comments', pk: 'id', fk: 'defect_id -> defects.id', cols: 'author_name, author_role, comment' },
      { name: 'qa_topics', pk: 'id', fk: '-', cols: 'category, topic_code, title, subtopic, description' },
    ],
  },
];

export function SoftwareTestingPage({ onNavigate }: { onNavigate: (page: NavPageId) => void }) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const canEdit = ['super_admin', 'tester', 'dept_admin'].includes(user?.roleSlug || '');

  const [tab, setTab] = useState<'methodologies' | 'rtm' | 'er' | 'docs'>('methodologies');
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [defects, setDefects] = useState<Defect[]>([]);
  const [testPlans, setTestPlans] = useState<TestPlanRow[]>([]);
  const [topics, setTopics] = useState<QaTopic[]>([]);

  // Topic / Subtopic Modal State (Create or Edit)
  const [topicModalOpen, setTopicModalOpen] = useState(false);
  const [editingTopic, setEditingTopic] = useState<QaTopic | null>(null);
  const [topicForm, setTopicForm] = useState({
    category: 'SRS_Topic' as 'Methodology' | 'SRS_Topic',
    topic_code: '',
    title: '',
    subtopic: '',
    description: '',
    sort_order: 1,
  });

  // Test Plan Edit Modal State
  const [editingPlan, setEditingPlan] = useState<TestPlanRow | null>(null);
  const [planForm, setPlanForm] = useState({
    plan_code: '',
    title: '',
    version: '1.0',
    objective: '',
    scope: '',
    strategy: '',
    environment: '',
    entry_criteria: '',
    exit_criteria: '',
    status: 'Active' as TestPlanRow['status'],
  });

  const loadAll = async () => {
    try {
      const [tc, df, tp, tq] = await Promise.all([
        apiClient.get<{ testCases: TestCase[] }>('/qa/test-cases'),
        apiClient.get<{ defects: Defect[] }>('/qa/defects'),
        apiClient.get<{ plans: TestPlanRow[] }>('/qa/test-plans'),
        apiClient.get<{ topics: QaTopic[] }>('/qa/topics'),
      ]);
      setTestCases(tc.testCases);
      setDefects(df.defects);
      setTestPlans(tp.plans);
      setTopics(tq.topics);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openCreateTopic = (category: 'Methodology' | 'SRS_Topic') => {
    setEditingTopic(null);
    const sameCat = topics.filter((t) => t.category === category);
    setTopicForm({
      category,
      topic_code: category === 'SRS_Topic' ? `SRS-${sameCat.length + 1}` : `METH-${sameCat.length + 1}`,
      title: '',
      subtopic: '',
      description: '',
      sort_order: sameCat.length + 1,
    });
    setTopicModalOpen(true);
  };

  const openEditTopic = (t: QaTopic) => {
    setEditingTopic(t);
    setTopicForm({
      category: t.category,
      topic_code: t.topic_code,
      title: t.title,
      subtopic: t.subtopic || '',
      description: t.description,
      sort_order: t.sort_order,
    });
    setTopicModalOpen(true);
  };

  const handleSaveTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingTopic) {
        await apiClient.put(`/qa/topics/${editingTopic.id}`, topicForm);
        addToast('success', `Updated topic "${topicForm.title}".`);
      } else {
        await apiClient.post('/qa/topics', topicForm);
        addToast('success', `Added topic "${topicForm.title}".`);
      }
      setTopicModalOpen(false);
      loadAll();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to save topic.');
    }
  };

  const handleDeleteTopic = async (t: QaTopic) => {
    try {
      await apiClient.delete(`/qa/topics/${t.id}`);
      addToast('success', `Deleted "${t.title}".`);
      loadAll();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to delete topic.');
    }
  };

  const openEditPlan = (tp: TestPlanRow) => {
    setEditingPlan(tp);
    setPlanForm({
      plan_code: tp.plan_code,
      title: tp.title,
      version: tp.version,
      objective: tp.objective,
      scope: tp.scope,
      strategy: tp.strategy,
      environment: tp.environment,
      entry_criteria: tp.entry_criteria,
      exit_criteria: tp.exit_criteria,
      status: tp.status || 'Active',
    });
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    try {
      await apiClient.put(`/qa/test-plans/${editingPlan.id}`, planForm);
      addToast('success', `Updated Test Plan ${planForm.plan_code}.`);
      setEditingPlan(null);
      loadAll();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to update test plan.');
    }
  };

  const exportRtmPdf = () => {
    exportTableToPdf({
      title: 'Requirement Traceability Matrix (RTM)',
      subtitle: 'Mapping Requirements to Test Scenarios, Test Cases, Execution Status, and Defects',
      columns: ['Req ID', 'Test Case', 'Type', 'Scenario', 'Status', 'Linked Defects'],
      rows: testCases.map((tc) => {
        const linked = defects.filter((d) => d.test_case_id === tc.id).map((d) => d.defect_code).join(', ') || 'None';
        return [tc.requirement_id, tc.case_code, tc.test_type, tc.scenario, tc.execution_status, linked];
      }),
      filename: 'Requirement_Traceability_Matrix.pdf',
    });
  };

  const methodologies = topics.filter((t) => t.category === 'Methodology');
  const srsTopics = topics.filter((t) => t.category === 'SRS_Topic');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Software Testing &amp; Quality Engineering Hub
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Editable testing methodologies, subtopics &amp; SRS · Live RTM · Relational ER Schema · Test Plan
          </p>
        </div>
        <div className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
          {([
            ['methodologies', 'Methodologies & Topics'],
            ['rtm', 'Traceability Matrix'],
            ['er', 'ER Schema'],
            ['docs', 'SRS & Test Docs'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
                tab === key ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'methodologies' && (
        <div className="space-y-4">
          {canEdit && (
            <div className="flex justify-end">
              <button
                onClick={() => openCreateTopic('Methodology')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Methodology Topic</span>
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {methodologies.map((m) => {
              const typeKey = m.title.replace(/\s*Testing$/i, '');
              const matching = testCases.filter((tc) => tc.test_type.toLowerCase() === typeKey.toLowerCase() || tc.test_type.toLowerCase() === m.topic_code.toLowerCase());
              const passed = matching.filter((tc) => tc.execution_status === 'Passed').length;
              const failed = matching.filter((tc) => tc.execution_status === 'Failed').length;
              return (
                <div
                  key={m.id}
                  className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{m.title}</h2>
                        {m.subtopic && (
                          <div className="text-[11px] font-medium text-blue-600 dark:text-blue-400 mt-0.5">
                            {m.subtopic}
                          </div>
                        )}
                      </div>
                      <span className="font-mono text-xs text-slate-500 shrink-0">
                        {matching.length} case(s)
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">{m.description}</p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                    <div className="font-mono text-slate-500">
                      <span className="text-emerald-600">{passed} Pass</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="text-red-600">{failed} Fail</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {canEdit && (
                        <>
                          <button
                            onClick={() => openEditTopic(m)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                            title="Edit topic and subtopic"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            onClick={() => handleDeleteTopic(m)}
                            className="p-1 rounded text-slate-400 hover:text-red-600"
                            aria-label={`Delete ${m.title}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        onClick={() =>
                          onNavigate(
                            ['Unit', 'Integration', 'Security', 'Performance', 'Regression'].includes(typeKey)
                              ? 'automation_testing'
                              : 'test_cases'
                          )
                        }
                        className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
                      >
                        Open Suite
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'rtm' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500">
              Live forward &amp; backward traceability between functional/non-functional requirements, test cases, and defects.
            </p>
            <button
              onClick={exportRtmPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export RTM PDF</span>
            </button>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                  <th className="py-3 px-4 font-medium">Requirement ID</th>
                  <th className="py-3 px-4 font-medium">Test Case</th>
                  <th className="py-3 px-4 font-medium">Type</th>
                  <th className="py-3 px-4 font-medium">Test Scenario</th>
                  <th className="py-3 px-4 font-medium">Execution Status</th>
                  <th className="py-3 px-4 font-medium">Linked Defects</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {testCases.map((tc) => {
                  const linkedDefects = defects.filter((d) => d.test_case_id === tc.id);
                  return (
                    <tr key={tc.id}>
                      <td className="py-2.5 px-4 font-mono font-semibold text-blue-700 dark:text-blue-400">{tc.requirement_id}</td>
                      <td className="py-2.5 px-4 font-mono font-semibold">{tc.case_code}</td>
                      <td className="py-2.5 px-4">{tc.test_type}</td>
                      <td className="py-2.5 px-4">{tc.scenario}</td>
                      <td className="py-2.5 px-4"><StatusIndicator status={tc.execution_status} /></td>
                      <td className="py-2.5 px-4 font-mono">
                        {linkedDefects.length > 0 ? linkedDefects.map((d) => `${d.defect_code} (${d.status})`).join(', ') : '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'er' && (
        <div className="space-y-6">
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <h2 className="text-sm font-semibold mb-1">Normalized 24-Table Relational Schema &amp; ER Architecture</h2>
            <p className="text-xs text-slate-500">
              Enforces primary keys, foreign key constraints (ON DELETE CASCADE/RESTRICT), composite unique indexes, and ACID transactions.
            </p>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {ER_GROUPS.map((grp) => (
              <div key={grp.group} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2">
                  {grp.group} ({grp.tables.length} tables)
                </h3>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {grp.tables.map((t) => (
                    <div key={t.name} className="py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">{t.name}</span>
                        <span className="font-mono text-[11px] text-slate-500">PK: {t.pk}</span>
                      </div>
                      <div className="text-slate-600 dark:text-slate-400 mt-0.5 font-mono text-[11px]">
                        FK: {t.fk}
                      </div>
                      <div className="text-slate-500 mt-0.5 text-[11px]">Columns: {t.cols}</div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'docs' && (
        <div className="space-y-6">
          {testPlans.map((tp) => (
            <div key={tp.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-xs">
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">{tp.title}</h2>
                  <p className="text-slate-500 mt-0.5 font-mono">{tp.plan_code} · Version {tp.version} · {tp.status}</p>
                </div>
                {canEdit && (
                  <button
                    onClick={() => openEditPlan(tp)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit Test Plan</span>
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 leading-relaxed">
                <div><span className="font-semibold block mb-1">Objective</span>{tp.objective}</div>
                <div><span className="font-semibold block mb-1">Scope</span>{tp.scope}</div>
                <div><span className="font-semibold block mb-1">Test Strategy</span>{tp.strategy}</div>
                <div><span className="font-semibold block mb-1">Test Environment</span>{tp.environment}</div>
                <div><span className="font-semibold block mb-1">Entry Criteria</span>{tp.entry_criteria}</div>
                <div><span className="font-semibold block mb-1">Exit Criteria</span>{tp.exit_criteria}</div>
              </div>
            </div>
          ))}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-xs leading-relaxed">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Software Requirements Specification (SRS) — Topics &amp; Subtopics
              </h2>
              {canEdit && (
                <button
                  onClick={() => openCreateTopic('SRS_Topic')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add SRS Topic / Subtopic</span>
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {srsTopics.map((topic) => (
                <div key={topic.id} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                        {topic.topic_code}
                      </span>
                      <h3 className="font-semibold text-slate-900 dark:text-white text-sm">{topic.title}</h3>
                      {topic.subtopic && (
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Subtopics: {topic.subtopic}
                        </div>
                      )}
                    </div>
                    {canEdit && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => openEditTopic(topic)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Edit topic & subtopics"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          onClick={() => handleDeleteTopic(topic)}
                          className="p-1 rounded text-slate-400 hover:text-red-600"
                          aria-label={`Delete ${topic.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">{topic.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Edit / Create Topic & Subtopic Modal */}
      <Modal
        open={topicModalOpen}
        title={editingTopic ? `Edit Topic — ${editingTopic.title}` : 'Add Topic & Subtopics'}
        onClose={() => setTopicModalOpen(false)}
      >
        <form onSubmit={handleSaveTopic} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Category</label>
              <select
                value={topicForm.category}
                onChange={(e) => setTopicForm({ ...topicForm, category: e.target.value as 'Methodology' | 'SRS_Topic' })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="Methodology">Methodology</option>
                <option value="SRS_Topic">SRS Topic</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Topic Code</label>
              <input
                required
                value={topicForm.topic_code}
                onChange={(e) => setTopicForm({ ...topicForm, topic_code: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Sort Order</label>
              <input
                type="number"
                min={0}
                value={topicForm.sort_order}
                onChange={(e) => setTopicForm({ ...topicForm, sort_order: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Topic Title</label>
            <input
              required
              value={topicForm.title}
              onChange={(e) => setTopicForm({ ...topicForm, title: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Subtopics</label>
            <input
              value={topicForm.subtopic}
              onChange={(e) => setTopicForm({ ...topicForm, subtopic: e.target.value })}
              placeholder="e.g. Equivalence Partitioning, Boundary Value Analysis, SGPA"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Description / Specification</label>
            <textarea
              rows={3}
              required
              value={topicForm.description}
              onChange={(e) => setTopicForm({ ...topicForm, description: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTopicModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">
              {editingTopic ? 'Save Changes' : 'Create Topic'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Test Plan Modal */}
      <Modal
        open={Boolean(editingPlan)}
        title={editingPlan ? `Edit Test Plan — ${editingPlan.plan_code}` : 'Edit Test Plan'}
        onClose={() => setEditingPlan(null)}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSavePlan} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Plan Code</label>
              <input required value={planForm.plan_code} onChange={(e) => setPlanForm({ ...planForm, plan_code: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">Version</label>
              <input required value={planForm.version} onChange={(e) => setPlanForm({ ...planForm, version: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">Status</label>
              <select value={planForm.status} onChange={(e) => setPlanForm({ ...planForm, status: e.target.value as TestPlanRow['status'] })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="Draft">Draft</option>
                <option value="Active">Active</option>
                <option value="Approved">Approved</option>
                <option value="Archived">Archived</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Title</label>
            <input required value={planForm.title} onChange={(e) => setPlanForm({ ...planForm, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Objective</label>
              <textarea rows={2} required value={planForm.objective} onChange={(e) => setPlanForm({ ...planForm, objective: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Scope</label>
              <textarea rows={2} required value={planForm.scope} onChange={(e) => setPlanForm({ ...planForm, scope: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Strategy</label>
              <textarea rows={2} required value={planForm.strategy} onChange={(e) => setPlanForm({ ...planForm, strategy: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Environment</label>
              <textarea rows={2} required value={planForm.environment} onChange={(e) => setPlanForm({ ...planForm, environment: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Entry Criteria</label>
              <textarea rows={2} required value={planForm.entry_criteria} onChange={(e) => setPlanForm({ ...planForm, entry_criteria: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Exit Criteria</label>
              <textarea rows={2} required value={planForm.exit_criteria} onChange={(e) => setPlanForm({ ...planForm, exit_criteria: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditingPlan(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium">Save Test Plan</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
