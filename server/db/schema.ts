import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

let dbInstance: Database.Database | null = null;

export function getDbPath(): string {
  const configured = process.env.DATABASE_PATH || './data/arms_qa.db';
  return path.resolve(process.cwd(), configured);
}

export function getDb(): Database.Database {
  if (dbInstance) return dbInstance;

  const dbPath = getDbPath();
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  dbInstance = new Database(dbPath);
  dbInstance.pragma('journal_mode = WAL');
  dbInstance.pragma('foreign_keys = ON');
  initializeSchema(dbInstance);
  return dbInstance;
}

export function initializeSchema(db: Database.Database): void {
  db.exec(`
    -- 1. roles
    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT,
      permissions_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 2. users
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      last_login_at TEXT,
      reset_token TEXT,
      reset_token_expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id);

    -- 3. academic_years
    CREATE TABLE IF NOT EXISTS academic_years (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      year_label TEXT NOT NULL UNIQUE,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_current INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 4. departments
    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL UNIQUE,
      head_name TEXT,
      description TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 5. courses
    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      duration_years INTEGER NOT NULL DEFAULT 4,
      total_semesters INTEGER NOT NULL DEFAULT 8,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_courses_dept ON courses(department_id);

    -- 6. semesters
    CREATE TABLE IF NOT EXISTS semesters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      semester_number INTEGER NOT NULL,
      name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(academic_year_id, semester_number)
    );

    -- 7. sections
    CREATE TABLE IF NOT EXISTS sections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 60,
      class_advisor TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(course_id, semester_id, name)
    );

    -- 8. subjects
    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
      code TEXT NOT NULL UNIQUE,
      short_code TEXT DEFAULT '',
      name TEXT NOT NULL,
      credits INTEGER NOT NULL DEFAULT 4,
      max_internal INTEGER NOT NULL DEFAULT 30,
      max_external INTEGER NOT NULL DEFAULT 50,
      max_assignment INTEGER NOT NULL DEFAULT 10,
      max_practical INTEGER NOT NULL DEFAULT 10,
      room_allocation TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_subjects_course_sem ON subjects(course_id, semester_id);

    -- 9. faculty
    CREATE TABLE IF NOT EXISTS faculty (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      employee_code TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
      designation TEXT NOT NULL DEFAULT 'Assistant Professor',
      qualification TEXT,
      joined_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_faculty_dept ON faculty(department_id);

    -- 10. students
    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      student_uid TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT,
      gender TEXT DEFAULT 'Other',
      date_of_birth TEXT,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE RESTRICT,
      semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE RESTRICT,
      section_id INTEGER NOT NULL REFERENCES sections(id) ON DELETE RESTRICT,
      admission_year INTEGER NOT NULL DEFAULT 2025,
      guardian_name TEXT,
      address TEXT,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_students_dept_sec ON students(department_id, section_id);
    CREATE INDEX IF NOT EXISTS idx_students_uid ON students(student_uid);

    -- 11. subject_assignments
    CREATE TABLE IF NOT EXISTS subject_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      faculty_id INTEGER NOT NULL REFERENCES faculty(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      section_id INTEGER NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(faculty_id, subject_id, section_id, academic_year_id)
    );

    -- 12. attendance
    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      section_id INTEGER NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
      faculty_id INTEGER REFERENCES faculty(id) ON DELETE SET NULL,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Present', 'Absent', 'Late', 'On Duty')),
      remarks TEXT,
      recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(student_id, subject_id, attendance_date)
    );
    CREATE INDEX IF NOT EXISTS idx_attendance_student ON attendance(student_id);
    CREATE INDEX IF NOT EXISTS idx_attendance_subject_date ON attendance(subject_id, attendance_date);

    -- 13. examinations
    CREATE TABLE IF NOT EXISTS examinations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      exam_type TEXT NOT NULL CHECK (exam_type IN ('Internal', 'Mid-Term', 'Final', 'Practical', 'Supplementary')),
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Scheduled', 'Ongoing', 'Completed', 'Published')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 14. examination_subjects
    CREATE TABLE IF NOT EXISTS examination_subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      examination_id INTEGER NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      exam_date TEXT NOT NULL,
      max_marks INTEGER NOT NULL DEFAULT 100,
      passing_marks INTEGER NOT NULL DEFAULT 40,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(examination_id, subject_id)
    );

    -- 15. results
    CREATE TABLE IF NOT EXISTS results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      examination_id INTEGER NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      internal_marks REAL NOT NULL DEFAULT 0,
      external_marks REAL NOT NULL DEFAULT 0,
      assignment_marks REAL NOT NULL DEFAULT 0,
      practical_marks REAL NOT NULL DEFAULT 0,
      total_marks REAL NOT NULL DEFAULT 0,
      max_marks REAL NOT NULL DEFAULT 100,
      percentage REAL NOT NULL DEFAULT 0,
      grade TEXT NOT NULL,
      grade_point REAL NOT NULL DEFAULT 0,
      result_status TEXT NOT NULL CHECK (result_status IN ('Pass', 'Fail')),
      is_approved INTEGER NOT NULL DEFAULT 0,
      is_published INTEGER NOT NULL DEFAULT 0,
      entered_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(examination_id, student_id, subject_id)
    );
    CREATE INDEX IF NOT EXISTS idx_results_student ON results(student_id);
    CREATE INDEX IF NOT EXISTS idx_results_exam ON results(examination_id);

    -- 16. test_plans
    CREATE TABLE IF NOT EXISTS test_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      version TEXT NOT NULL DEFAULT '1.0',
      objective TEXT NOT NULL,
      scope TEXT NOT NULL,
      strategy TEXT NOT NULL,
      environment TEXT NOT NULL,
      entry_criteria TEXT NOT NULL,
      exit_criteria TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 17. test_suites
    CREATE TABLE IF NOT EXISTS test_suites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      test_plan_id INTEGER REFERENCES test_plans(id) ON DELETE SET NULL,
      suite_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      testing_type TEXT NOT NULL CHECK (testing_type IN ('Unit', 'Integration', 'Functional', 'System', 'Regression', 'Performance', 'Security', 'Usability', 'Acceptance')),
      description TEXT,
      automation_tool TEXT DEFAULT 'Built-in Runner / Pytest',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 18. test_cases
    CREATE TABLE IF NOT EXISTS test_cases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      case_code TEXT NOT NULL UNIQUE,
      suite_id INTEGER REFERENCES test_suites(id) ON DELETE SET NULL,
      requirement_id TEXT NOT NULL DEFAULT 'REQ-01',
      scenario TEXT NOT NULL,
      description TEXT NOT NULL,
      preconditions TEXT NOT NULL,
      test_steps TEXT NOT NULL,
      test_input_data TEXT NOT NULL,
      expected_result TEXT NOT NULL,
      actual_result TEXT DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'High' CHECK (priority IN ('Critical', 'High', 'Medium', 'Low')),
      test_type TEXT NOT NULL DEFAULT 'Functional' CHECK (test_type IN ('Unit', 'Integration', 'Functional', 'System', 'Regression', 'Performance', 'Security', 'Usability', 'Acceptance')),
      execution_status TEXT NOT NULL DEFAULT 'Not Executed' CHECK (execution_status IN ('Not Executed', 'Passed', 'Failed', 'Blocked', 'Retest Required')),
      assigned_to TEXT DEFAULT 'QA Engineer',
      last_executed_by TEXT,
      last_executed_at TEXT,
      remarks TEXT DEFAULT '',
      is_automated INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_test_cases_status ON test_cases(execution_status);
    CREATE INDEX IF NOT EXISTS idx_test_cases_type ON test_cases(test_type);

    -- 19. test_executions
    CREATE TABLE IF NOT EXISTS test_executions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      test_case_id INTEGER REFERENCES test_cases(id) ON DELETE CASCADE,
      suite_id INTEGER REFERENCES test_suites(id) ON DELETE SET NULL,
      run_batch_id TEXT NOT NULL,
      execution_mode TEXT NOT NULL DEFAULT 'Manual' CHECK (execution_mode IN ('Manual', 'Automated')),
      status TEXT NOT NULL CHECK (status IN ('Passed', 'Failed', 'Blocked', 'Retest Required')),
      actual_result TEXT NOT NULL,
      duration_ms REAL NOT NULL DEFAULT 0,
      executed_by TEXT NOT NULL,
      environment TEXT NOT NULL DEFAULT 'Node 22 / SQLite / Port 3000',
      coverage_pct REAL,
      remarks TEXT,
      executed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_test_exec_case ON test_executions(test_case_id);
    CREATE INDEX IF NOT EXISTS idx_test_exec_date ON test_executions(executed_at);

    -- 20. defects
    CREATE TABLE IF NOT EXISTS defects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      defect_code TEXT NOT NULL UNIQUE,
      test_case_id INTEGER REFERENCES test_cases(id) ON DELETE SET NULL,
      test_execution_id INTEGER REFERENCES test_executions(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      steps_to_reproduce TEXT NOT NULL,
      expected_behavior TEXT NOT NULL,
      actual_behavior TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('Critical', 'High', 'Medium', 'Low')),
      priority TEXT NOT NULL CHECK (priority IN ('P1', 'P2', 'P3', 'P4')),
      status TEXT NOT NULL DEFAULT 'New' CHECK (status IN ('New', 'Open', 'In Progress', 'Fixed', 'Retest', 'Reopened', 'Closed')),
      module_name TEXT NOT NULL DEFAULT 'General',
      assigned_developer TEXT NOT NULL DEFAULT 'Backend Engineering',
      assigned_tester TEXT NOT NULL DEFAULT 'QA Lead',
      resolution_details TEXT DEFAULT '',
      retesting_status TEXT DEFAULT 'Pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      closed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_defects_status ON defects(status);
    CREATE INDEX IF NOT EXISTS idx_defects_severity ON defects(severity);

    -- 21. defect_comments
    CREATE TABLE IF NOT EXISTS defect_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      defect_id INTEGER NOT NULL REFERENCES defects(id) ON DELETE CASCADE,
      author_name TEXT NOT NULL,
      author_role TEXT NOT NULL,
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 22. test_evidence
    CREATE TABLE IF NOT EXISTS test_evidence (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      test_case_id INTEGER REFERENCES test_cases(id) ON DELETE CASCADE,
      test_execution_id INTEGER REFERENCES test_executions(id) ON DELETE CASCADE,
      defect_id INTEGER REFERENCES defects(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      uploaded_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 23. notifications
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      role_target TEXT,
      category TEXT NOT NULL CHECK (category IN ('Attendance', 'Result', 'TestAssignment', 'TestFailure', 'Defect', 'Announcement')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);

    -- 24. audit_logs
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_email TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details TEXT,
      ip_address TEXT DEFAULT '127.0.0.1',
      status TEXT NOT NULL DEFAULT 'Success',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

    -- Supporting System Configuration, Academic Calendar & Editable QA Topics/Subtopics
    CREATE TABLE IF NOT EXISTS academic_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      description TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS academic_calendar (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      event_type TEXT NOT NULL CHECK (event_type IN ('Semester', 'Examination', 'Holiday', 'Audit', 'QA Milestone')),
      event_date TEXT NOT NULL,
      description TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS qa_topics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL CHECK (category IN ('Methodology', 'SRS Topic', 'Academic Topic')),
      topic_code TEXT NOT NULL,
      title TEXT NOT NULL,
      subtopic TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Safe forward-compatible column checks for pre-existing local SQLite databases
  const ensureColumn = (table: string, col: string, ddl: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
    }
  };
  ensureColumn('sections', 'class_advisor', "class_advisor TEXT DEFAULT ''");
  ensureColumn('subjects', 'short_code', "short_code TEXT DEFAULT ''");
  ensureColumn('subjects', 'room_allocation', "room_allocation TEXT DEFAULT ''");
}
