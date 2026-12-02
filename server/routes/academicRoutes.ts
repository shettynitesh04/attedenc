import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/schema.ts';
import { requireAuth, requireRoles, recordAuditLog, type AuthenticatedRequest } from '../utils/auth.ts';
import {
  calculateAttendancePercentage,
  calculateResultMetrics,
  calculateSGPA,
  isAttendanceShortage,
  isValidIsoDate,
  sanitizePlainText,
} from '../utils/domainLogic.ts';

const router = Router();

function getSettingNumber(key: string, fallback: number): number {
  const row = getDb().prepare('SELECT value FROM academic_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  const parsed = Number(row?.value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

// ==========================================
// OVERVIEW DASHBOARD (ROLE-AWARE LIVE SQL)
// ==========================================
router.get('/dashboard/overview', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const minAttPct = getSettingNumber('min_attendance_percentage', 75);

  const totals = {
    students: (db.prepare('SELECT COUNT(*) as c FROM students').get() as { c: number }).c,
    faculty: (db.prepare('SELECT COUNT(*) as c FROM faculty').get() as { c: number }).c,
    departments: (db.prepare('SELECT COUNT(*) as c FROM departments').get() as { c: number }).c,
    subjects: (db.prepare('SELECT COUNT(*) as c FROM subjects').get() as { c: number }).c,
    examinations: (db.prepare('SELECT COUNT(*) as c FROM examinations').get() as { c: number }).c,
  };

  const attAgg = db
    .prepare(
      `SELECT COUNT(*) as total,
              SUM(CASE WHEN status IN ('Present', 'Late', 'On Duty') THEN 1 ELSE 0 END) as presentCount
       FROM attendance`
    )
    .get() as { total: number; presentCount: number | null };
  const overallAttendancePct = calculateAttendancePercentage(attAgg.presentCount || 0, attAgg.total || 0);

  const resAgg = db
    .prepare(
      `SELECT COUNT(*) as total,
              SUM(CASE WHEN result_status = 'Pass' THEN 1 ELSE 0 END) as passCount
       FROM results`
    )
    .get() as { total: number; passCount: number | null };
  const overallPassPct = resAgg.total > 0 ? Number((((resAgg.passCount || 0) / resAgg.total) * 100).toFixed(2)) : 0;

  const qaStats = db
    .prepare(
      `SELECT COUNT(*) as totalCases,
              SUM(CASE WHEN execution_status != 'Not Executed' THEN 1 ELSE 0 END) as executedCases,
              SUM(CASE WHEN execution_status = 'Passed' THEN 1 ELSE 0 END) as passedCases,
              SUM(CASE WHEN execution_status = 'Failed' THEN 1 ELSE 0 END) as failedCases
       FROM test_cases`
    )
    .get() as { totalCases: number; executedCases: number; passedCases: number; failedCases: number };

  const openDefects = (
    db.prepare("SELECT COUNT(*) as c FROM defects WHERE status NOT IN ('Closed')").get() as { c: number }
  ).c;

  // Department attendance comparison for chart
  const deptAttendance = db
    .prepare(
      `SELECT d.code as department,
              COUNT(a.id) as conducted,
              SUM(CASE WHEN a.status IN ('Present', 'Late', 'On Duty') THEN 1 ELSE 0 END) as present
       FROM departments d
       LEFT JOIN students st ON st.department_id = d.id
       LEFT JOIN attendance a ON a.student_id = st.id
       GROUP BY d.id, d.code`
    )
    .all() as Array<{ department: string; conducted: number; present: number | null }>;

  const deptAttendanceChart = deptAttendance.map((d) => ({
    department: d.department,
    attendancePct: calculateAttendancePercentage(d.present || 0, d.conducted || 0),
    conducted: d.conducted,
  }));

  // Subject performance summary for chart
  const subjectPerformance = db
    .prepare(
      `SELECT s.code as subjectCode, s.name as subjectName,
              ROUND(AVG(r.percentage), 2) as avgPercentage,
              COUNT(r.id) as entries,
              SUM(CASE WHEN r.result_status = 'Pass' THEN 1 ELSE 0 END) as passed
       FROM subjects s
       LEFT JOIN results r ON r.subject_id = s.id
       GROUP BY s.id
       HAVING entries > 0`
    )
    .all();

  const recentActivities = db
    .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 8')
    .all();

  const pendingActivities = [
    ...((qaStats.totalCases - qaStats.executedCases) > 0
      ? [{ type: 'QA', label: `${qaStats.totalCases - qaStats.executedCases} test cases awaiting execution` }]
      : []),
    ...(openDefects > 0 ? [{ type: 'Defect', label: `${openDefects} open defects requiring resolution/retest` }] : []),
    ...((db.prepare("SELECT COUNT(*) as c FROM results WHERE is_approved = 0").get() as { c: number }).c > 0
      ? [{ type: 'Results', label: 'Unapproved result entries awaiting approval' }]
      : []),
  ];

  // Role-specific scoped context
  let studentPersonal: Record<string, unknown> | null = null;
  if (req.user!.roleSlug === 'student') {
    const stu = db.prepare('SELECT * FROM students WHERE user_id = ?').get(req.user!.userId) as
      | { id: number; student_uid: string; full_name: string }
      | undefined;
    if (stu) {
      const sAtt = db
        .prepare(
          `SELECT COUNT(*) as conducted,
                  SUM(CASE WHEN status IN ('Present', 'Late', 'On Duty') THEN 1 ELSE 0 END) as present
           FROM attendance WHERE student_id = ?`
        )
        .get(stu.id) as { conducted: number; present: number | null };
      const pct = calculateAttendancePercentage(sAtt.present || 0, sAtt.conducted || 0);
      const sResults = db
        .prepare(
          `SELECT r.*, s.credits, s.code as subject_code, s.name as subject_name
           FROM results r JOIN subjects s ON r.subject_id = s.id
           WHERE r.student_id = ? AND r.is_published = 1`
        )
        .all(stu.id) as Array<{ credits: number; grade_point: number }>;
      studentPersonal = {
        studentUid: stu.student_uid,
        attendancePct: pct,
        shortage: isAttendanceShortage(pct, minAttPct),
        sgpa: calculateSGPA(sResults.map((x) => ({ credits: x.credits, gradePoint: x.grade_point }))),
        publishedResultsCount: sResults.length,
      };
    }
  }

  return res.json({
    totals,
    overallAttendancePct,
    overallPassPct,
    minAttendanceThreshold: minAttPct,
    qaStats: { ...qaStats, openDefects },
    deptAttendanceChart,
    subjectPerformance,
    pendingActivities,
    recentActivities,
    studentPersonal,
  });
});

// ==========================================
// ACADEMIC STRUCTURE & SETTINGS
// ==========================================
router.get('/academics/meta', requireAuth, (_req, res) => {
  const db = getDb();
  return res.json({
    academicYears: db.prepare('SELECT * FROM academic_years ORDER BY id DESC').all(),
    semesters: db
      .prepare(
        `SELECT s.*, ay.year_label FROM semesters s
         JOIN academic_years ay ON s.academic_year_id = ay.id ORDER BY s.semester_number ASC`
      )
      .all(),
    departments: db.prepare('SELECT * FROM departments ORDER BY code ASC').all(),
    courses: db
      .prepare(
        `SELECT c.*, d.code as department_code, d.name as department_name
         FROM courses c JOIN departments d ON c.department_id = d.id ORDER BY c.code ASC`
      )
      .all(),
    sections: db
      .prepare(
        `SELECT sec.*, c.code as course_code, sem.name as semester_name
         FROM sections sec
         JOIN courses c ON sec.course_id = c.id
         JOIN semesters sem ON sec.semester_id = sem.id
         ORDER BY sec.name ASC`
      )
      .all(),
    subjects: db
      .prepare(
        `SELECT sub.*, d.code as department_code, c.code as course_code, sem.semester_number
         FROM subjects sub
         JOIN departments d ON sub.department_id = d.id
         JOIN courses c ON sub.course_id = c.id
         JOIN semesters sem ON sub.semester_id = sem.id
         ORDER BY sub.code ASC`
      )
      .all(),
    assignments: db
      .prepare(
        `SELECT sa.*, f.full_name as faculty_name, f.employee_code, s.code as subject_code, s.name as subject_name, sec.name as section_name, ay.year_label
         FROM subject_assignments sa
         JOIN faculty f ON sa.faculty_id = f.id
         JOIN subjects s ON sa.subject_id = s.id
         JOIN sections sec ON sa.section_id = sec.id
         JOIN academic_years ay ON sa.academic_year_id = ay.id
         ORDER BY s.code ASC`
      )
      .all(),
    calendar: db.prepare('SELECT * FROM academic_calendar ORDER BY event_date ASC').all(),
    settings: db.prepare('SELECT * FROM academic_settings ORDER BY key ASC').all(),
  });
});

router.post('/academics/departments', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    code: z.string().min(2).max(16),
    name: z.string().min(2).max(120),
    head_name: z.string().optional().default(''),
    description: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  try {
    const r = db
      .prepare('INSERT INTO departments (code, name, head_name, description) VALUES (?, ?, ?, ?)')
      .run(
        parsed.data.code.toUpperCase().trim(),
        sanitizePlainText(parsed.data.name),
        sanitizePlainText(parsed.data.head_name),
        sanitizePlainText(parsed.data.description)
      );
    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'CREATE_DEPARTMENT',
      entityType: 'departments',
      entityId: Number(r.lastInsertRowid),
      details: `Created department ${parsed.data.code}`,
    });
    return res.status(201).json({ id: Number(r.lastInsertRowid) });
  } catch (err) {
    return res.status(409).json({ error: 'Department code or name already exists.' });
  }
});

router.put('/academics/departments/:id', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    code: z.string().min(2).max(16).optional(),
    name: z.string().min(2).max(120).optional(),
    head_name: z.string().optional(),
    description: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const existing = db.prepare('SELECT * FROM departments WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Department not found.' });
  const d = parsed.data;
  try {
    db.prepare('UPDATE departments SET code = ?, name = ?, head_name = ?, description = ? WHERE id = ?').run(
      d.code ? d.code.toUpperCase().trim() : existing.code,
      d.name ? sanitizePlainText(d.name) : existing.name,
      d.head_name !== undefined ? sanitizePlainText(d.head_name) : existing.head_name,
      d.description !== undefined ? sanitizePlainText(d.description) : existing.description,
      id
    );
    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'UPDATE_DEPARTMENT',
      entityType: 'departments',
      entityId: id,
    });
    return res.json({ message: 'Department updated.' });
  } catch {
    return res.status(409).json({ error: 'Department code or name already exists.' });
  }
});

router.delete('/academics/departments/:id', requireAuth, requireRoles('super_admin'), (req: AuthenticatedRequest, res) => {
  try {
    getDb().prepare('DELETE FROM departments WHERE id = ?').run(Number(req.params.id));
    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'DELETE_DEPARTMENT',
      entityType: 'departments',
      entityId: req.params.id,
    });
    return res.json({ message: 'Department deleted.' });
  } catch {
    return res.status(409).json({ error: 'Cannot delete department with linked students, faculty, or subjects.' });
  }
});

router.post('/academics/courses', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    department_id: z.coerce.number().int().positive(),
    code: z.string().min(2).max(20),
    name: z.string().min(2).max(120),
    duration_years: z.coerce.number().int().min(1).max(6).default(4),
    total_semesters: z.coerce.number().int().min(2).max(12).default(8),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  try {
    const r = getDb()
      .prepare('INSERT INTO courses (department_id, code, name, duration_years, total_semesters) VALUES (?, ?, ?, ?, ?)')
      .run(parsed.data.department_id, parsed.data.code.toUpperCase(), parsed.data.name, parsed.data.duration_years, parsed.data.total_semesters);
    return res.status(201).json({ id: Number(r.lastInsertRowid) });
  } catch {
    return res.status(409).json({ error: 'Course code already exists.' });
  }
});

router.put('/academics/courses/:id', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    department_id: z.coerce.number().int().positive().optional(),
    code: z.string().min(2).max(20).optional(),
    name: z.string().min(2).max(120).optional(),
    duration_years: z.coerce.number().int().min(1).max(6).optional(),
    total_semesters: z.coerce.number().int().min(2).max(12).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const existing = db.prepare('SELECT * FROM courses WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Course not found.' });
  const d = parsed.data;
  try {
    db.prepare(
      'UPDATE courses SET department_id = ?, code = ?, name = ?, duration_years = ?, total_semesters = ? WHERE id = ?'
    ).run(
      d.department_id ?? existing.department_id,
      d.code ? d.code.toUpperCase().trim() : existing.code,
      d.name ? sanitizePlainText(d.name) : existing.name,
      d.duration_years ?? existing.duration_years,
      d.total_semesters ?? existing.total_semesters,
      id
    );
    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'UPDATE_COURSE',
      entityType: 'courses',
      entityId: id,
    });
    return res.json({ message: 'Course updated.' });
  } catch {
    return res.status(409).json({ error: 'Course code already exists.' });
  }
});

router.post('/academics/sections', requireAuth, requireRoles('super_admin', 'dept_admin'), (req, res) => {
  const schema = z.object({
    course_id: z.coerce.number().int().positive(),
    semester_id: z.coerce.number().int().positive(),
    name: z.string().min(1).max(30),
    capacity: z.coerce.number().int().min(5).max(300).default(60),
    class_advisor: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  try {
    const r = getDb()
      .prepare('INSERT INTO sections (course_id, semester_id, name, capacity, class_advisor) VALUES (?, ?, ?, ?, ?)')
      .run(
        parsed.data.course_id,
        parsed.data.semester_id,
        parsed.data.name.toUpperCase(),
        parsed.data.capacity,
        sanitizePlainText(parsed.data.class_advisor)
      );
    return res.status(201).json({ id: Number(r.lastInsertRowid) });
  } catch {
    return res.status(409).json({ error: 'Section already exists for this course and semester.' });
  }
});

router.put('/academics/sections/:id', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    course_id: z.coerce.number().int().positive().optional(),
    semester_id: z.coerce.number().int().positive().optional(),
    name: z.string().min(1).max(30).optional(),
    capacity: z.coerce.number().int().min(5).max(300).optional(),
    class_advisor: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const existing = db.prepare('SELECT * FROM sections WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Section not found.' });
  const d = parsed.data;
  try {
    db.prepare(
      'UPDATE sections SET course_id = ?, semester_id = ?, name = ?, capacity = ?, class_advisor = ? WHERE id = ?'
    ).run(
      d.course_id ?? existing.course_id,
      d.semester_id ?? existing.semester_id,
      d.name ? d.name.toUpperCase().trim() : existing.name,
      d.capacity ?? existing.capacity,
      d.class_advisor !== undefined ? sanitizePlainText(d.class_advisor) : (existing.class_advisor ?? ''),
      id
    );
    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'UPDATE_SECTION',
      entityType: 'sections',
      entityId: id,
    });
    return res.json({ message: 'Section updated.' });
  } catch {
    return res.status(409).json({ error: 'Section name conflicts for this course and semester.' });
  }
});

router.post('/academics/academic-years', requireAuth, requireRoles('super_admin'), (req, res) => {
  const schema = z.object({
    year_label: z.string().min(4),
    start_date: z.string(),
    end_date: z.string(),
    is_current: z.boolean().optional().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  try {
    if (parsed.data.is_current) db.prepare('UPDATE academic_years SET is_current = 0').run();
    const r = db
      .prepare('INSERT INTO academic_years (year_label, start_date, end_date, is_current) VALUES (?, ?, ?, ?)')
      .run(parsed.data.year_label, parsed.data.start_date, parsed.data.end_date, parsed.data.is_current ? 1 : 0);
    return res.status(201).json({ id: Number(r.lastInsertRowid) });
  } catch {
    return res.status(409).json({ error: 'Academic year already exists.' });
  }
});

router.put('/academics/academic-years/:id', requireAuth, requireRoles('super_admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    year_label: z.string().min(4).optional(),
    start_date: z.string().optional(),
    end_date: z.string().optional(),
    is_current: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const existing = db.prepare('SELECT * FROM academic_years WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Academic year not found.' });
  const d = parsed.data;
  try {
    if (d.is_current) db.prepare('UPDATE academic_years SET is_current = 0').run();
    db.prepare('UPDATE academic_years SET year_label = ?, start_date = ?, end_date = ?, is_current = ? WHERE id = ?').run(
      d.year_label ?? existing.year_label,
      d.start_date ?? existing.start_date,
      d.end_date ?? existing.end_date,
      d.is_current !== undefined ? (d.is_current ? 1 : 0) : existing.is_current,
      id
    );
    return res.json({ message: 'Academic year updated.' });
  } catch {
    return res.status(409).json({ error: 'Academic year label already exists.' });
  }
});

router.post('/academics/semesters', requireAuth, requireRoles('super_admin', 'dept_admin'), (req, res) => {
  const schema = z.object({
    academic_year_id: z.coerce.number().int().positive(),
    semester_number: z.coerce.number().int().min(1).max(12),
    name: z.string().min(2),
    start_date: z.string(),
    end_date: z.string(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  try {
    const r = getDb()
      .prepare('INSERT INTO semesters (academic_year_id, semester_number, name, start_date, end_date, is_active) VALUES (?, ?, ?, ?, ?, 1)')
      .run(parsed.data.academic_year_id, parsed.data.semester_number, parsed.data.name, parsed.data.start_date, parsed.data.end_date);
    return res.status(201).json({ id: Number(r.lastInsertRowid) });
  } catch {
    return res.status(409).json({ error: 'Semester number already exists in that academic year.' });
  }
});

router.put('/academics/semesters/:id', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    academic_year_id: z.coerce.number().int().positive().optional(),
    semester_number: z.coerce.number().int().min(1).max(12).optional(),
    name: z.string().min(2).optional(),
    start_date: z.string().optional(),
    end_date: z.string().optional(),
    is_active: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const existing = db.prepare('SELECT * FROM semesters WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Semester not found.' });
  const d = parsed.data;
  try {
    db.prepare(
      'UPDATE semesters SET academic_year_id = ?, semester_number = ?, name = ?, start_date = ?, end_date = ?, is_active = ? WHERE id = ?'
    ).run(
      d.academic_year_id ?? existing.academic_year_id,
      d.semester_number ?? existing.semester_number,
      d.name ? sanitizePlainText(d.name) : existing.name,
      d.start_date ?? existing.start_date,
      d.end_date ?? existing.end_date,
      d.is_active !== undefined ? (d.is_active ? 1 : 0) : existing.is_active,
      id
    );
    return res.json({ message: 'Semester updated.' });
  } catch {
    return res.status(409).json({ error: 'Semester number conflicts within that academic year.' });
  }
});

router.post('/academics/calendar', requireAuth, requireRoles('super_admin', 'dept_admin'), (req, res) => {
  const schema = z.object({
    title: z.string().min(2),
    event_type: z.enum(['Semester', 'Examination', 'Holiday', 'Audit', 'QA Milestone']),
    event_date: z.string().refine(isValidIsoDate, 'Valid YYYY-MM-DD date required'),
    description: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const r = getDb()
    .prepare('INSERT INTO academic_calendar (title, event_type, event_date, description) VALUES (?, ?, ?, ?)')
    .run(sanitizePlainText(parsed.data.title), parsed.data.event_type, parsed.data.event_date, sanitizePlainText(parsed.data.description));
  return res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.put('/academics/calendar/:id', requireAuth, requireRoles('super_admin', 'dept_admin'), (req, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    title: z.string().min(2).optional(),
    event_type: z.enum(['Semester', 'Examination', 'Holiday', 'Audit', 'QA Milestone']).optional(),
    event_date: z.string().refine(isValidIsoDate, 'Valid YYYY-MM-DD date required').optional(),
    description: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const existing = db.prepare('SELECT * FROM academic_calendar WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Calendar event not found.' });
  const d = parsed.data;
  db.prepare('UPDATE academic_calendar SET title = ?, event_type = ?, event_date = ?, description = ? WHERE id = ?').run(
    d.title ? sanitizePlainText(d.title) : existing.title,
    d.event_type ?? existing.event_type,
    d.event_date ?? existing.event_date,
    d.description !== undefined ? sanitizePlainText(d.description) : existing.description,
    id
  );
  return res.json({ message: 'Calendar event updated.' });
});

router.delete('/academics/calendar/:id', requireAuth, requireRoles('super_admin', 'dept_admin'), (req, res) => {
  getDb().prepare('DELETE FROM academic_calendar WHERE id = ?').run(Number(req.params.id));
  return res.json({ message: 'Calendar event deleted.' });
});

router.put('/academics/settings', requireAuth, requireRoles('super_admin'), (req: AuthenticatedRequest, res) => {
  const updates = req.body as Record<string, string | number | boolean>;
  const db = getDb();
  const stmt = db.prepare("UPDATE academic_settings SET value = ?, updated_at = datetime('now') WHERE key = ?");
  const tx = db.transaction(() => {
    for (const [k, v] of Object.entries(updates)) {
      stmt.run(String(v), k);
    }
  });
  tx();
  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'UPDATE_ACADEMIC_SETTINGS',
    entityType: 'academic_settings',
    details: JSON.stringify(updates),
  });
  return res.json({ message: 'Academic rules updated.' });
});

// ==========================================
// SUBJECTS & ASSIGNMENTS
// ==========================================
router.post('/subjects', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    department_id: z.coerce.number().int().positive(),
    course_id: z.coerce.number().int().positive(),
    semester_id: z.coerce.number().int().positive(),
    code: z.string().min(2).max(24),
    short_code: z.string().max(16).optional().default(''),
    name: z.string().min(2).max(120),
    credits: z.coerce.number().int().min(0).max(10).default(4),
    max_internal: z.coerce.number().int().min(0).max(100).default(30),
    max_external: z.coerce.number().int().min(0).max(100).default(50),
    max_assignment: z.coerce.number().int().min(0).max(50).default(10),
    max_practical: z.coerce.number().int().min(0).max(50).default(10),
    room_allocation: z.string().max(80).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  try {
    const r = getDb()
      .prepare(
        `INSERT INTO subjects (department_id, course_id, semester_id, code, short_code, name, credits, max_internal, max_external, max_assignment, max_practical, room_allocation)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        parsed.data.department_id,
        parsed.data.course_id,
        parsed.data.semester_id,
        parsed.data.code.toUpperCase().trim(),
        sanitizePlainText(parsed.data.short_code).toUpperCase(),
        sanitizePlainText(parsed.data.name),
        parsed.data.credits,
        parsed.data.max_internal,
        parsed.data.max_external,
        parsed.data.max_assignment,
        parsed.data.max_practical,
        sanitizePlainText(parsed.data.room_allocation)
      );
    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'CREATE_SUBJECT',
      entityType: 'subjects',
      entityId: Number(r.lastInsertRowid),
      details: `${parsed.data.code} - ${parsed.data.name}`,
    });
    return res.status(201).json({ id: Number(r.lastInsertRowid) });
  } catch {
    return res.status(409).json({ error: 'Subject code already exists.' });
  }
});

router.put('/subjects/:id', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    department_id: z.coerce.number().int().positive().optional(),
    course_id: z.coerce.number().int().positive().optional(),
    semester_id: z.coerce.number().int().positive().optional(),
    code: z.string().min(2).max(24).optional(),
    short_code: z.string().max(16).optional(),
    name: z.string().min(2).max(120).optional(),
    credits: z.coerce.number().int().min(0).max(10).optional(),
    max_internal: z.coerce.number().int().min(0).max(100).optional(),
    max_external: z.coerce.number().int().min(0).max(100).optional(),
    max_assignment: z.coerce.number().int().min(0).max(50).optional(),
    max_practical: z.coerce.number().int().min(0).max(50).optional(),
    room_allocation: z.string().max(80).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const existing = db.prepare('SELECT * FROM subjects WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Subject not found.' });
  const d = parsed.data;
  try {
    db.prepare(
      `UPDATE subjects SET
         department_id = ?, course_id = ?, semester_id = ?, code = ?, short_code = ?, name = ?,
         credits = ?, max_internal = ?, max_external = ?, max_assignment = ?, max_practical = ?, room_allocation = ?
       WHERE id = ?`
    ).run(
      d.department_id ?? existing.department_id,
      d.course_id ?? existing.course_id,
      d.semester_id ?? existing.semester_id,
      d.code ? d.code.toUpperCase().trim() : existing.code,
      d.short_code !== undefined ? sanitizePlainText(d.short_code).toUpperCase() : (existing.short_code ?? ''),
      d.name ? sanitizePlainText(d.name) : existing.name,
      d.credits ?? existing.credits,
      d.max_internal ?? existing.max_internal,
      d.max_external ?? existing.max_external,
      d.max_assignment ?? existing.max_assignment,
      d.max_practical ?? existing.max_practical,
      d.room_allocation !== undefined ? sanitizePlainText(d.room_allocation) : (existing.room_allocation ?? ''),
      id
    );
    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'UPDATE_SUBJECT',
      entityType: 'subjects',
      entityId: id,
      details: `${d.code || existing.code} updated`,
    });
    return res.json({ message: 'Subject updated.' });
  } catch {
    return res.status(409).json({ error: 'Subject code already exists.' });
  }
});

router.delete('/subjects/:id', requireAuth, requireRoles('super_admin', 'dept_admin'), (req, res) => {
  try {
    getDb().prepare('DELETE FROM subjects WHERE id = ?').run(Number(req.params.id));
    return res.json({ message: 'Subject deleted.' });
  } catch {
    return res.status(409).json({ error: 'Cannot delete subject linked to attendance or exam results.' });
  }
});

router.post('/subject-assignments', requireAuth, requireRoles('super_admin', 'dept_admin'), (req, res) => {
  const schema = z.object({
    faculty_id: z.coerce.number().int().positive(),
    subject_id: z.coerce.number().int().positive(),
    section_id: z.coerce.number().int().positive(),
    academic_year_id: z.coerce.number().int().positive(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  try {
    const r = getDb()
      .prepare('INSERT INTO subject_assignments (faculty_id, subject_id, section_id, academic_year_id) VALUES (?, ?, ?, ?)')
      .run(parsed.data.faculty_id, parsed.data.subject_id, parsed.data.section_id, parsed.data.academic_year_id);
    return res.status(201).json({ id: Number(r.lastInsertRowid) });
  } catch {
    return res.status(409).json({ error: 'This faculty-subject-section assignment already exists.' });
  }
});

router.put('/subject-assignments/:id', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    faculty_id: z.coerce.number().int().positive().optional(),
    subject_id: z.coerce.number().int().positive().optional(),
    section_id: z.coerce.number().int().positive().optional(),
    academic_year_id: z.coerce.number().int().positive().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const existing = db.prepare('SELECT * FROM subject_assignments WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Assignment not found.' });
  const d = parsed.data;
  try {
    db.prepare(
      'UPDATE subject_assignments SET faculty_id = ?, subject_id = ?, section_id = ?, academic_year_id = ? WHERE id = ?'
    ).run(
      d.faculty_id ?? existing.faculty_id,
      d.subject_id ?? existing.subject_id,
      d.section_id ?? existing.section_id,
      d.academic_year_id ?? existing.academic_year_id,
      id
    );
    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'UPDATE_SUBJECT_ASSIGNMENT',
      entityType: 'subject_assignments',
      entityId: id,
    });
    return res.json({ message: 'Subject allocation updated.' });
  } catch {
    return res.status(409).json({ error: 'This faculty-subject-section allocation already exists.' });
  }
});

router.delete('/subject-assignments/:id', requireAuth, requireRoles('super_admin', 'dept_admin'), (req, res) => {
  getDb().prepare('DELETE FROM subject_assignments WHERE id = ?').run(Number(req.params.id));
  return res.json({ message: 'Subject allocation removed.' });
});

// ==========================================
// STUDENTS MODULE
// ==========================================
const studentCreateSchema = z.object({
  student_uid: z.string().min(1).max(32).optional(),
  full_name: z.string().min(2, 'Student name is required').max(120),
  email: z.string().email('Valid email is required'),
  phone: z.string().optional().default(''),
  gender: z.enum(['Male', 'Female', 'Other']).optional().default('Other'),
  date_of_birth: z.string().optional().default('2005-01-01'),
  department_id: z.coerce.number().int().positive(),
  course_id: z.coerce.number().int().positive(),
  semester_id: z.coerce.number().int().positive(),
  section_id: z.coerce.number().int().positive(),
  admission_year: z.coerce.number().int().min(2000).max(2035).optional().default(2025),
  guardian_name: z.string().optional().default(''),
  address: z.string().optional().default(''),
  status: z.enum(['Active', 'Inactive', 'Graduated']).optional().default('Active'),
});

router.get('/students', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const search = String(req.query.search || '').trim();
  const departmentId = req.query.departmentId ? Number(req.query.departmentId) : null;
  const sectionId = req.query.sectionId ? Number(req.query.sectionId) : null;
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
  const offset = (page - 1) * limit;

  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (req.user!.roleSlug === 'student') {
    conditions.push('st.user_id = ?');
    params.push(req.user!.userId);
  }
  if (search) {
    conditions.push('(st.student_uid LIKE ? OR st.full_name LIKE ? OR st.email LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (departmentId) {
    conditions.push('st.department_id = ?');
    params.push(departmentId);
  }
  if (sectionId) {
    conditions.push('st.section_id = ?');
    params.push(sectionId);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const total = (
    db.prepare(`SELECT COUNT(*) as c FROM students st ${whereSql}`).get(...params) as { c: number }
  ).c;

  const rows = db
    .prepare(
      `SELECT st.*, d.code as department_code, d.name as department_name,
              c.code as course_code, sem.name as semester_name, sec.name as section_name
       FROM students st
       JOIN departments d ON st.department_id = d.id
       JOIN courses c ON st.course_id = c.id
       JOIN semesters sem ON st.semester_id = sem.id
       JOIN sections sec ON st.section_id = sec.id
       ${whereSql}
       ORDER BY st.student_uid ASC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  return res.json({ students: rows, total, page, limit });
});

router.get('/students/export', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const search = String(req.query.search || '').trim();
  const departmentId = req.query.departmentId ? Number(req.query.departmentId) : null;

  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (req.user!.roleSlug === 'student') {
    conditions.push('st.user_id = ?');
    params.push(req.user!.userId);
  }
  if (search) {
    conditions.push('(st.student_uid LIKE ? OR st.full_name LIKE ? OR st.email LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (departmentId) {
    conditions.push('st.department_id = ?');
    params.push(departmentId);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const students = db
    .prepare(
      `SELECT st.id, st.student_uid, st.full_name, st.email, st.phone, st.date_of_birth, st.address,
              st.admission_year, st.status,
              d.code as department_code, d.name as department_name,
              sem.name as semester_name, sem.semester_number,
              sec.name as section_name
       FROM students st
       JOIN departments d ON st.department_id = d.id
       JOIN semesters sem ON st.semester_id = sem.id
       JOIN sections sec ON st.section_id = sec.id
       ${whereSql}
       ORDER BY st.student_uid ASC`
    )
    .all(...params) as Array<{
      id: number;
      student_uid: string;
      full_name: string;
      email: string;
      phone: string;
      date_of_birth: string;
      address: string;
      admission_year: number;
      status: string;
      department_code: string;
      department_name: string;
      semester_name: string;
      semester_number: number;
      section_name: string;
    }>;

  const attStmt = db.prepare(
    `SELECT COUNT(*) as conducted,
            SUM(CASE WHEN status IN ('Present', 'Late', 'On Duty') THEN 1 ELSE 0 END) as present
     FROM attendance WHERE student_id = ?`
  );
  const resStmt = db.prepare(
    `SELECT r.internal_marks, r.grade_point, s.credits
     FROM results r
     JOIN subjects s ON r.subject_id = s.id
     WHERE r.student_id = ? ${req.user!.roleSlug === 'student' ? 'AND r.is_published = 1' : ''}`
  );

  const exported = students.map((st) => {
    const att = attStmt.get(st.id) as { conducted: number; present: number | null };
    const attendancePct = calculateAttendancePercentage(att.present || 0, att.conducted || 0);
    const resRows = resStmt.all(st.id) as Array<{ internal_marks: number; grade_point: number; credits: number }>;
    const avgInternal =
      resRows.length > 0
        ? Number((resRows.reduce((acc, r) => acc + r.internal_marks, 0) / resRows.length).toFixed(1))
        : 0;
    const totalInternal = Number(resRows.reduce((acc, r) => acc + r.internal_marks, 0).toFixed(1));
    const cgpa = calculateSGPA(resRows.map((r) => ({ credits: r.credits, gradePoint: r.grade_point })));
    const yearNumber = Math.max(1, Math.ceil(st.semester_number / 2));
    const yearLabel = yearNumber === 1 ? '1st' : yearNumber === 2 ? '2nd' : yearNumber === 3 ? '3rd' : `${yearNumber}th`;

    return {
      id: st.id,
      student_uid: st.student_uid,
      full_name: st.full_name,
      email: st.email,
      phone: st.phone,
      department_code: st.department_code,
      department_name: st.department_name,
      semester_name: st.semester_name,
      year_label: yearLabel,
      section_name: st.section_name,
      date_of_birth: st.date_of_birth,
      address: st.address,
      attendance_pct: attendancePct,
      avg_internal_marks: avgInternal,
      total_internal_marks: totalInternal,
      cgpa,
      status: st.status,
    };
  });

  return res.json({ students: exported, count: exported.length });
});

router.get('/students/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const student = db
    .prepare(
      `SELECT st.*, d.code as department_code, d.name as department_name,
              c.name as course_name, sem.name as semester_name, sec.name as section_name
       FROM students st
       JOIN departments d ON st.department_id = d.id
       JOIN courses c ON st.course_id = c.id
       JOIN semesters sem ON st.semester_id = sem.id
       JOIN sections sec ON st.section_id = sec.id
       WHERE st.id = ?`
    )
    .get(id) as Record<string, unknown> | undefined;

  if (!student) return res.status(404).json({ error: 'Student not found.' });
  if (req.user!.roleSlug === 'student' && student.user_id !== req.user!.userId) {
    return res.status(403).json({ error: 'Access denied to another student profile.' });
  }

  const attendanceBySubject = db
    .prepare(
      `SELECT s.code as subject_code, s.name as subject_name,
              COUNT(a.id) as conducted,
              SUM(CASE WHEN a.status IN ('Present', 'Late', 'On Duty') THEN 1 ELSE 0 END) as present
       FROM attendance a
       JOIN subjects s ON a.subject_id = s.id
       WHERE a.student_id = ?
       GROUP BY s.id`
    )
    .all(id) as Array<{ subject_code: string; subject_name: string; conducted: number; present: number }>;

  const minAtt = getSettingNumber('min_attendance_percentage', 75);
  const attendanceSummary = attendanceBySubject.map((row) => {
    const pct = calculateAttendancePercentage(row.present, row.conducted);
    return { ...row, percentage: pct, shortage: isAttendanceShortage(pct, minAtt) };
  });

  const results = db
    .prepare(
      `SELECT r.*, ex.title as examination_title, s.code as subject_code, s.name as subject_name, s.credits
       FROM results r
       JOIN examinations ex ON r.examination_id = ex.id
       JOIN subjects s ON r.subject_id = s.id
       WHERE r.student_id = ?
       ${req.user!.roleSlug === 'student' ? 'AND r.is_published = 1' : ''}
       ORDER BY ex.start_date DESC, s.code ASC`
    )
    .all(id) as Array<{ credits: number; grade_point: number }>;

  const sgpa = calculateSGPA(results.map((r) => ({ credits: r.credits, gradePoint: r.grade_point })));

  return res.json({ student, attendanceSummary, results, sgpa });
});

router.post('/students', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const parsed = studentCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid student input' });
  }

  const db = getDb();
  const data = parsed.data;
  let studentUid = data.student_uid?.trim().toUpperCase();
  if (!studentUid) {
    const count = (db.prepare('SELECT COUNT(*) as c FROM students').get() as { c: number }).c;
    studentUid = String(count + 1).padStart(3, '0');
  }

  try {
    const r = db
      .prepare(
        `INSERT INTO students (student_uid, full_name, email, phone, gender, date_of_birth, department_id, course_id, semester_id, section_id, admission_year, guardian_name, address, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        studentUid,
        sanitizePlainText(data.full_name),
        data.email.toLowerCase(),
        data.phone,
        data.gender,
        data.date_of_birth,
        data.department_id,
        data.course_id,
        data.semester_id,
        data.section_id,
        data.admission_year,
        sanitizePlainText(data.guardian_name),
        sanitizePlainText(data.address),
        data.status
      );

    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'CREATE_STUDENT',
      entityType: 'students',
      entityId: Number(r.lastInsertRowid),
      details: `Registered ${studentUid} (${data.full_name})`,
    });

    return res.status(201).json({ id: Number(r.lastInsertRowid), student_uid: studentUid });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      return res.status(409).json({ error: `Duplicate USN (${studentUid}) or email (${data.email}).` });
    }
    return res.status(400).json({ error: 'Invalid department, course, semester, or section reference.' });
  }
});

router.put('/students/:id', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const parsed = studentCreateSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Student not found.' });

  const d = parsed.data;
  const nextUid = d.student_uid ? d.student_uid.trim().toUpperCase() : existing.student_uid;
  try {
    db.prepare(
      `UPDATE students SET
         student_uid = ?, full_name = ?, email = ?, phone = ?, gender = ?, date_of_birth = ?,
         department_id = ?, course_id = ?, semester_id = ?, section_id = ?, admission_year = ?,
         guardian_name = ?, address = ?, status = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextUid,
      d.full_name ? sanitizePlainText(d.full_name) : existing.full_name,
      d.email ? d.email.toLowerCase() : existing.email,
      d.phone ?? existing.phone,
      d.gender ?? existing.gender,
      d.date_of_birth ?? existing.date_of_birth,
      d.department_id ?? existing.department_id,
      d.course_id ?? existing.course_id,
      d.semester_id ?? existing.semester_id,
      d.section_id ?? existing.section_id,
      d.admission_year ?? existing.admission_year,
      d.guardian_name !== undefined ? sanitizePlainText(d.guardian_name) : existing.guardian_name,
      d.address !== undefined ? sanitizePlainText(d.address) : existing.address,
      d.status ?? existing.status,
      id
    );
    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'UPDATE_STUDENT',
      entityType: 'students',
      entityId: id,
      details: `Updated USN ${nextUid}`,
    });
    return res.json({ message: 'Student updated.' });
  } catch {
    return res.status(409).json({ error: 'USN or email conflicts with another student.' });
  }
});

router.delete('/students/:id', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  getDb().prepare('DELETE FROM students WHERE id = ?').run(id);
  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'DELETE_STUDENT',
    entityType: 'students',
    entityId: id,
  });
  return res.json({ message: 'Student removed.' });
});

router.post('/students/bulk-import', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const rowsSchema = z.object({
    students: z.array(studentCreateSchema).min(1).max(200),
  });
  const parsed = rowsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid bulk import payload' });
  }

  const db = getDb();
  const insertStmt = db.prepare(
    `INSERT INTO students (student_uid, full_name, email, phone, gender, date_of_birth, department_id, course_id, semester_id, section_id, admission_year, guardian_name, address, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  try {
    const tx = db.transaction((items: Array<z.infer<typeof studentCreateSchema>>) => {
      let baseCount = (db.prepare('SELECT COUNT(*) as c FROM students').get() as { c: number }).c;
      const inserted: string[] = [];
      for (const item of items) {
        baseCount++;
        const uid = item.student_uid?.trim().toUpperCase() || String(baseCount).padStart(3, '0');
        insertStmt.run(
          uid,
          sanitizePlainText(item.full_name),
          item.email.toLowerCase(),
          item.phone || '',
          item.gender || 'Other',
          item.date_of_birth || '2005-01-01',
          item.department_id,
          item.course_id,
          item.semester_id,
          item.section_id,
          item.admission_year || 2025,
          item.guardian_name || '',
          item.address || '',
          item.status || 'Active'
        );
        inserted.push(uid);
      }
      return inserted;
    });

    const inserted = tx(parsed.data.students);
    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'BULK_IMPORT_STUDENTS',
      entityType: 'students',
      details: `Imported ${inserted.length} students atomically`,
    });
    return res.status(201).json({ importedCount: inserted.length, studentUids: inserted });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      return res.status(409).json({ error: 'Transaction rolled back: duplicate student ID or email in import batch.' });
    }
    return res.status(400).json({ error: 'Transaction rolled back due to invalid reference in import batch.' });
  }
});

// ==========================================
// FACULTY MODULE
// ==========================================
router.get('/faculty', requireAuth, (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT f.*, d.code as department_code, d.name as department_name,
              (SELECT COUNT(*) FROM subject_assignments sa WHERE sa.faculty_id = f.id) as assigned_subjects_count
       FROM faculty f
       JOIN departments d ON f.department_id = d.id
       ORDER BY f.employee_code ASC`
    )
    .all();
  return res.json({ faculty: rows });
});

router.post('/faculty', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    employee_code: z.string().min(3).max(30).optional(),
    full_name: z.string().min(2),
    email: z.string().email(),
    phone: z.string().optional().default(''),
    department_id: z.coerce.number().int().positive(),
    designation: z.string().min(2).default('Assistant Professor'),
    qualification: z.string().optional().default('M.Tech'),
    joined_date: z.string().optional().default(new Date().toISOString().slice(0, 10)),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const d = parsed.data;
  const code =
    d.employee_code?.trim().toUpperCase() ||
    `FAC2026${String((db.prepare('SELECT COUNT(*) as c FROM faculty').get() as { c: number }).c + 1).padStart(3, '0')}`;
  try {
    const r = db
      .prepare(
        `INSERT INTO faculty (employee_code, full_name, email, phone, department_id, designation, qualification, joined_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(code, sanitizePlainText(d.full_name), d.email.toLowerCase(), d.phone, d.department_id, d.designation, d.qualification, d.joined_date);
    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'CREATE_FACULTY',
      entityType: 'faculty',
      entityId: Number(r.lastInsertRowid),
      details: `Registered ${code} (${d.full_name})`,
    });
    return res.status(201).json({ id: Number(r.lastInsertRowid), employee_code: code });
  } catch {
    return res.status(409).json({ error: 'Faculty employee code or email already exists.' });
  }
});

router.put('/faculty/:id', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    employee_code: z.string().min(2).max(30).optional(),
    full_name: z.string().min(2).optional(),
    email: z.string().email().optional(),
    phone: z.string().optional(),
    department_id: z.coerce.number().int().positive().optional(),
    designation: z.string().min(2).optional(),
    qualification: z.string().optional(),
    joined_date: z.string().optional(),
    status: z.enum(['Active', 'On Leave', 'Inactive']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const existing = db.prepare('SELECT * FROM faculty WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Faculty member not found.' });
  const d = parsed.data;
  try {
    db.prepare(
      `UPDATE faculty SET
         employee_code = ?, full_name = ?, email = ?, phone = ?, department_id = ?,
         designation = ?, qualification = ?, joined_date = ?, status = ?
       WHERE id = ?`
    ).run(
      d.employee_code ? d.employee_code.trim().toUpperCase() : existing.employee_code,
      d.full_name ? sanitizePlainText(d.full_name) : existing.full_name,
      d.email ? d.email.toLowerCase() : existing.email,
      d.phone ?? existing.phone,
      d.department_id ?? existing.department_id,
      d.designation ? sanitizePlainText(d.designation) : existing.designation,
      d.qualification !== undefined ? sanitizePlainText(d.qualification) : existing.qualification,
      d.joined_date ?? existing.joined_date,
      d.status ?? existing.status,
      id
    );
    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'UPDATE_FACULTY',
      entityType: 'faculty',
      entityId: id,
    });
    return res.json({ message: 'Faculty member updated.' });
  } catch {
    return res.status(409).json({ error: 'Employee code or email conflicts with another faculty record.' });
  }
});

router.delete('/faculty/:id', requireAuth, requireRoles('super_admin', 'dept_admin'), (req, res) => {
  getDb().prepare('DELETE FROM faculty WHERE id = ?').run(Number(req.params.id));
  return res.json({ message: 'Faculty deleted.' });
});

// ==========================================
// ATTENDANCE MANAGEMENT MODULE
// ==========================================
router.get('/attendance', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (req.user!.roleSlug === 'student') {
    const stu = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user!.userId) as { id: number } | undefined;
    if (!stu) return res.json({ records: [] });
    conditions.push('a.student_id = ?');
    params.push(stu.id);
  } else if (req.query.studentId) {
    conditions.push('a.student_id = ?');
    params.push(Number(req.query.studentId));
  }

  if (req.query.subjectId) {
    conditions.push('a.subject_id = ?');
    params.push(Number(req.query.subjectId));
  }
  if (req.query.sectionId) {
    conditions.push('a.section_id = ?');
    params.push(Number(req.query.sectionId));
  }
  if (req.query.date) {
    conditions.push('a.attendance_date = ?');
    params.push(String(req.query.date));
  }
  if (req.query.month) {
    conditions.push("strftime('%Y-%m', a.attendance_date) = ?");
    params.push(String(req.query.month));
  }
  if (req.query.status) {
    conditions.push('a.status = ?');
    params.push(String(req.query.status));
  }
  if (req.query.search) {
    const q = `%${String(req.query.search).trim()}%`;
    conditions.push('(st.full_name LIKE ? OR st.student_uid LIKE ? OR sub.code LIKE ?)');
    params.push(q, q, q);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const records = db
    .prepare(
      `SELECT a.*, st.student_uid, st.full_name as student_name,
              sub.code as subject_code, sub.name as subject_name,
              sec.name as section_name, f.full_name as faculty_name
       FROM attendance a
       JOIN students st ON a.student_id = st.id
       JOIN subjects sub ON a.subject_id = sub.id
       JOIN sections sec ON a.section_id = sec.id
       LEFT JOIN faculty f ON a.faculty_id = f.id
       ${whereSql}
       ORDER BY a.attendance_date DESC, st.student_uid ASC
       LIMIT 300`
    )
    .all(...params);

  return res.json({ records });
});

router.get('/attendance/summary', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const minThreshold = getSettingNumber('min_attendance_percentage', 75);
  let studentFilter = '';
  const params: number[] = [];

  if (req.user!.roleSlug === 'student') {
    const stu = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user!.userId) as { id: number } | undefined;
    if (!stu) return res.json({ summary: [], minThreshold });
    studentFilter = 'WHERE st.id = ?';
    params.push(stu.id);
  }

  const rows = db
    .prepare(
      `SELECT st.id as student_id, st.student_uid, st.full_name as student_name,
              d.code as department_code, sec.name as section_name,
              COUNT(a.id) as conducted_classes,
              SUM(CASE WHEN a.status IN ('Present', 'Late', 'On Duty') THEN 1 ELSE 0 END) as present_classes,
              SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) as absent_classes
       FROM students st
       JOIN departments d ON st.department_id = d.id
       JOIN sections sec ON st.section_id = sec.id
       LEFT JOIN attendance a ON a.student_id = st.id
       ${studentFilter}
       GROUP BY st.id
       ORDER BY st.student_uid ASC`
    )
    .all(...params) as Array<{
      student_id: number;
      student_uid: string;
      student_name: string;
      department_code: string;
      section_name: string;
      conducted_classes: number;
      present_classes: number | null;
      absent_classes: number | null;
    }>;

  const summary = rows.map((r) => {
    const present = r.present_classes || 0;
    const conducted = r.conducted_classes || 0;
    const pct = calculateAttendancePercentage(present, conducted);
    return {
      ...r,
      present_classes: present,
      absent_classes: r.absent_classes || 0,
      percentage: pct,
      is_shortage: conducted > 0 && isAttendanceShortage(pct, minThreshold),
    };
  });

  return res.json({ summary, minThreshold });
});

router.post('/attendance', requireAuth, requireRoles('super_admin', 'dept_admin', 'faculty'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    subject_id: z.coerce.number().int().positive(),
    section_id: z.coerce.number().int().positive(),
    attendance_date: z.string().refine(isValidIsoDate, 'Valid YYYY-MM-DD attendance date required'),
    entries: z
      .array(
        z.object({
          student_id: z.coerce.number().int().positive(),
          status: z.enum(['Present', 'Absent', 'Late', 'On Duty']),
          remarks: z.string().optional().default(''),
        })
      )
      .min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const { subject_id, section_id, attendance_date, entries } = parsed.data;
  const db = getDb();

  // Check duplicate student IDs inside the same request array
  const seenStudents = new Set<number>();
  for (const e of entries) {
    if (seenStudents.has(e.student_id)) {
      return res.status(409).json({ error: `Duplicate entry for student ID ${e.student_id} in payload.` });
    }
    seenStudents.add(e.student_id);
  }

  let facultyId: number | null = null;
  if (req.user!.roleSlug === 'faculty') {
    const fac = db.prepare('SELECT id FROM faculty WHERE user_id = ?').get(req.user!.userId) as { id: number } | undefined;
    if (!fac) return res.status(403).json({ error: 'Faculty profile not linked.' });
    facultyId = fac.id;
    const assigned = db
      .prepare('SELECT id FROM subject_assignments WHERE faculty_id = ? AND subject_id = ? AND section_id = ?')
      .get(fac.id, subject_id, section_id);
    if (!assigned) {
      return res.status(403).json({ error: 'Access denied: you are not assigned to this subject and section.' });
    }
  } else {
    const anyAssigned = db
      .prepare('SELECT faculty_id FROM subject_assignments WHERE subject_id = ? AND section_id = ? LIMIT 1')
      .get(subject_id, section_id) as { faculty_id: number } | undefined;
    facultyId = anyAssigned?.faculty_id ?? null;
  }

  const insertStmt = db.prepare(
    `INSERT INTO attendance (student_id, subject_id, section_id, faculty_id, attendance_date, status, remarks, recorded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const minThreshold = getSettingNumber('min_attendance_percentage', 75);

  try {
    const tx = db.transaction(() => {
      for (const entry of entries) {
        insertStmt.run(
          entry.student_id,
          subject_id,
          section_id,
          facultyId,
          attendance_date,
          entry.status,
          sanitizePlainText(entry.remarks || ''),
          req.user!.userId
        );

        // Check if student dropped below attendance threshold
        if (entry.status === 'Absent') {
          const agg = db
            .prepare(
              `SELECT COUNT(*) as conducted,
                      SUM(CASE WHEN status IN ('Present', 'Late', 'On Duty') THEN 1 ELSE 0 END) as present
               FROM attendance WHERE student_id = ?`
            )
            .get(entry.student_id) as { conducted: number; present: number | null };
          const pct = calculateAttendancePercentage(agg.present || 0, agg.conducted);
          if (isAttendanceShortage(pct, minThreshold)) {
            const stu = db.prepare('SELECT user_id, student_uid, full_name FROM students WHERE id = ?').get(entry.student_id) as {
              user_id: number | null;
              student_uid: string;
              full_name: string;
            };
            db.prepare(
              `INSERT INTO notifications (user_id, role_target, category, title, message)
               VALUES (?, 'dept_admin', 'Attendance', ?, ?)`
            ).run(
              stu.user_id,
              `Shortage Warning: ${stu.student_uid} (${pct}%)`,
              `${stu.full_name} is at ${pct}% attendance, below the ${minThreshold}% minimum requirement.`
            );
          }
        }
      }
    });
    tx();
    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'MARK_ATTENDANCE',
      entityType: 'attendance',
      entityId: `${subject_id}:${attendance_date}`,
      details: `Recorded ${entries.length} attendance entries for section ${section_id}`,
    });
    return res.status(201).json({ message: `Saved ${entries.length} attendance records.` });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      return res.status(409).json({
        error: `Duplicate attendance prevented: attendance already exists for one or more students on ${attendance_date}.`,
      });
    }
    return res.status(400).json({ error: 'Invalid student, subject, or section reference.' });
  }
});

router.put('/attendance/:id', requireAuth, requireRoles('super_admin', 'dept_admin', 'faculty'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    status: z.enum(['Present', 'Absent', 'Late', 'On Duty']),
    remarks: z.string().min(3, 'Audit remark required when modifying existing attendance'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const db = getDb();
  const existing = db.prepare('SELECT * FROM attendance WHERE id = ?').get(id) as
    | { id: number; student_id: number; subject_id: number; section_id: number; status: string; attendance_date: string }
    | undefined;
  if (!existing) return res.status(404).json({ error: 'Attendance record not found.' });

  if (req.user!.roleSlug === 'faculty') {
    const fac = db.prepare('SELECT id FROM faculty WHERE user_id = ?').get(req.user!.userId) as { id: number } | undefined;
    const assigned = fac
      ? db
          .prepare('SELECT id FROM subject_assignments WHERE faculty_id = ? AND subject_id = ? AND section_id = ?')
          .get(fac.id, existing.subject_id, existing.section_id)
      : null;
    if (!assigned) return res.status(403).json({ error: 'Not authorized to modify attendance for an unassigned subject.' });
  }

  db.prepare(
    "UPDATE attendance SET status = ?, remarks = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(parsed.data.status, sanitizePlainText(parsed.data.remarks), req.user!.userId, id);

  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'EDIT_ATTENDANCE',
    entityType: 'attendance',
    entityId: id,
    details: `Changed ${existing.status} -> ${parsed.data.status} on ${existing.attendance_date} (${parsed.data.remarks})`,
  });

  return res.json({ message: 'Attendance updated and logged to audit history.' });
});

// ==========================================
// EXAMINATIONS & RESULTS MODULE
// ==========================================
router.get('/examinations', requireAuth, (_req, res) => {
  const db = getDb();
  const exams = db
    .prepare(
      `SELECT ex.*, ay.year_label, sem.name as semester_name
       FROM examinations ex
       JOIN academic_years ay ON ex.academic_year_id = ay.id
       JOIN semesters sem ON ex.semester_id = sem.id
       ORDER BY ex.start_date DESC`
    )
    .all();
  const examSubjects = db
    .prepare(
      `SELECT es.*, s.code as subject_code, s.name as subject_name, s.max_internal, s.max_external, s.max_assignment, s.max_practical
       FROM examination_subjects es JOIN subjects s ON es.subject_id = s.id`
    )
    .all();
  return res.json({ examinations: exams, examinationSubjects: examSubjects });
});

router.post('/examinations', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    title: z.string().min(3),
    exam_type: z.enum(['Internal', 'Mid-Term', 'Final', 'Practical', 'Supplementary']),
    academic_year_id: z.coerce.number().int().positive(),
    semester_id: z.coerce.number().int().positive(),
    start_date: z.string().refine(isValidIsoDate, 'Valid start date required'),
    end_date: z.string().refine(isValidIsoDate, 'Valid end date required'),
    subject_ids: z.array(z.coerce.number().int().positive()).optional().default([]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const d = parsed.data;
  const tx = db.transaction(() => {
    const r = db
      .prepare(
        `INSERT INTO examinations (title, exam_type, academic_year_id, semester_id, start_date, end_date, status)
         VALUES (?, ?, ?, ?, ?, ?, 'Scheduled')`
      )
      .run(sanitizePlainText(d.title), d.exam_type, d.academic_year_id, d.semester_id, d.start_date, d.end_date);
    const examId = Number(r.lastInsertRowid);
    const subStmt = db.prepare(
      'INSERT OR IGNORE INTO examination_subjects (examination_id, subject_id, exam_date, max_marks, passing_marks) VALUES (?, ?, ?, 100, 40)'
    );
    for (const sId of d.subject_ids) {
      subStmt.run(examId, sId, d.start_date);
    }
    return examId;
  });
  const examId = tx();
  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'CREATE_EXAMINATION',
    entityType: 'examinations',
    entityId: examId,
    details: d.title,
  });
  return res.status(201).json({ id: examId });
});

router.put('/examinations/:id', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    title: z.string().min(3).optional(),
    exam_type: z.enum(['Internal', 'Mid-Term', 'Final', 'Practical', 'Supplementary']).optional(),
    academic_year_id: z.coerce.number().int().positive().optional(),
    semester_id: z.coerce.number().int().positive().optional(),
    start_date: z.string().refine(isValidIsoDate, 'Valid start date required').optional(),
    end_date: z.string().refine(isValidIsoDate, 'Valid end date required').optional(),
    status: z.enum(['Scheduled', 'Ongoing', 'Completed', 'Published']).optional(),
    subject_ids: z.array(z.coerce.number().int().positive()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const db = getDb();
  const existing = db.prepare('SELECT * FROM examinations WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Examination not found.' });
  const d = parsed.data;
  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE examinations SET title = ?, exam_type = ?, academic_year_id = ?, semester_id = ?, start_date = ?, end_date = ?, status = ?
       WHERE id = ?`
    ).run(
      d.title ? sanitizePlainText(d.title) : existing.title,
      d.exam_type ?? existing.exam_type,
      d.academic_year_id ?? existing.academic_year_id,
      d.semester_id ?? existing.semester_id,
      d.start_date ?? existing.start_date,
      d.end_date ?? existing.end_date,
      d.status ?? existing.status,
      id
    );
    if (d.subject_ids) {
      db.prepare('DELETE FROM examination_subjects WHERE examination_id = ?').run(id);
      const subStmt = db.prepare(
        'INSERT OR IGNORE INTO examination_subjects (examination_id, subject_id, exam_date, max_marks, passing_marks) VALUES (?, ?, ?, 100, 40)'
      );
      for (const sId of d.subject_ids) {
        subStmt.run(id, sId, d.start_date ?? existing.start_date);
      }
    }
  });
  tx();
  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'UPDATE_EXAMINATION',
    entityType: 'examinations',
    entityId: id,
    details: d.title || String(existing.title),
  });
  return res.json({ message: 'Examination updated.' });
});

router.get('/results', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (req.user!.roleSlug === 'student') {
    const stu = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user!.userId) as { id: number } | undefined;
    if (!stu) return res.json({ results: [], leaderboard: [] });
    if (req.query.studentId && Number(req.query.studentId) !== stu.id) {
      return res.status(403).json({ error: 'Access denied: students may only access their own examination results.' });
    }
    conditions.push('r.student_id = ?');
    params.push(stu.id);
    conditions.push('r.is_published = 1');
  } else if (req.query.studentId) {
    conditions.push('r.student_id = ?');
    params.push(Number(req.query.studentId));
  }

  if (req.query.examinationId) {
    conditions.push('r.examination_id = ?');
    params.push(Number(req.query.examinationId));
  }
  if (req.query.subjectId) {
    conditions.push('r.subject_id = ?');
    params.push(Number(req.query.subjectId));
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const results = db
    .prepare(
      `SELECT r.*, ex.title as examination_title, ex.exam_type,
              st.student_uid, st.full_name as student_name,
              sub.code as subject_code, sub.name as subject_name, sub.credits
       FROM results r
       JOIN examinations ex ON r.examination_id = ex.id
       JOIN students st ON r.student_id = st.id
       JOIN subjects sub ON r.subject_id = sub.id
       ${whereSql}
       ORDER BY ex.start_date DESC, st.student_uid ASC, sub.code ASC`
    )
    .all(...params);

  // Rank & SGPA summary for non-students (or self-only for students)
  const leaderboardRaw = db
    .prepare(
      `SELECT st.id as student_id, st.student_uid, st.full_name as student_name,
              COUNT(r.id) as subjects_count,
              ROUND(AVG(r.percentage), 2) as avg_percentage,
              SUM(r.total_marks) as grand_total,
              SUM(r.max_marks) as grand_max
       FROM results r
       JOIN students st ON r.student_id = st.id
       ${req.user!.roleSlug === 'student' ? 'WHERE r.is_published = 1' : ''}
       GROUP BY st.id
       ORDER BY avg_percentage DESC`
    )
    .all() as Array<{
      student_id: number;
      student_uid: string;
      student_name: string;
      subjects_count: number;
      avg_percentage: number;
      grand_total: number;
      grand_max: number;
    }>;

  const leaderboard = leaderboardRaw.map((row, idx) => {
    const studentSubs = db
      .prepare(
        `SELECT r.grade_point, s.credits FROM results r JOIN subjects s ON r.subject_id = s.id WHERE r.student_id = ?`
      )
      .all(row.student_id) as Array<{ grade_point: number; credits: number }>;
    return {
      rank: idx + 1,
      ...row,
      sgpa: calculateSGPA(studentSubs.map((x) => ({ credits: x.credits, gradePoint: x.grade_point }))),
    };
  });

  return res.json({ results, leaderboard });
});

router.post('/results', requireAuth, requireRoles('super_admin', 'dept_admin', 'faculty'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    examination_id: z.coerce.number().int().positive(),
    student_id: z.coerce.number().int().positive(),
    subject_id: z.coerce.number().int().positive(),
    internal_marks: z.coerce.number(),
    external_marks: z.coerce.number(),
    assignment_marks: z.coerce.number(),
    practical_marks: z.coerce.number(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const d = parsed.data;
  const db = getDb();

  const subject = db.prepare('SELECT * FROM subjects WHERE id = ?').get(d.subject_id) as
    | { id: number; max_internal: number; max_external: number; max_assignment: number; max_practical: number }
    | undefined;
  if (!subject) return res.status(404).json({ error: 'Subject not found.' });

  if (req.user!.roleSlug === 'faculty') {
    const fac = db.prepare('SELECT id FROM faculty WHERE user_id = ?').get(req.user!.userId) as { id: number } | undefined;
    const assigned = fac
      ? db.prepare('SELECT id FROM subject_assignments WHERE faculty_id = ? AND subject_id = ?').get(fac.id, d.subject_id)
      : null;
    if (!assigned) return res.status(403).json({ error: 'Access denied: subject not assigned to faculty.' });
  }

  const passingPct = getSettingNumber('passing_percentage', 40);
  let metrics;
  try {
    metrics = calculateResultMetrics({
      internal: d.internal_marks,
      external: d.external_marks,
      assignment: d.assignment_marks,
      practical: d.practical_marks,
      maxInternal: subject.max_internal,
      maxExternal: subject.max_external,
      maxAssignment: subject.max_assignment,
      maxPractical: subject.max_practical,
      passingPct,
    });
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid marks range.' });
  }

  try {
    const r = db
      .prepare(
        `INSERT INTO results (examination_id, student_id, subject_id, internal_marks, external_marks, assignment_marks, practical_marks, total_marks, max_marks, percentage, grade, grade_point, result_status, entered_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        d.examination_id,
        d.student_id,
        d.subject_id,
        d.internal_marks,
        d.external_marks,
        d.assignment_marks,
        d.practical_marks,
        metrics.totalMarks,
        metrics.maxMarks,
        metrics.percentage,
        metrics.grade,
        metrics.gradePoint,
        metrics.resultStatus,
        req.user!.userId
      );

    recordAuditLog({
      userId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'ENTER_RESULT',
      entityType: 'results',
      entityId: Number(r.lastInsertRowid),
      details: `Student ${d.student_id}, Subject ${d.subject_id}: ${metrics.totalMarks}/${metrics.maxMarks} (${metrics.grade})`,
    });

    return res.status(201).json({ id: Number(r.lastInsertRowid), ...metrics });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      return res.status(409).json({ error: 'Duplicate result entry: marks already recorded for this student, subject, and exam.' });
    }
    return res.status(400).json({ error: 'Invalid examination or student reference.' });
  }
});

router.put('/results/:id', requireAuth, requireRoles('super_admin', 'dept_admin', 'faculty'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    internal_marks: z.coerce.number().optional(),
    external_marks: z.coerce.number().optional(),
    assignment_marks: z.coerce.number().optional(),
    practical_marks: z.coerce.number().optional(),
    is_approved: z.boolean().optional(),
    is_published: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const db = getDb();
  const existing = db.prepare('SELECT * FROM results WHERE id = ?').get(id) as
    | {
        id: number;
        examination_id: number;
        student_id: number;
        subject_id: number;
        internal_marks: number;
        external_marks: number;
        assignment_marks: number;
        practical_marks: number;
        is_approved: number;
        is_published: number;
      }
    | undefined;
  if (!existing) return res.status(404).json({ error: 'Result record not found.' });

  const subject = db.prepare('SELECT * FROM subjects WHERE id = ?').get(existing.subject_id) as
    | { id: number; max_internal: number; max_external: number; max_assignment: number; max_practical: number }
    | undefined;
  if (!subject) return res.status(404).json({ error: 'Linked subject not found.' });

  if (req.user!.roleSlug === 'faculty') {
    const fac = db.prepare('SELECT id FROM faculty WHERE user_id = ?').get(req.user!.userId) as { id: number } | undefined;
    const assigned = fac
      ? db.prepare('SELECT id FROM subject_assignments WHERE faculty_id = ? AND subject_id = ?').get(fac.id, existing.subject_id)
      : null;
    if (!assigned) return res.status(403).json({ error: 'Access denied: subject not assigned to faculty.' });
  }

  const d = parsed.data;
  const internalMarks = d.internal_marks ?? existing.internal_marks;
  const externalMarks = d.external_marks ?? existing.external_marks;
  const assignmentMarks = d.assignment_marks ?? existing.assignment_marks;
  const practicalMarks = d.practical_marks ?? existing.practical_marks;

  const passingPct = getSettingNumber('passing_percentage', 40);
  let metrics;
  try {
    metrics = calculateResultMetrics({
      internal: internalMarks,
      external: externalMarks,
      assignment: assignmentMarks,
      practical: practicalMarks,
      maxInternal: subject.max_internal,
      maxExternal: subject.max_external,
      maxAssignment: subject.max_assignment,
      maxPractical: subject.max_practical,
      passingPct,
    });
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid marks range.' });
  }

  const isAdmin = req.user!.roleSlug === 'super_admin' || req.user!.roleSlug === 'dept_admin';
  const nextApproved = isAdmin && d.is_approved !== undefined ? (d.is_approved ? 1 : 0) : existing.is_approved;
  const nextPublished = isAdmin && d.is_published !== undefined ? (d.is_published ? 1 : 0) : existing.is_published;

  db.prepare(
    `UPDATE results SET
       internal_marks = ?, external_marks = ?, assignment_marks = ?, practical_marks = ?,
       total_marks = ?, max_marks = ?, percentage = ?, grade = ?, grade_point = ?, result_status = ?,
       is_approved = ?, is_published = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    internalMarks,
    externalMarks,
    assignmentMarks,
    practicalMarks,
    metrics.totalMarks,
    metrics.maxMarks,
    metrics.percentage,
    metrics.grade,
    metrics.gradePoint,
    metrics.resultStatus,
    nextApproved,
    nextPublished,
    id
  );

  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'UPDATE_RESULT',
    entityType: 'results',
    entityId: id,
    details: `Student ${existing.student_id}, Subject ${existing.subject_id}: ${metrics.totalMarks}/${metrics.maxMarks} (${metrics.grade})`,
  });

  return res.json({ message: 'Result and marksheet updated.', ...metrics });
});

router.post('/results/approve-publish', requireAuth, requireRoles('super_admin', 'dept_admin'), (req: AuthenticatedRequest, res) => {
  const examinationId = Number(req.body?.examination_id);
  const db = getDb();
  const exam = db.prepare('SELECT id, title FROM examinations WHERE id = ?').get(examinationId) as
    | { id: number; title: string }
    | undefined;
  if (!exam) return res.status(404).json({ error: 'Examination not found.' });

  const tx = db.transaction(() => {
    db.prepare("UPDATE results SET is_approved = 1, is_published = 1, approved_by = ?, updated_at = datetime('now') WHERE examination_id = ?").run(
      req.user!.userId,
      examinationId
    );
    db.prepare("UPDATE examinations SET status = 'Published' WHERE id = ?").run(examinationId);
    db.prepare(
      `INSERT INTO notifications (role_target, category, title, message)
       VALUES ('student', 'Result', ?, ?)`
    ).run(`Results Published: ${exam.title}`, `Official marksheets and grades for ${exam.title} are now published.`);
  });
  tx();

  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'PUBLISH_RESULTS',
    entityType: 'examinations',
    entityId: examinationId,
    details: `Approved and published ${exam.title}`,
  });

  return res.json({ message: `${exam.title} results approved and published.` });
});

export default router;
