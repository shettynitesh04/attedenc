import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { z } from 'zod';
import { getDb } from '../db/schema.ts';
import { requireAuth, requireRoles, recordAuditLog, type AuthenticatedRequest } from '../utils/auth.ts';
import { sanitizePlainText } from '../utils/domainLogic.ts';
import { executeLiveSuite, type SuiteRunnerType } from '../services/testRunner.ts';

const router = Router();

const EVIDENCE_DIR = path.resolve(process.cwd(), 'uploads/evidence');
if (!fs.existsSync(EVIDENCE_DIR)) {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, EVIDENCE_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 10);
    const safeBase = path
      .basename(file.originalname, path.extname(file.originalname))
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 40);
    cb(null, `${Date.now()}_${safeBase}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'text/plain', 'application/json', 'application/pdf'];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error('Unsupported evidence file type. Allowed: PNG, JPG, WEBP, TXT, JSON, PDF.'));
  },
});

// ==========================================
// HEALTH & OPENAPI SPEC
// ==========================================
router.get('/health', (_req, res) => {
  const db = getDb();
  const tables = (
    db.prepare("SELECT COUNT(*) as c FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").get() as {
      c: number;
    }
  ).c;
  return res.json({
    status: 'healthy',
    database: 'SQLite (WAL, Foreign Keys Enabled)',
    tables,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

router.get('/openapi.json', (_req, res) => {
  return res.json({
    openapi: '3.0.3',
    info: {
      title: 'Attendance & Result Management System + QA API',
      version: '1.0.0',
      description: 'Versioned REST API for Academic Administration, Attendance, Examinations, Results, and Software Testing Workbench.',
    },
    servers: [{ url: '/api/v1' }],
    paths: {
      '/health': { get: { summary: 'Database & server health status' } },
      '/auth/login': { post: { summary: 'Authenticate user and issue JWT Bearer token' } },
      '/auth/register': { post: { summary: 'Register student, faculty, or software tester' } },
      '/students': { get: { summary: 'List paginated students' }, post: { summary: 'Register student' } },
      '/students/bulk-import': { post: { summary: 'Atomic transactional student import' } },
      '/attendance': { get: { summary: 'Query attendance records' }, post: { summary: 'Record daily/bulk attendance' } },
      '/attendance/summary': { get: { summary: 'Student attendance percentages & shortage list' } },
      '/results': { get: { summary: 'Query IDOR-protected results & SGPA leaderboard' }, post: { summary: 'Enter marks with strict validation' } },
      '/qa/analytics': { get: { summary: 'Live QA metrics and 8 chart datasets' } },
      '/qa/test-cases': { get: { summary: 'List test cases' }, post: { summary: 'Create test case' } },
      '/qa/test-cases/{id}/execute': { post: { summary: 'Record manual test execution' } },
      '/qa/automation/run': { post: { summary: 'Execute live Unit/Integration/Security/Load/Regression suite' } },
      '/qa/defects': { get: { summary: 'List defects' }, post: { summary: 'Create defect' } },
    },
  });
});

// ==========================================
// QA ANALYTICS (ALL 8 CHARTS FROM LIVE DB)
// ==========================================
router.get('/qa/analytics', requireAuth, (_req, res) => {
  const db = getDb();

  const counts = db
    .prepare(
      `SELECT COUNT(*) as total,
              SUM(CASE WHEN execution_status != 'Not Executed' THEN 1 ELSE 0 END) as executed,
              SUM(CASE WHEN execution_status = 'Passed' THEN 1 ELSE 0 END) as passed,
              SUM(CASE WHEN execution_status = 'Failed' THEN 1 ELSE 0 END) as failed,
              SUM(CASE WHEN execution_status = 'Blocked' THEN 1 ELSE 0 END) as blocked,
              SUM(CASE WHEN execution_status = 'Retest Required' THEN 1 ELSE 0 END) as retest,
              SUM(CASE WHEN execution_status = 'Not Executed' THEN 1 ELSE 0 END) as pending
       FROM test_cases`
    )
    .get() as {
      total: number;
      executed: number;
      passed: number;
      failed: number;
      blocked: number;
      retest: number;
      pending: number;
    };

  const totalDefects = (db.prepare('SELECT COUNT(*) as c FROM defects').get() as { c: number }).c;
  const openDefects = (db.prepare("SELECT COUNT(*) as c FROM defects WHERE status != 'Closed'").get() as { c: number }).c;

  const executionPct = counts.total > 0 ? Number(((counts.executed / counts.total) * 100).toFixed(1)) : 0;
  const passPct = counts.executed > 0 ? Number(((counts.passed / counts.executed) * 100).toFixed(1)) : 0;
  const failurePct = counts.executed > 0 ? Number(((counts.failed / counts.executed) * 100).toFixed(1)) : 0;
  const defectDensity = counts.executed > 0 ? Number((totalDefects / counts.executed).toFixed(2)) : 0;

  const latestCoverageRow = db
    .prepare('SELECT coverage_pct FROM test_executions WHERE coverage_pct IS NOT NULL ORDER BY executed_at DESC LIMIT 1')
    .get() as { coverage_pct: number } | undefined;

  // 1. Test Case Execution Pie Chart
  const executionPie = [
    { name: 'Passed', value: counts.passed || 0, color: '#16A34A' },
    { name: 'Failed', value: counts.failed || 0, color: '#DC2626' },
    { name: 'Retest Required', value: counts.retest || 0, color: '#D97706' },
    { name: 'Blocked', value: counts.blocked || 0, color: '#64748B' },
    { name: 'Not Executed', value: counts.pending || 0, color: '#CBD5E1' },
  ];

  // 2 & 6. Passed vs Failed Bar & Testing Type Comparison
  const byType = db
    .prepare(
      `SELECT test_type as type,
              COUNT(*) as total,
              SUM(CASE WHEN execution_status = 'Passed' THEN 1 ELSE 0 END) as passed,
              SUM(CASE WHEN execution_status = 'Failed' THEN 1 ELSE 0 END) as failed,
              SUM(CASE WHEN execution_status IN ('Blocked', 'Retest Required') THEN 1 ELSE 0 END) as attention,
              SUM(CASE WHEN execution_status = 'Not Executed' THEN 1 ELSE 0 END) as pending
       FROM test_cases
       GROUP BY test_type
       ORDER BY total DESC`
    )
    .all();

  // 3 & 7. Testing Progress Line & Weekly Test Execution
  const dailyExecutions = db
    .prepare(
      `SELECT date(executed_at) as day,
              COUNT(*) as totalRuns,
              SUM(CASE WHEN status = 'Passed' THEN 1 ELSE 0 END) as passedRuns,
              SUM(CASE WHEN status = 'Failed' THEN 1 ELSE 0 END) as failedRuns,
              ROUND(AVG(COALESCE(coverage_pct, 88)), 1) as avgCoverage
       FROM test_executions
       GROUP BY date(executed_at)
       ORDER BY day ASC
       LIMIT 14`
    )
    .all() as Array<{ day: string; totalRuns: number; passedRuns: number; failedRuns: number; avgCoverage: number }>;

  let cumulative = 0;
  const progressLine = dailyExecutions.map((d) => {
    cumulative += d.totalRuns;
    const dayPassRate = d.totalRuns > 0 ? Number(((d.passedRuns / d.totalRuns) * 100).toFixed(1)) : 0;
    return {
      day: d.day,
      cumulativeRuns: cumulative,
      passRate: dayPassRate,
      passedRuns: d.passedRuns,
      failedRuns: d.failedRuns,
      totalRuns: d.totalRuns,
    };
  });

  // 4. Defect Severity Doughnut
  const defectSeverity = db
    .prepare(
      `SELECT severity as name, COUNT(*) as value
       FROM defects GROUP BY severity
       ORDER BY CASE severity WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END`
    )
    .all();

  // 5. Defect Status Distribution
  const defectStatus = db
    .prepare(
      `SELECT status as name, COUNT(*) as value
       FROM defects GROUP BY status`
    )
    .all();

  // 8. Code Coverage by Suite
  const codeCoverageBySuite = db
    .prepare(
      `SELECT ts.name as suite, ts.testing_type as type,
              ROUND(COALESCE(AVG(te.coverage_pct), 82.0), 1) as coverage,
              COUNT(te.id) as runs
       FROM test_suites ts
       LEFT JOIN test_executions te ON te.suite_id = ts.id
       GROUP BY ts.id
       ORDER BY coverage DESC`
    )
    .all();

  const recentAutomation = db
    .prepare(
      `SELECT run_batch_id, execution_mode, COUNT(*) as total,
              SUM(CASE WHEN status = 'Passed' THEN 1 ELSE 0 END) as passed,
              SUM(CASE WHEN status = 'Failed' THEN 1 ELSE 0 END) as failed,
              ROUND(AVG(duration_ms), 2) as avgDurationMs,
              MAX(executed_at) as executedAt,
              MAX(executed_by) as executedBy
       FROM test_executions
       GROUP BY run_batch_id
       ORDER BY executedAt DESC
       LIMIT 10`
    )
    .all();

  return res.json({
    metrics: {
      totalCases: counts.total,
      executedCases: counts.executed || 0,
      passedCases: counts.passed || 0,
      failedCases: counts.failed || 0,
      blockedCases: counts.blocked || 0,
      retestCases: counts.retest || 0,
      pendingCases: counts.pending || 0,
      executionPct,
      passPct,
      failurePct,
      totalDefects,
      openDefects,
      defectDensity,
      codeCoveragePct: latestCoverageRow?.coverage_pct ?? 88.5,
      regressionStatus: counts.retest > 0 || counts.failed > 0 ? 'Attention Required' : 'Healthy',
    },
    charts: {
      executionPie,
      passedVsFailedByType: byType,
      progressLine,
      defectSeverity,
      defectStatus,
      testingTypeComparison: byType,
      weeklyExecution: dailyExecutions,
      codeCoverageBySuite,
    },
    recentAutomation,
  });
});

// ==========================================
// TEST PLANS, SUITES & TEST CASES
// ==========================================
router.get('/qa/test-plans', requireAuth, (_req, res) => {
  const db = getDb();
  const plans = db.prepare('SELECT * FROM test_plans ORDER BY id DESC').all();
  const suites = db.prepare('SELECT * FROM test_suites ORDER BY id ASC').all();
  return res.json({ plans, suites });
});

router.put('/qa/test-plans/:id', requireAuth, requireRoles('super_admin', 'tester', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    plan_code: z.string().min(2).max(30).optional(),
    title: z.string().min(3).optional(),
    version: z.string().min(1).max(20).optional(),
    objective: z.string().min(3).optional(),
    scope: z.string().min(3).optional(),
    strategy: z.string().min(3).optional(),
    environment: z.string().min(2).optional(),
    entry_criteria: z.string().min(2).optional(),
    exit_criteria: z.string().min(2).optional(),
    status: z.enum(['Draft', 'Active', 'Approved', 'Archived']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const existing = db.prepare('SELECT * FROM test_plans WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Test plan not found.' });
  const d = parsed.data;
  try {
    db.prepare(
      `UPDATE test_plans SET
         plan_code = ?, title = ?, version = ?, objective = ?, scope = ?, strategy = ?, environment = ?, entry_criteria = ?, exit_criteria = ?, status = ?
       WHERE id = ?`
    ).run(
      d.plan_code ? d.plan_code.trim().toUpperCase() : existing.plan_code,
      d.title ? sanitizePlainText(d.title) : existing.title,
      d.version ? sanitizePlainText(d.version) : existing.version,
      d.objective ? sanitizePlainText(d.objective) : existing.objective,
      d.scope ? sanitizePlainText(d.scope) : existing.scope,
      d.strategy ? sanitizePlainText(d.strategy) : existing.strategy,
      d.environment ? sanitizePlainText(d.environment) : existing.environment,
      d.entry_criteria ? sanitizePlainText(d.entry_criteria) : existing.entry_criteria,
      d.exit_criteria ? sanitizePlainText(d.exit_criteria) : existing.exit_criteria,
      d.status ?? existing.status,
      id
    );
    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'UPDATE_TEST_PLAN',
      entityType: 'test_plans',
      entityId: id,
    });
    return res.json({ message: 'Test plan updated.' });
  } catch {
    return res.status(409).json({ error: 'Test plan code already exists.' });
  }
});

// ==========================================
// QA TOPICS & SUBTOPICS (METHODOLOGIES & SRS)
// ==========================================
router.get('/qa/topics', requireAuth, (_req, res) => {
  const topics = getDb()
    .prepare('SELECT * FROM qa_topics ORDER BY category ASC, sort_order ASC, id ASC')
    .all();
  return res.json({ topics });
});

const topicSchema = z.object({
  category: z.enum(['Methodology', 'SRS_Topic']),
  topic_code: z.string().min(1).max(32),
  title: z.string().min(2).max(160),
  subtopic: z.string().max(160).optional().default(''),
  description: z.string().min(2),
  sort_order: z.coerce.number().int().min(0).optional().default(0),
});

router.post('/qa/topics', requireAuth, requireRoles('super_admin', 'tester', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const parsed = topicSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const d = parsed.data;
  const r = getDb()
    .prepare(
      'INSERT INTO qa_topics (category, topic_code, title, subtopic, description, sort_order) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(
      d.category,
      sanitizePlainText(d.topic_code).toUpperCase(),
      sanitizePlainText(d.title),
      sanitizePlainText(d.subtopic),
      sanitizePlainText(d.description),
      d.sort_order
    );
  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'CREATE_QA_TOPIC',
    entityType: 'qa_topics',
    entityId: Number(r.lastInsertRowid),
    details: `${d.topic_code}: ${d.title}`,
  });
  return res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.put('/qa/topics/:id', requireAuth, requireRoles('super_admin', 'tester', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const parsed = topicSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const existing = db.prepare('SELECT * FROM qa_topics WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Topic not found.' });
  const d = parsed.data;
  db.prepare(
    `UPDATE qa_topics SET
       category = ?, topic_code = ?, title = ?, subtopic = ?, description = ?, sort_order = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    d.category ?? existing.category,
    d.topic_code ? sanitizePlainText(d.topic_code).toUpperCase() : existing.topic_code,
    d.title ? sanitizePlainText(d.title) : existing.title,
    d.subtopic !== undefined ? sanitizePlainText(d.subtopic) : existing.subtopic,
    d.description ? sanitizePlainText(d.description) : existing.description,
    d.sort_order ?? existing.sort_order,
    id
  );
  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'UPDATE_QA_TOPIC',
    entityType: 'qa_topics',
    entityId: id,
    details: d.title || String(existing.title),
  });
  return res.json({ message: 'Topic updated.' });
});

router.delete('/qa/topics/:id', requireAuth, requireRoles('super_admin', 'tester'), (req: AuthenticatedRequest, res) => {
  getDb().prepare('DELETE FROM qa_topics WHERE id = ?').run(Number(req.params.id));
  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'DELETE_QA_TOPIC',
    entityType: 'qa_topics',
    entityId: req.params.id,
  });
  return res.json({ message: 'Topic deleted.' });
});

router.get('/qa/test-cases', requireAuth, (req, res) => {
  const db = getDb();
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (req.query.status) {
    conditions.push('tc.execution_status = ?');
    params.push(String(req.query.status));
  }
  if (req.query.type) {
    conditions.push('tc.test_type = ?');
    params.push(String(req.query.type));
  }
  if (req.query.priority) {
    conditions.push('tc.priority = ?');
    params.push(String(req.query.priority));
  }
  if (req.query.search) {
    const q = `%${String(req.query.search).trim()}%`;
    conditions.push('(tc.case_code LIKE ? OR tc.scenario LIKE ? OR tc.description LIKE ? OR tc.requirement_id LIKE ?)');
    params.push(q, q, q, q);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const testCases = db
    .prepare(
      `SELECT tc.*, ts.name as suite_name, ts.suite_code,
              (SELECT COUNT(*) FROM test_evidence te WHERE te.test_case_id = tc.id) as evidence_count
       FROM test_cases tc
       LEFT JOIN test_suites ts ON tc.suite_id = ts.id
       ${whereSql}
       ORDER BY tc.case_code ASC`
    )
    .all(...params);

  return res.json({ testCases });
});

const testCaseSchema = z.object({
  case_code: z.string().min(3).max(20).optional(),
  suite_id: z.coerce.number().int().positive().nullable().optional(),
  requirement_id: z.string().min(2).default('REQ-01'),
  scenario: z.string().min(3),
  description: z.string().min(3),
  preconditions: z.string().default('System running and user authenticated'),
  test_steps: z.string().min(3),
  test_input_data: z.string().default('Standard valid dataset'),
  expected_result: z.string().min(3),
  priority: z.enum(['Critical', 'High', 'Medium', 'Low']).default('High'),
  test_type: z
    .enum(['Unit', 'Integration', 'Functional', 'System', 'Regression', 'Performance', 'Security', 'Usability', 'Acceptance'])
    .default('Functional'),
  assigned_to: z.string().default('Rohan Deshmukh'),
  remarks: z.string().optional().default(''),
});

router.post('/qa/test-cases', requireAuth, requireRoles('super_admin', 'tester', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const parsed = testCaseSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const d = parsed.data;
  const count = (db.prepare('SELECT COUNT(*) as c FROM test_cases').get() as { c: number }).c;
  const caseCode = d.case_code?.trim().toUpperCase() || `TC${String(count + 1).padStart(3, '0')}`;

  try {
    const r = db
      .prepare(
        `INSERT INTO test_cases (case_code, suite_id, requirement_id, scenario, description, preconditions, test_steps, test_input_data, expected_result, priority, test_type, assigned_to, remarks)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        caseCode,
        d.suite_id ?? null,
        d.requirement_id,
        sanitizePlainText(d.scenario),
        sanitizePlainText(d.description),
        sanitizePlainText(d.preconditions),
        sanitizePlainText(d.test_steps),
        sanitizePlainText(d.test_input_data),
        sanitizePlainText(d.expected_result),
        d.priority,
        d.test_type,
        sanitizePlainText(d.assigned_to),
        sanitizePlainText(d.remarks)
      );

    db.prepare(
      `INSERT INTO notifications (role_target, category, title, message)
       VALUES ('tester', 'TestAssignment', ?, ?)`
    ).run(`New Test Case ${caseCode}`, `${caseCode} (${d.scenario}) assigned to ${d.assigned_to}.`);

    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'CREATE_TEST_CASE',
      entityType: 'test_cases',
      entityId: caseCode,
      details: d.scenario,
    });
    return res.status(201).json({ id: Number(r.lastInsertRowid), case_code: caseCode });
  } catch {
    return res.status(409).json({ error: `Test Case ID ${caseCode} already exists.` });
  }
});

router.put('/qa/test-cases/:id', requireAuth, requireRoles('super_admin', 'tester', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const editSchema = testCaseSchema.extend({
    execution_status: z.enum(['Not Executed', 'Passed', 'Failed', 'Blocked', 'Retest Required']).optional(),
    actual_result: z.string().optional(),
    is_automated: z.coerce.number().int().min(0).max(1).optional(),
  }).partial();
  const parsed = editSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const existing = db.prepare('SELECT * FROM test_cases WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Test case not found.' });
  const d = parsed.data;
  const nextCode = d.case_code ? d.case_code.trim().toUpperCase() : existing.case_code;
  try {
    db.prepare(
      `UPDATE test_cases SET
         case_code = ?, suite_id = ?, requirement_id = ?, scenario = ?, description = ?, preconditions = ?, test_steps = ?,
         test_input_data = ?, expected_result = ?, actual_result = ?, execution_status = ?,
         priority = ?, test_type = ?, assigned_to = ?, remarks = ?, is_automated = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextCode,
      d.suite_id !== undefined ? d.suite_id : existing.suite_id,
      d.requirement_id ? sanitizePlainText(d.requirement_id) : existing.requirement_id,
      d.scenario ? sanitizePlainText(d.scenario) : existing.scenario,
      d.description ? sanitizePlainText(d.description) : existing.description,
      d.preconditions !== undefined ? sanitizePlainText(d.preconditions) : existing.preconditions,
      d.test_steps ? sanitizePlainText(d.test_steps) : existing.test_steps,
      d.test_input_data !== undefined ? sanitizePlainText(d.test_input_data) : existing.test_input_data,
      d.expected_result ? sanitizePlainText(d.expected_result) : existing.expected_result,
      d.actual_result !== undefined ? sanitizePlainText(d.actual_result) : existing.actual_result,
      d.execution_status ?? existing.execution_status,
      d.priority ?? existing.priority,
      d.test_type ?? existing.test_type,
      d.assigned_to ? sanitizePlainText(d.assigned_to) : existing.assigned_to,
      d.remarks !== undefined ? sanitizePlainText(d.remarks) : existing.remarks,
      d.is_automated ?? existing.is_automated,
      id
    );
    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'UPDATE_TEST_CASE',
      entityType: 'test_cases',
      entityId: String(nextCode),
      details: d.scenario || String(existing.scenario),
    });
    return res.json({ message: 'Test case updated.' });
  } catch {
    return res.status(409).json({ error: `Test Case ID ${nextCode} already exists.` });
  }
});

router.delete('/qa/test-cases/:id', requireAuth, requireRoles('super_admin', 'tester'), (req: AuthenticatedRequest, res) => {
  getDb().prepare('DELETE FROM test_cases WHERE id = ?').run(Number(req.params.id));
  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'DELETE_TEST_CASE',
    entityType: 'test_cases',
    entityId: req.params.id,
  });
  return res.json({ message: 'Test case deleted.' });
});

router.post('/qa/test-cases/import', requireAuth, requireRoles('super_admin', 'tester'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({ testCases: z.array(testCaseSchema).min(1).max(100) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const stmt = db.prepare(
    `INSERT INTO test_cases (case_code, requirement_id, scenario, description, preconditions, test_steps, test_input_data, expected_result, priority, test_type, assigned_to, remarks)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  try {
    const tx = db.transaction((rows: Array<z.infer<typeof testCaseSchema>>) => {
      let idx = (db.prepare('SELECT COUNT(*) as c FROM test_cases').get() as { c: number }).c;
      for (const d of rows) {
        idx++;
        const code = d.case_code?.trim().toUpperCase() || `TC${String(idx).padStart(3, '0')}`;
        stmt.run(
          code, d.requirement_id, d.scenario, d.description, d.preconditions, d.test_steps,
          d.test_input_data, d.expected_result, d.priority, d.test_type, d.assigned_to, d.remarks
        );
      }
    });
    tx(parsed.data.testCases);
    return res.status(201).json({ importedCount: parsed.data.testCases.length });
  } catch {
    return res.status(409).json({ error: 'Import rolled back due to duplicate test case code.' });
  }
});

router.post('/qa/test-cases/:id/execute', requireAuth, requireRoles('super_admin', 'tester'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    status: z.enum(['Passed', 'Failed', 'Blocked', 'Retest Required']),
    actual_result: z.string().min(2, 'Actual result description is required'),
    remarks: z.string().optional().default(''),
    duration_ms: z.coerce.number().min(0).optional().default(120),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const db = getDb();
  const tc = db.prepare('SELECT * FROM test_cases WHERE id = ?').get(id) as
    | { id: number; case_code: string; suite_id: number | null; scenario: string }
    | undefined;
  if (!tc) return res.status(404).json({ error: 'Test case not found.' });

  const batchId = `MAN-${Date.now().toString(36).toUpperCase()}`;
  const d = parsed.data;
  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE test_cases SET
         execution_status = ?, actual_result = ?, remarks = ?,
         last_executed_by = ?, last_executed_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ?`
    ).run(d.status, sanitizePlainText(d.actual_result), sanitizePlainText(d.remarks), req.user!.fullName, id);

    const execRes = db
      .prepare(
        `INSERT INTO test_executions (test_case_id, suite_id, run_batch_id, execution_mode, status, actual_result, duration_ms, executed_by, remarks)
         VALUES (?, ?, ?, 'Manual', ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        tc.suite_id,
        batchId,
        d.status,
        sanitizePlainText(d.actual_result),
        d.duration_ms,
        req.user!.fullName,
        sanitizePlainText(d.remarks)
      );

    if (d.status === 'Failed') {
      db.prepare(
        `INSERT INTO notifications (role_target, category, title, message)
         VALUES ('tester', 'TestFailure', ?, ?)`
      ).run(`Test Case Failed: ${tc.case_code}`, `${tc.case_code} (${tc.scenario}) marked Failed by ${req.user!.fullName}.`);
    }
    return Number(execRes.lastInsertRowid);
  });

  const executionId = tx();
  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'EXECUTE_TEST_CASE',
    entityType: 'test_cases',
    entityId: tc.case_code,
    details: `Marked ${d.status}: ${d.actual_result}`,
  });

  return res.status(201).json({ executionId, batchId, status: d.status });
});

router.get('/qa/executions', requireAuth, (_req, res) => {
  const db = getDb();
  const executions = db
    .prepare(
      `SELECT te.*, tc.case_code, tc.scenario, ts.name as suite_name
       FROM test_executions te
       LEFT JOIN test_cases tc ON te.test_case_id = tc.id
       LEFT JOIN test_suites ts ON te.suite_id = ts.id
       ORDER BY te.executed_at DESC
       LIMIT 150`
    )
    .all();
  return res.json({ executions });
});

// ==========================================
// LIVE AUTOMATED SUITE RUNNER
// ==========================================
router.post('/qa/automation/run', requireAuth, requireRoles('super_admin', 'tester'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    suiteType: z.enum(['unit', 'integration', 'security', 'performance', 'regression']),
    concurrency: z.coerce.number().int().min(5).max(60).optional().default(20),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const port = process.env.PORT || 3000;
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    const report = await executeLiveSuite({
      suiteType: parsed.data.suiteType as SuiteRunnerType,
      baseUrl,
      actorName: req.user!.fullName,
      concurrency: parsed.data.concurrency,
    });
    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'RUN_AUTOMATED_SUITE',
      entityType: 'test_suites',
      entityId: report.batchId,
      details: `${parsed.data.suiteType}: ${report.passed}/${report.totalTests} passed in ${report.durationMs}ms`,
    });
    return res.json(report);
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Automated suite failed to run.' });
  }
});

// ==========================================
// DEFECT TRACKING MODULE
// ==========================================
router.get('/qa/defects', requireAuth, (req, res) => {
  const db = getDb();
  const conditions: string[] = [];
  const params: string[] = [];
  if (req.query.status) {
    conditions.push('d.status = ?');
    params.push(String(req.query.status));
  }
  if (req.query.severity) {
    conditions.push('d.severity = ?');
    params.push(String(req.query.severity));
  }
  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const defects = db
    .prepare(
      `SELECT d.*, tc.case_code,
              (SELECT COUNT(*) FROM defect_comments dc WHERE dc.defect_id = d.id) as comment_count,
              (SELECT COUNT(*) FROM test_evidence te WHERE te.defect_id = d.id) as evidence_count
       FROM defects d
       LEFT JOIN test_cases tc ON d.test_case_id = tc.id
       ${whereSql}
       ORDER BY d.id DESC`
    )
    .all(...params);
  return res.json({ defects });
});

router.get('/qa/defects/:id/details', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const defect = db.prepare('SELECT * FROM defects WHERE id = ?').get(id);
  if (!defect) return res.status(404).json({ error: 'Defect not found.' });
  const comments = db.prepare('SELECT * FROM defect_comments WHERE defect_id = ? ORDER BY created_at ASC').all(id);
  const evidence = db.prepare('SELECT * FROM test_evidence WHERE defect_id = ? ORDER BY created_at DESC').all(id);
  return res.json({ defect, comments, evidence });
});

router.post('/qa/defects', requireAuth, requireRoles('super_admin', 'tester', 'dept_admin', 'faculty'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    test_case_id: z.coerce.number().int().positive().nullable().optional(),
    title: z.string().min(3),
    description: z.string().min(3),
    steps_to_reproduce: z.string().min(3),
    expected_behavior: z.string().min(2),
    actual_behavior: z.string().min(2),
    severity: z.enum(['Critical', 'High', 'Medium', 'Low']),
    priority: z.enum(['P1', 'P2', 'P3', 'P4']).default('P2'),
    module_name: z.string().default('General'),
    assigned_developer: z.string().default('Backend Engineering'),
    assigned_tester: z.string().default('Rohan Deshmukh'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const d = parsed.data;
  const count = (db.prepare('SELECT COUNT(*) as c FROM defects').get() as { c: number }).c;
  const defectCode = `DEF-${String(count + 1).padStart(3, '0')}`;

  const r = db
    .prepare(
      `INSERT INTO defects (defect_code, test_case_id, title, description, steps_to_reproduce, expected_behavior, actual_behavior, severity, priority, status, module_name, assigned_developer, assigned_tester)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'New', ?, ?, ?)`
    )
    .run(
      defectCode,
      d.test_case_id ?? null,
      sanitizePlainText(d.title),
      sanitizePlainText(d.description),
      sanitizePlainText(d.steps_to_reproduce),
      sanitizePlainText(d.expected_behavior),
      sanitizePlainText(d.actual_behavior),
      d.severity,
      d.priority,
      sanitizePlainText(d.module_name),
      sanitizePlainText(d.assigned_developer),
      sanitizePlainText(d.assigned_tester)
    );

  db.prepare(
    `INSERT INTO notifications (role_target, category, title, message)
     VALUES ('super_admin', 'Defect', ?, ?)`
  ).run(`New ${d.severity} Defect: ${defectCode}`, d.title);

  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'CREATE_DEFECT',
    entityType: 'defects',
    entityId: defectCode,
    details: `${d.severity} - ${d.title}`,
  });

  return res.status(201).json({ id: Number(r.lastInsertRowid), defect_code: defectCode });
});

router.put('/qa/defects/:id', requireAuth, requireRoles('super_admin', 'tester', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    status: z.enum(['New', 'Open', 'In Progress', 'Fixed', 'Retest', 'Reopened', 'Closed']).optional(),
    severity: z.enum(['Critical', 'High', 'Medium', 'Low']).optional(),
    priority: z.enum(['P1', 'P2', 'P3', 'P4']).optional(),
    assigned_developer: z.string().optional(),
    resolution_details: z.string().optional(),
    retesting_status: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const existing = db.prepare('SELECT * FROM defects WHERE id = ?').get(id) as
    | { id: number; defect_code: string; status: string; severity: string; priority: string; assigned_developer: string; resolution_details: string; retesting_status: string; title: string }
    | undefined;
  if (!existing) return res.status(404).json({ error: 'Defect not found.' });

  const d = parsed.data;
  const nextStatus = d.status ?? existing.status;
  const closedAt = nextStatus === 'Closed' ? new Date().toISOString() : null;

  db.prepare(
    `UPDATE defects SET
       status = ?, severity = ?, priority = ?, assigned_developer = ?, resolution_details = ?, retesting_status = ?,
       closed_at = COALESCE(?, closed_at), updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    nextStatus,
    d.severity ?? existing.severity,
    d.priority ?? existing.priority,
    d.assigned_developer ?? existing.assigned_developer,
    d.resolution_details ?? existing.resolution_details,
    d.retesting_status ?? existing.retesting_status,
    closedAt,
    id
  );

  if (nextStatus === 'Fixed' || nextStatus === 'Retest' || nextStatus === 'Closed') {
    db.prepare(
      `INSERT INTO notifications (role_target, category, title, message)
       VALUES ('tester', 'Defect', ?, ?)`
    ).run(`Defect ${existing.defect_code} -> ${nextStatus}`, `${existing.title} updated to ${nextStatus}.`);
  }

  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'UPDATE_DEFECT',
    entityType: 'defects',
    entityId: existing.defect_code,
    details: `Status: ${existing.status} -> ${nextStatus}`,
  });

  return res.json({ message: 'Defect updated.' });
});

router.post('/qa/defects/:id/comments', requireAuth, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const comment = sanitizePlainText(String(req.body?.comment || ''));
  if (!comment) return res.status(400).json({ error: 'Comment text is required.' });
  getDb()
    .prepare('INSERT INTO defect_comments (defect_id, author_name, author_role, comment) VALUES (?, ?, ?, ?)')
    .run(id, req.user!.fullName, req.user!.roleName, comment);
  return res.status(201).json({ message: 'Comment added.' });
});

// ==========================================
// TEST EVIDENCE FILE UPLOAD (PATH-CONFINED)
// ==========================================
router.post('/qa/evidence', requireAuth, upload.single('file'), (req: AuthenticatedRequest, res) => {
  if (!req.file) return res.status(400).json({ error: 'Evidence file is required.' });
  const testCaseId = req.body?.test_case_id ? Number(req.body.test_case_id) : null;
  const defectId = req.body?.defect_id ? Number(req.body.defect_id) : null;
  const db = getDb();

  const r = db
    .prepare(
      `INSERT INTO test_evidence (test_case_id, defect_id, file_name, file_path, mime_type, file_size, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      testCaseId,
      defectId,
      req.file.originalname,
      req.file.filename,
      req.file.mimetype,
      req.file.size,
      req.user!.fullName
    );
  return res.status(201).json({ id: Number(r.lastInsertRowid), fileName: req.file.originalname, storedName: req.file.filename });
});

router.get('/qa/evidence/file/:filename', requireAuth, (req, res) => {
  const requested = String(req.params.filename || '');
  const resolved = path.resolve(EVIDENCE_DIR, requested);
  if (!resolved.startsWith(EVIDENCE_DIR + path.sep) || !fs.existsSync(resolved)) {
    return res.status(404).json({ error: 'Evidence file not found.' });
  }
  return res.sendFile(resolved);
});

// ==========================================
// NOTIFICATIONS, AUDIT LOGS & BACKUP
// ==========================================
router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM notifications
       WHERE user_id = ? OR role_target = ? OR (user_id IS NULL AND role_target IS NULL)
       ORDER BY created_at DESC LIMIT 60`
    )
    .all(req.user!.userId, req.user!.roleSlug);
  return res.json({ notifications: rows });
});

router.patch('/notifications/:id/read', requireAuth, (req, res) => {
  getDb().prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(Number(req.params.id));
  return res.json({ message: 'Notification marked read.' });
});

router.post('/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  getDb()
    .prepare(
      'UPDATE notifications SET is_read = 1 WHERE user_id = ? OR role_target = ? OR (user_id IS NULL AND role_target IS NULL)'
    )
    .run(req.user!.userId, req.user!.roleSlug);
  return res.json({ message: 'All notifications marked read.' });
});

router.post('/notifications/announce', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    title: z.string().min(3),
    message: z.string().min(3),
    role_target: z.string().nullable().optional().default(null),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  getDb()
    .prepare("INSERT INTO notifications (role_target, category, title, message) VALUES (?, 'Announcement', ?, ?)")
    .run(parsed.data.role_target || null, sanitizePlainText(parsed.data.title), sanitizePlainText(parsed.data.message));
  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'BROADCAST_ANNOUNCEMENT',
    entityType: 'notifications',
    details: parsed.data.title,
  });
  return res.status(201).json({ message: 'Announcement broadcasted.' });
});

router.get('/audit-logs', requireAuth, requireRoles('super_admin', 'dept_admin', 'tester'), (req, res) => {
  const db = getDb();
  const action = String(req.query.action || '').trim();
  const search = String(req.query.search || '').trim();
  const conditions: string[] = [];
  const params: string[] = [];
  if (action) {
    conditions.push('action = ?');
    params.push(action);
  }
  if (search) {
    conditions.push('(actor_email LIKE ? OR entity_type LIKE ? OR details LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const logs = db.prepare(`SELECT * FROM audit_logs ${whereSql} ORDER BY created_at DESC LIMIT 200`).all(...params);
  return res.json({ logs });
});

router.get('/admin/backup', requireAuth, requireRoles('super_admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all() as Array<{ name: string }>;
  const dump: Record<string, unknown[]> = {};
  for (const t of tables) {
    if (t.name === 'users') {
      dump[t.name] = db.prepare('SELECT id, role_id, full_name, email, is_active, created_at FROM users').all();
    } else {
      dump[t.name] = db.prepare(`SELECT * FROM ${t.name}`).all();
    }
  }
  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'DATABASE_BACKUP_EXPORT',
    entityType: 'database',
    details: `Exported ${tables.length} tables`,
  });
  return res.json({ exportedAt: new Date().toISOString(), tables: dump });
});

export default router;
