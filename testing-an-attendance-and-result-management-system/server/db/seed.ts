import { getDb } from './schema.ts';
import { hashPassword } from '../utils/auth.ts';
import { calculateResultMetrics } from '../utils/domainLogic.ts';

function seedQaTopicsIfEmpty(): void {
  const db = getDb();
  const count = (db.prepare('SELECT COUNT(*) as c FROM qa_topics').get() as { c: number }).c;
  if (count > 0) return;

  const stmt = db.prepare(
    `INSERT INTO qa_topics (category, topic_code, title, subtopic, description, sort_order)
     VALUES (?, ?, ?, ?, ?, ?)`
  );

  const topics: Array<[string, string, string, string, string, number]> = [
    ['Methodology', 'METH-01', 'Unit Testing', 'Attendance, Grade & SGPA Pure Logic', 'Individual domain functions: attendance %, grade equivalence partitions, SGPA, ISO date validation, and scrypt password hashing.', 1],
    ['Methodology', 'METH-02', 'Integration Testing', 'REST API & SQLite FK Integrity', 'Frontend-backend REST communication, API-database foreign keys, composite unique constraints, and atomic rollbacks.', 2],
    ['Methodology', 'METH-03', 'Functional Testing', '5CSE24 Attendance & Marks Workflows', 'End-to-end feature verification: SRN student registration, attendance marking, marksheet entry, and shortage alerts.', 3],
    ['Methodology', 'METH-04', 'System Testing', 'Multi-Role Workflows & Reports', 'Complete system behavior across multi-role workflows, PDF/Excel report generation, and transaction boundaries.', 4],
    ['Methodology', 'METH-05', 'Regression Testing', 'Automated Baseline Re-Verification', 'Re-executing baseline test cases after fixes to verify no previously working attendance or marksheet features regressed.', 5],
    ['Methodology', 'METH-06', 'Performance Testing', 'Concurrent Throughput & Latency SLA', 'Concurrent virtual user HTTP throughput, p95 response latency SLAs (<250ms), and memory usage profiling.', 6],
    ['Methodology', 'METH-07', 'Security Testing', 'OWASP Auth, RBAC, IDOR & Injection', 'OWASP verification: JWT enforcement, RBAC, IDOR prevention, SQL injection blocking, XSS sanitization, and lockouts.', 7],
    ['Methodology', 'METH-08', 'Usability Testing', 'Accessible Contrast & Academic UX', 'Navigation clarity, responsive layouts, WCAG AA contrast over campus backdrop, validation messages, and theme parity.', 8],
    ['Methodology', 'METH-09', 'Acceptance Testing', 'Institutional UAT Sign-Off', 'UAT sign-off against institutional rules for Super Admin, Dept Admin, Faculty, Student (SRN), and Software Tester personas.', 9],
    ['SRS Topic', 'REQ-AUTH-01..02', '1. Authentication & RBAC', 'JWT Sessions, scrypt Hashing & Lockout', 'All endpoints require JWT Bearer authentication. Passwords hashed using scrypt with unique per-user salts. Repeated invalid attempts trigger temporary lockout.', 10],
    ['SRS Topic', 'REQ-ATT-01..04', '2. Attendance Integrity', 'Percentage Formula, Uniqueness & Shortage', 'Attendance % = (Present / Conducted) * 100. Composite unique key prevents duplicate daily entries per SRN student/subject. Students below configurable 75% trigger shortage alerts.', 11],
    ['SRS Topic', 'REQ-RES-01..04', '3. Examination & Marksheets', 'Bounds Checking, Editing & SGPA Calculation', 'Marks entry and editing validate internal, external, assignment, and practical upper bounds and reject negative marks. SGPA computed via credit-weighted grade points.', 12],
    ['SRS Topic', 'REQ-SEC-01..02', '4. Security & Reliability', 'Parameterized SQL, IDOR Guards & Atomic TX', 'Parameterized queries block SQL injection, React bindings prevent XSS, IDOR checks isolate student SRN records, and bulk imports run inside atomic SQL transactions.', 13],
  ];

  const tx = db.transaction(() => {
    for (const row of topics) {
      stmt.run(...row);
    }
  });
  tx();
}

export function seedDatabaseIfEmpty(): void {
  const db = getDb();
  const existingRoles = db.prepare('SELECT COUNT(*) as count FROM roles').get() as { count: number };
  const legacyStudents = db
    .prepare("SELECT COUNT(*) as count FROM students WHERE student_uid LIKE 'STU2026%'")
    .get() as { count: number };

  if (existingRoles.count > 0 && legacyStudents.count === 0) {
    seedQaTopicsIfEmpty();
    return;
  }

  const tx = db.transaction(() => {
    // If legacy sample dataset exists, wipe cleanly in dependency order to replace with 5CSE24 dataset
    if (existingRoles.count > 0) {
      const clearTables = [
        'test_evidence',
        'defect_comments',
        'defects',
        'test_executions',
        'test_cases',
        'test_suites',
        'test_plans',
        'results',
        'examination_subjects',
        'examinations',
        'attendance',
        'subject_assignments',
        'students',
        'faculty',
        'subjects',
        'sections',
        'semesters',
        'courses',
        'departments',
        'academic_years',
        'notifications',
        'audit_logs',
        'academic_calendar',
        'academic_settings',
        'qa_topics',
        'users',
        'roles',
      ];
      for (const tbl of clearTables) {
        db.prepare(`DELETE FROM ${tbl}`).run();
      }
      db.prepare('DELETE FROM sqlite_sequence').run();
    }

    // 1. Roles
    const roleStmt = db.prepare(
      'INSERT INTO roles (name, slug, description, permissions_json) VALUES (?, ?, ?, ?)'
    );
    roleStmt.run(
      'Super Administrator',
      'super_admin',
      'Full institutional governance, user permissions, backups, and QA oversight.',
      JSON.stringify(['*'])
    );
    roleStmt.run(
      'Department Administrator',
      'dept_admin',
      'Departmental student, faculty, subject, examination, and attendance management.',
      JSON.stringify(['academics', 'students', 'faculty', 'attendance', 'examinations', 'results', 'reports'])
    );
    roleStmt.run(
      'Faculty',
      'faculty',
      'Subject attendance entry, internal/exam marks entry, and student monitoring.',
      JSON.stringify(['attendance.write', 'results.write', 'students.read', 'subjects.read'])
    );
    roleStmt.run(
      'Student',
      'student',
      'Personal attendance tracking, shortage notifications, and published results.',
      JSON.stringify(['self.attendance', 'self.results', 'notifications.read'])
    );
    roleStmt.run(
      'Software Tester',
      'tester',
      'QA workbench, test case management, automated suites, defects, and test reports.',
      JSON.stringify(['testing', 'test_cases', 'test_execution', 'automation', 'defects', 'reports'])
    );

    const roleMap = new Map<string, number>();
    for (const row of db.prepare('SELECT id, slug FROM roles').all() as Array<{ id: number; slug: string }>) {
      roleMap.set(row.slug, row.id);
    }

    // 2. Institutional & Demo Users (all demo accounts share DemoPass@2026)
    const demoPassHash = hashPassword('DemoPass@2026');
    const userStmt = db.prepare(
      `INSERT INTO users (role_id, full_name, email, password_hash, is_active, last_login_at)
       VALUES (?, ?, ?, ?, 1, datetime('now', '-1 day'))`
    );

    const superAdminId = Number(
      userStmt.run(roleMap.get('super_admin'), 'Dr. Aravind Rao', 'admin@arms-qa.edu', demoPassHash).lastInsertRowid
    );
    const deptAdminId = Number(
      userStmt.run(roleMap.get('dept_admin'), 'Prof. Meera Nair', 'deptadmin@arms-qa.edu', demoPassHash).lastInsertRowid
    );
    // Link demo Faculty login to 5CSE24 Class Advisor & ML Faculty Preetheshnaatha S R
    const facultyUserId1 = Number(
      userStmt.run(roleMap.get('faculty'), 'Preetheshnaatha S R', 'faculty@arms-qa.edu', demoPassHash).lastInsertRowid
    );
    const facultyUserId2 = Number(
      userStmt.run(roleMap.get('faculty'), 'Vijayalakshmi H R', 'vijayalakshmi.hr@arms-qa.edu', demoPassHash).lastInsertRowid
    );
    // Link demo Student login to first 5CSE24 SRN student (24SUUBECS1388)
    const studentUserId1 = Number(
      userStmt.run(roleMap.get('student'), 'NUTHAN GOWDA S P', 'student@arms-qa.edu', demoPassHash).lastInsertRowid
    );
    const testerUserId = Number(
      userStmt.run(roleMap.get('tester'), 'Rohan Deshmukh', 'tester@arms-qa.edu', demoPassHash).lastInsertRowid
    );

    // 3. Academic Years
    const ay1Id = Number(
      db
        .prepare('INSERT INTO academic_years (year_label, start_date, end_date, is_current) VALUES (?, ?, ?, ?)')
        .run('2025-2026', '2025-08-01', '2026-05-31', 0).lastInsertRowid
    );
    const ay2Id = Number(
      db
        .prepare('INSERT INTO academic_years (year_label, start_date, end_date, is_current) VALUES (?, ?, ?, ?)')
        .run('2026-2027', '2026-08-01', '2027-05-31', 1).lastInsertRowid
    );

    // 4. Departments
    const deptStmt = db.prepare('INSERT INTO departments (code, name, head_name, description) VALUES (?, ?, ?, ?)');
    const cseId = Number(
      deptStmt.run('CSE', 'Computer Science & Engineering', 'DR. RAGHAVENDRARAO B', 'Department of Computer Science & Engineering — 5CSE24 Semester V').lastInsertRowid
    );

    // 5. Courses
    const courseStmt = db.prepare(
      'INSERT INTO courses (department_id, code, name, duration_years, total_semesters) VALUES (?, ?, ?, ?, ?)'
    );
    const beCseId = Number(courseStmt.run(cseId, 'BE-CSE', 'B.E. Computer Science & Engineering', 4, 8).lastInsertRowid);

    // 6. Semesters
    const semStmt = db.prepare(
      'INSERT INTO semesters (academic_year_id, semester_number, name, start_date, end_date, is_active) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const sem5Id = Number(semStmt.run(ay2Id, 5, 'Semester V', '2026-08-01', '2026-12-20', 1).lastInsertRowid);
    semStmt.run(ay1Id, 4, 'Semester IV', '2026-01-10', '2026-05-25', 0);

    // 7. Sections (5CSE24 with Class Advisor Preetheshnaatha S R)
    const secStmt = db.prepare('INSERT INTO sections (course_id, semester_id, name, capacity, class_advisor) VALUES (?, ?, ?, ?, ?)');
    const sec5Cse24Id = Number(secStmt.run(beCseId, sem5Id, '5CSE24', 65, 'Preetheshnaatha S R').lastInsertRowid);

    // 8. 5CSE24 Subjects & Lab Allocations (from Course Allocation sheet)
    const subStmt = db.prepare(
      `INSERT INTO subjects (department_id, course_id, semester_id, code, short_code, name, credits, max_internal, max_external, max_assignment, max_practical, room_allocation)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const subCctId = Number(subStmt.run(cseId, beCseId, sem5Id, '24BECSE501', 'CCT', 'Cloud Computing Technology', 4, 30, 50, 10, 10, 'A404 / A409').lastInsertRowid);
    const subBdtId = Number(subStmt.run(cseId, beCseId, sem5Id, '24BECSE502', 'BDT', 'Big Data Tools and Techniques', 4, 30, 50, 10, 10, 'A403 / A409').lastInsertRowid);
    const subMlId = Number(subStmt.run(cseId, beCseId, sem5Id, '24BECSE503', 'ML', 'Machine Learning', 4, 30, 50, 10, 10, 'A409').lastInsertRowid);
    const subFlatId = Number(subStmt.run(cseId, beCseId, sem5Id, '24BECSE504', 'FLAT', 'Formal Languages and Automata Theory', 4, 30, 50, 10, 10, 'A409').lastInsertRowid);
    const subDmId = Number(subStmt.run(cseId, beCseId, sem5Id, '24BECSE505', 'DM', 'Digital Marketing', 3, 30, 50, 10, 10, 'A409').lastInsertRowid);
    const subPehvId = Number(subStmt.run(cseId, beCseId, sem5Id, '24BECSE506', 'PEHV', 'Professional Ethics and Human Values', 2, 30, 50, 10, 10, 'A409').lastInsertRowid);
    const subDwmId = Number(subStmt.run(cseId, beCseId, sem5Id, '24BECSE521', 'DWM', 'Data Mining and Wrangling (Prof. Elective II)', 3, 30, 50, 10, 10, '407 / A407').lastInsertRowid);
    const subStId = Number(subStmt.run(cseId, beCseId, sem5Id, '25BECSE522', 'ST', 'Software Testing (Prof. Elective II)', 3, 30, 50, 10, 10, 'A409').lastInsertRowid);
    const subFodId = Number(subStmt.run(cseId, beCseId, sem5Id, '25BECSE533', 'FOD', 'Foundations of DevOps (Prof. Elective III)', 3, 30, 50, 10, 10, 'A404 / A409').lastInsertRowid);
    const subCctlId = Number(subStmt.run(cseId, beCseId, sem5Id, '24BECSE501-LAB', 'CCTL', 'Cloud Computing Technology Lab (24BECSE501)', 2, 30, 50, 10, 10, 'A321 (B1) / A408 (B2)').lastInsertRowid);
    const subBdtlId = Number(subStmt.run(cseId, beCseId, sem5Id, '24BECSE502-LAB', 'BDTL', 'Big Data Tools and Techniques Lab (24BECSE502)', 2, 30, 50, 10, 10, 'A41 (B1) / A42 (B2)').lastInsertRowid);
    const subMllId = Number(subStmt.run(cseId, beCseId, sem5Id, '24BECSE503-LAB', 'MLL', 'Machine Learning Lab (24BECSE503)', 2, 30, 50, 10, 10, 'A322 (B1/B2)').lastInsertRowid);
    const subVapId = Number(subStmt.run(cseId, beCseId, sem5Id, '24BECSE507', 'VAP', 'Value Added Program-I', 1, 30, 50, 10, 10, 'A407 / HRD3 / HRD6').lastInsertRowid);
    const subPwmId = Number(subStmt.run(cseId, beCseId, sem5Id, 'PWM', 'PWM', 'Proctor Ward Meeting', 1, 30, 50, 10, 10, 'A409').lastInsertRowid);

    // 9. Faculty Roster for 5CSE24
    const facStmt = db.prepare(
      `INSERT INTO faculty (user_id, employee_code, full_name, email, phone, department_id, designation, qualification, joined_date, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')`
    );
    const facLokeshId = Number(facStmt.run(null, 'FAC5CSE01', 'LOKESH HD', 'lokesh.hd@arms-qa.edu', '+91-9845020101', cseId, 'Associate Professor', 'M.Tech CSE', '2018-07-10').lastInsertRowid);
    const facRaghavendraId = Number(facStmt.run(null, 'FAC5CSE02', 'DR. RAGHAVENDRARAO B', 'raghavendrarao.b@arms-qa.edu', '+91-9845020102', cseId, 'Professor & HOD', 'Ph.D. CSE', '2014-06-01').lastInsertRowid);
    const facPreethId = Number(facStmt.run(facultyUserId1, 'FAC5CSE03', 'Preetheshnaatha S R', 'faculty@arms-qa.edu', '+91-9845020103', cseId, 'Assistant Professor & Class Advisor (5CSE24)', 'M.Tech CSE', '2020-08-12').lastInsertRowid);
    const facDeepashreeId = Number(facStmt.run(null, 'FAC5CSE04', 'Deepashree H L', 'deepashree.hl@arms-qa.edu', '+91-9845020104', cseId, 'Assistant Professor', 'M.Tech CSE', '2021-02-01').lastInsertRowid);
    const facBhavyaId = Number(facStmt.run(null, 'FAC5CSE05', 'Bhavya A', 'bhavya.a@arms-qa.edu', '+91-9845020105', cseId, 'Assistant Professor', 'M.Tech', '2021-08-16').lastInsertRowid);
    const facNikithaId = Number(facStmt.run(null, 'FAC5CSE06', 'Nikitha K', 'nikitha.k@arms-qa.edu', '+91-9845020106', cseId, 'Assistant Professor', 'M.Tech', '2022-01-10').lastInsertRowid);
    const facShivakumaraId = Number(facStmt.run(null, 'FAC5CSE07', 'Shivakumara B', 'shivakumara.b@arms-qa.edu', '+91-9845020107', cseId, 'Associate Professor', 'M.Tech CSE', '2019-07-22').lastInsertRowid);
    const facVijayalakshmiId = Number(facStmt.run(facultyUserId2, 'FAC5CSE08', 'Vijayalakshmi H R', 'vijayalakshmi.hr@arms-qa.edu', '+91-9845020108', cseId, 'Associate Professor', 'M.Tech Software Engineering', '2019-09-01').lastInsertRowid);
    const facShruthiId = Number(facStmt.run(null, 'FAC5CSE09', 'Shruthi', 'shruthi@arms-qa.edu', '+91-9845020109', cseId, 'Assistant Professor', 'M.Tech CSE', '2022-03-14').lastInsertRowid);
    const facIndranilId = Number(facStmt.run(null, 'FAC5CSE10', 'Indranil Rakshith (B1)', 'indranil.r@arms-qa.edu', '+91-9845020110', cseId, 'Assistant Professor', 'M.Tech Cloud Systems', '2023-01-05').lastInsertRowid);
    const facChandanId = Number(facStmt.run(null, 'FAC5CSE11', 'Chandan Gowda BM (B2)', 'chandan.bm@arms-qa.edu', '+91-9845020111', cseId, 'Assistant Professor', 'M.Tech CSE', '2023-02-10').lastInsertRowid);
    const facDurgaId = Number(facStmt.run(null, 'FAC5CSE12', 'T Durga Prasad (B2)', 'durgaprasad.t@arms-qa.edu', '+91-9845020112', cseId, 'Assistant Professor', 'M.Tech Big Data', '2022-09-01').lastInsertRowid);
    const facKruthikaId = Number(facStmt.run(null, 'FAC5CSE13', 'Kruthika G C (B1)', 'kruthika.gc@arms-qa.edu', '+91-9845020113', cseId, 'Assistant Professor', 'M.Tech CSE', '2023-04-01').lastInsertRowid);
    const facPrabodhId = Number(facStmt.run(null, 'FAC5CSE14', 'Prabodh C P (B1)', 'prabodh.cp@arms-qa.edu', '+91-9845020114', cseId, 'Assistant Professor', 'M.Tech ML', '2022-11-15').lastInsertRowid);
    const facAkshithaId = Number(facStmt.run(null, 'FAC5CSE15', 'Akshitha (B2)', 'akshitha@arms-qa.edu', '+91-9845020115', cseId, 'Assistant Professor', 'M.Tech AI & ML', '2023-06-01').lastInsertRowid);
    const facCtvaId = Number(facStmt.run(null, 'FAC5CSE16', 'CTVA1 (HRD3) / CTVA2 (HRD6)', 'ctva.hrd@arms-qa.edu', '+91-9845020116', cseId, 'Training Faculty', 'Value Added Programs', '2023-07-01').lastInsertRowid);
    const facMuthuId = Number(facStmt.run(null, 'FAC5CSE17', 'Muthupandian V (P1)', 'muthupandian.v@arms-qa.edu', '+91-9845020117', cseId, 'Proctor / Faculty', 'M.Tech CSE', '2021-06-15').lastInsertRowid);
    const facManasaId = Number(facStmt.run(null, 'FAC5CSE18', 'Manasa P M (P2)', 'manasa.pm@arms-qa.edu', '+91-9845020118', cseId, 'Proctor / Faculty', 'M.Tech CSE', '2022-07-01').lastInsertRowid);

    // 10. Subject Assignments for Section 5CSE24
    // Note: faculty@arms-qa.edu (Preetheshnaatha S R) is assigned to 24BECSE503 (ML) and 24BECSE503-LAB (MLL),
    // and intentionally NOT assigned to 24BECSE501 (CCT) so RBAC ownership guard tests remain strict & accurate!
    const assignStmt = db.prepare(
      'INSERT INTO subject_assignments (faculty_id, subject_id, section_id, academic_year_id) VALUES (?, ?, ?, ?)'
    );
    assignStmt.run(facLokeshId, subCctId, sec5Cse24Id, ay2Id);
    assignStmt.run(facRaghavendraId, subBdtId, sec5Cse24Id, ay2Id);
    assignStmt.run(facPreethId, subMlId, sec5Cse24Id, ay2Id);
    assignStmt.run(facDeepashreeId, subFlatId, sec5Cse24Id, ay2Id);
    assignStmt.run(facBhavyaId, subDmId, sec5Cse24Id, ay2Id);
    assignStmt.run(facNikithaId, subPehvId, sec5Cse24Id, ay2Id);
    assignStmt.run(facShivakumaraId, subDwmId, sec5Cse24Id, ay2Id);
    assignStmt.run(facVijayalakshmiId, subStId, sec5Cse24Id, ay2Id);
    assignStmt.run(facShruthiId, subFodId, sec5Cse24Id, ay2Id);
    assignStmt.run(facIndranilId, subCctlId, sec5Cse24Id, ay2Id);
    assignStmt.run(facChandanId, subCctlId, sec5Cse24Id, ay2Id);
    assignStmt.run(facShivakumaraId, subBdtlId, sec5Cse24Id, ay2Id);
    assignStmt.run(facKruthikaId, subBdtlId, sec5Cse24Id, ay2Id);
    assignStmt.run(facDurgaId, subBdtlId, sec5Cse24Id, ay2Id);
    assignStmt.run(facPreethId, subMllId, sec5Cse24Id, ay2Id);
    assignStmt.run(facPrabodhId, subMllId, sec5Cse24Id, ay2Id);
    assignStmt.run(facAkshithaId, subMllId, sec5Cse24Id, ay2Id);
    assignStmt.run(facCtvaId, subVapId, sec5Cse24Id, ay2Id);
    assignStmt.run(facMuthuId, subPwmId, sec5Cse24Id, ay2Id);
    assignStmt.run(facManasaId, subPwmId, sec5Cse24Id, ay2Id);

    // 11. Exact 57 SRN Students (Rows 4..60 from section roll sheet, keeping SRN values intact)
    const srnRows: Array<[string, string, string]> = [
      ['24SUUBECS1388', 'NUTHAN GOWDA S P', 'Male'],
      ['24SUUBECS1389', 'NUTHAN PRASAD K G', 'Male'],
      ['24SUUBECS1390', 'OJUS ANIL NAIK', 'Male'],
      ['24SUUBECS1391', 'OMKAR UDAS THAKARKAR', 'Male'],
      ['24SUUBECS1393', 'P AMRUTHA VARSHINI', 'Female'],
      ['24SUUBECS1394', 'P HEMANTH KUMAR', 'Male'],
      ['24SUUBECS1395', 'P SAHANA', 'Female'],
      ['24SUUBECS1396', 'PAAVANI JAYRAM', 'Female'],
      ['24SUUBECS1397', 'P KOMAL KUMAR', 'Male'],
      ['24SUUBECS1398', 'PADMALATHA H N', 'Female'],
      ['24SUUBECS1399', 'PADMASHREE K V', 'Female'],
      ['24SUUBECS1401', 'PALLA VENKATA MAHESH', 'Male'],
      ['24SUUBECS1402', 'PALLAVI D N', 'Female'],
      ['24SUUBECS1403', 'PALLAVI K', 'Female'],
      ['24SUUBECS1404', 'PALLAVI M', 'Female'],
      ['24SUUBECS1405', 'PALLAVI PATIL', 'Female'],
      ['24SUUBECS1407', 'PALLAVI S K', 'Female'],
      ['24SUUBECS1408', 'PALLAVI T B', 'Female'],
      ['24SUUBECS1409', 'PAMPAPATI', 'Male'],
      ['24SUUBECS1410', 'PANDITI SRESTI RAHUL', 'Male'],
      ['24SUUBECS1411', 'PANIBHUSHAN AARADHYA', 'Male'],
      ['24SUUBECS1412', 'PANIKKUNTA JASSMITHA', 'Female'],
      ['24SUUBECS1413', 'PANKAJ GONDA S', 'Male'],
      ['24SUUBECS1414', 'PARIKSHITH K R', 'Male'],
      ['24SUUBECS1415', 'PARNIKA M', 'Female'],
      ['24SUUBECS1416', 'PASALA RAVISANKAR', 'Male'],
      ['24SUUBECS1417', 'PASUPULA KIRANKUMAR', 'Male'],
      ['24SUUBECS1418', 'PATAN MOHAMMED GAYAZ', 'Male'],
      ['24SUUBECS1419', 'PATHI RAJESH', 'Male'],
      ['24SUUBECS1420', 'PAVAN B R', 'Male'],
      ['24SUUBECS1421', 'PAVAN D', 'Male'],
      ['24SUUBECS1422', 'PAVAN D G', 'Male'],
      ['24SUUBECS1423', 'PAVAN G M', 'Male'],
      ['24SUUBECS1424', 'PAVAN GOWDA M S', 'Male'],
      ['24SUUBECS1425', 'PAVAN H D', 'Male'],
      ['24SUUBECS1426', 'PAVAN H G', 'Male'],
      ['24SUUBECS1427', 'PAVAN K', 'Male'],
      ['24SUUBECS1428', 'PAVAN K', 'Male'],
      ['24SUUBECS1429', 'PAVAN K Y', 'Male'],
      ['24SUUBECS1430', 'PAVAN KUMAR', 'Male'],
      ['24SUUBECS1431', 'PAVAN KUMAR L', 'Male'],
      ['24SUUBECS1432', 'PAVAN KUMAR S', 'Male'],
      ['24SUUBECS1433', 'PAVAN KUMAR S', 'Male'],
      ['24SUUBECS1434', 'PAVAN KUMAR U', 'Male'],
      ['24SUUBECS1436', 'PAVAN N', 'Male'],
      ['24SUUBECS1437', 'PAVANA H', 'Female'],
      ['24SUUBECS1438', 'PAVAN M C', 'Male'],
      ['24SUUBECS1439', 'PAVANI', 'Female'],
      ['24SUUBECS1440', 'PAVANI M S', 'Female'],
      ['24SUUBECS1441', 'PAVITHRA B', 'Female'],
      ['24SUUBECS1442', 'PAVITHRA C', 'Female'],
      ['24SUUBECS1443', 'PAVITHRA N', 'Female'],
      ['24SUUBECS1444', 'PAVITHRA S MOKASHI', 'Female'],
      ['24SUUBECS1445', 'PAVITHRA V', 'Female'],
      ['24SUUBECS1446', 'PAVITHRA V', 'Female'],
      ['24SUUCS3596', 'PAVAN C', 'Male'],
      ['24SUUCS3571', 'PAVAN KUMAR H N', 'Male'],
    ];

    const stuStmt = db.prepare(
      `INSERT INTO students (user_id, student_uid, full_name, email, phone, gender, date_of_birth, department_id, course_id, semester_id, section_id, admission_year, guardian_name, address, status)
       VALUES (?, ?, ?, ?, ?, ?, '2005-05-14', ?, ?, ?, ?, 2024, 'Parent / Guardian', 'Bengaluru University Campus', 'Active')`
    );

    const stuIds: number[] = [];
    srnRows.forEach(([srn, fullName, gender], idx) => {
      const linkedUserId = idx === 0 ? studentUserId1 : null;
      const email = idx === 0 ? 'student@arms-qa.edu' : `${srn.toLowerCase()}@arms-qa.edu`;
      const phone = `+91-99002${String(10000 + idx).slice(-5)}`;
      const id = Number(
        stuStmt.run(linkedUserId, srn, fullName, email, phone, gender, cseId, beCseId, sem5Id, sec5Cse24Id).lastInsertRowid
      );
      stuIds.push(id);
    });

    // 12. Attendance records across 10 lecture dates for 5CSE24 students
    const dates = [
      '2026-11-02', '2026-11-04', '2026-11-06', '2026-11-09', '2026-11-11',
      '2026-11-13', '2026-11-16', '2026-11-18', '2026-11-20', '2026-11-23',
    ];
    const attStmt = db.prepare(
      `INSERT INTO attendance (student_id, subject_id, section_id, faculty_id, attendance_date, status, remarks, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    // Give first 20 students full 10-day records in ML & ST (and remaining 37 students 6-day records)
    // Deterministic shortage alerts (<75%) on indices 2 (24SUUBECS1390), 5 (24SUUBECS1394), and 14 (24SUUBECS1404)
    for (let sIdx = 0; sIdx < stuIds.length; sIdx++) {
      const sid = stuIds[sIdx];
      const maxDates = sIdx < 20 ? dates.length : 6;
      for (let dIdx = 0; dIdx < maxDates; dIdx++) {
        let statusMl = 'Present';
        let statusSt = 'Present';
        if (sIdx === 2 || sIdx === 14) {
          statusMl = dIdx % 2 === 0 ? 'Absent' : 'Present'; // 50%
          statusSt = dIdx < 4 ? 'Absent' : 'Present'; // 60%
        } else if (sIdx === 5) {
          statusMl = dIdx % 3 === 0 ? 'Absent' : 'Present'; // 60%
          statusSt = dIdx === 1 || dIdx === 4 || dIdx === 7 ? 'Absent' : 'Present'; // 70%
        } else if (sIdx === 0) {
          statusMl = dIdx === 6 ? 'On Duty' : 'Present';
          statusSt = dIdx === 2 ? 'Late' : 'Present';
        } else if (sIdx % 7 === 0 && dIdx === 3) {
          statusMl = 'Absent';
        }
        attStmt.run(sid, subMlId, sec5Cse24Id, facPreethId, dates[dIdx], statusMl, '24BECSE503 Machine Learning', facultyUserId1);
        attStmt.run(sid, subStId, sec5Cse24Id, facVijayalakshmiId, dates[dIdx], statusSt, '25BECSE522 Software Testing', facultyUserId2);
      }
    }

    // 13. Examinations & Examination Subjects
    const exam1Id = Number(
      db
        .prepare(
          `INSERT INTO examinations (title, exam_type, academic_year_id, semester_id, start_date, end_date, status)
           VALUES ('5CSE24 Mid-Term Assessment (Sem V)', 'Mid-Term', ?, ?, '2026-10-12', '2026-10-18', 'Published')`
        )
        .run(ay2Id, sem5Id).lastInsertRowid
    );
    const exam2Id = Number(
      db
        .prepare(
          `INSERT INTO examinations (title, exam_type, academic_year_id, semester_id, start_date, end_date, status)
           VALUES ('5CSE24 End-Semester Final Examination', 'Final', ?, ?, '2026-12-05', '2026-12-18', 'Scheduled')`
        )
        .run(ay2Id, sem5Id).lastInsertRowid
    );

    const exSubStmt = db.prepare(
      'INSERT INTO examination_subjects (examination_id, subject_id, exam_date, max_marks, passing_marks) VALUES (?, ?, ?, 100, 40)'
    );
    exSubStmt.run(exam1Id, subCctId, '2026-10-12');
    exSubStmt.run(exam1Id, subBdtId, '2026-10-13');
    exSubStmt.run(exam1Id, subMlId, '2026-10-14');
    exSubStmt.run(exam1Id, subFlatId, '2026-10-15');
    exSubStmt.run(exam1Id, subStId, '2026-10-16');
    exSubStmt.run(exam2Id, subMlId, '2026-12-05');
    exSubStmt.run(exam2Id, subStId, '2026-12-08');

    // 14. Results for 5CSE24 Mid-Term Assessment (exam1Id)
    const resStmt = db.prepare(
      `INSERT INTO results (examination_id, student_id, subject_id, internal_marks, external_marks, assignment_marks, practical_marks, total_marks, max_marks, percentage, grade, grade_point, result_status, is_approved, is_published, entered_by, approved_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`
    );

    const seedResultsForSubjects = [subMlId, subStId, subCctId, subBdtId];
    for (let sIdx = 0; sIdx < 16; sIdx++) {
      for (let subIdx = 0; subIdx < seedResultsForSubjects.length; subIdx++) {
        const subId = seedResultsForSubjects[subIdx];
        const isFailCase = (sIdx === 2 && subIdx === 0) || (sIdx === 5 && subIdx === 1);
        const iM = isFailCase ? 11 : 22 + ((sIdx + subIdx) % 8);
        const eM = isFailCase ? 17 : 34 + ((sIdx * 3 + subIdx) % 15);
        const aM = isFailCase ? 5 : 8 + ((sIdx + subIdx) % 3);
        const pM = isFailCase ? 4 : 7 + ((sIdx + subIdx) % 4);
        const m = calculateResultMetrics({ internal: iM, external: eM, assignment: aM, practical: pM });
        resStmt.run(
          exam1Id,
          stuIds[sIdx],
          subId,
          iM,
          eM,
          aM,
          pM,
          m.totalMarks,
          m.maxMarks,
          m.percentage,
          m.grade,
          m.gradePoint,
          m.resultStatus,
          facultyUserId1,
          superAdminId
        );
      }
    }

    // 15. Test Plans
    const tpId = Number(
      db
        .prepare(
          `INSERT INTO test_plans (plan_code, title, version, objective, scope, strategy, environment, entry_criteria, exit_criteria, status, owner_id)
           VALUES ('TP-5CSE24-01', 'Master QA Plan: 5CSE24 Attendance & Result Management System', '2.2',
           'Verify functional accuracy, role isolation, calculation integrity, OWASP security compliance, and concurrent load resilience across 5CSE24 attendance and marksheet workflows.',
           'Authentication, SRN Student/Faculty CRUD, 5CSE24 Attendance Engine, Result/SGPA Computation & Editing, PDF/Excel Reports, Notifications, Audit Logs.',
           'Risk-based layered testing combining Unit, API Integration, Functional, Security, Regression, Performance, Usability, and UAT phases.',
           'Node.js 22 + Express REST API + SQLite (FK enabled) / Exported Python Flask + MySQL 8.0 + Pytest + Playwright',
           'Database schema migrated with 5CSE24 SRN roster and 14 courses, all REST endpoints reachable, demo role accounts active.',
           '100% critical test cases executed, zero open Critical defects, >= 85% automated pass rate, < 250ms p95 API latency.',
           'Active', ?)`
        )
        .run(testerUserId).lastInsertRowid
    );

    // 16. Test Suites
    const suiteStmt = db.prepare(
      'INSERT INTO test_suites (test_plan_id, suite_code, name, testing_type, description, automation_tool) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const suiteAuthId = Number(suiteStmt.run(tpId, 'TS-AUTH', 'Authentication & RBAC Suite', 'Security', 'Login, invalid password lockouts, JWT enforcement, and role boundaries.', 'In-App Runner / Pytest').lastInsertRowid);
    const suiteStuId = Number(suiteStmt.run(tpId, 'TS-ACAD', 'SRN Student & Faculty Management Suite', 'Functional', 'SRN registration, duplicate SRN prevention, edit workflows, and bulk CSV import.', 'In-App Runner / Playwright').lastInsertRowid);
    const suiteAttId = Number(suiteStmt.run(tpId, 'TS-ATT', 'Attendance Engine & Shortage Suite', 'Integration', '5CSE24 attendance marking, duplicate blocking, percentage math, and shortage detection.', 'In-App Runner / Pytest').lastInsertRowid);
    const suiteResId = Number(suiteStmt.run(tpId, 'TS-RES', 'Result, Marksheet Edit & Grade Suite', 'Unit', 'Marks upper/lower bounds, marksheet editing, grade scale, and SGPA calculation.', 'In-App Runner / Pytest').lastInsertRowid);
    const suiteSysId = Number(suiteStmt.run(tpId, 'TS-SYS', 'Reporting, API & Transaction Suite', 'System', 'PDF/Excel report generation, OpenAPI validation, and DB rollback safety.', 'In-App Runner / Postman').lastInsertRowid);
    const suitePerfId = Number(suiteStmt.run(tpId, 'TS-PERF', 'Load & Regression Verification Suite', 'Performance', 'Concurrent HTTP throughput, p95 latency, and regression delta checks.', 'In-App Runner / Locust').lastInsertRowid);

    // 17. Predefined 20 Test Cases (TC001..TC020) calibrated to 5CSE24 SRN & subjects
    const tcData = [
      {
        code: 'TC001', suiteId: suiteAuthId, req: 'REQ-AUTH-01',
        scenario: 'Verify valid administrator login',
        desc: 'Validate that Super Administrator can authenticate with valid email and password and receive a signed JWT.',
        pre: 'Active Super Admin account exists (admin@arms-qa.edu).',
        steps: '1. Navigate to Login page.\n2. Enter valid admin email and password.\n3. Click Sign In.',
        input: 'email=admin@arms-qa.edu, password=DemoPass@2026',
        expected: 'HTTP 200 with valid JWT, user redirected to Super Admin Overview dashboard, login event logged in audit_logs.',
        actual: 'HTTP 200 returned; JWT verified and Overview dashboard rendered in 42ms.',
        priority: 'Critical', type: 'Functional', status: 'Passed', execBy: 'Rohan Deshmukh', remarks: 'Verified with live auth endpoint.', auto: 1
      },
      {
        code: 'TC002', suiteId: suiteAuthId, req: 'REQ-AUTH-02',
        scenario: 'Verify invalid password login',
        desc: 'Ensure invalid credentials are rejected with HTTP 401 and failed_attempts counter increments.',
        pre: 'User account exists and is active.',
        steps: '1. Submit login request with valid email and wrong password.\n2. Observe HTTP status and audit log.',
        input: 'email=admin@arms-qa.edu, password=WrongPassword123',
        expected: 'HTTP 401 Unauthorized returned; failed login counter increments by 1.',
        actual: 'HTTP 401 returned with generic error message; failed_attempts incremented.',
        priority: 'Critical', type: 'Security', status: 'Passed', execBy: 'Rohan Deshmukh', remarks: 'Verified lockout threshold at 5 attempts.', auto: 1
      },
      {
        code: 'TC003', suiteId: suiteStuId, req: 'REQ-STU-01',
        scenario: 'Verify SRN student registration & profile edit',
        desc: 'Confirm Admin can register and edit a student preserving SRN formatting under section 5CSE24.',
        pre: 'Logged in as Super Admin or Dept Admin; CSE department and 5CSE24 section exist.',
        steps: '1. Open Students module -> Register Student or Edit row.\n2. Update student SRN/details.\n3. Submit form.',
        input: 'student_uid="24SUUBECS1388", full_name="NUTHAN GOWDA S P", section=5CSE24',
        expected: 'Student created/updated with exact SRN identifier and visible in student directory.',
        actual: 'Student SRN record persisted cleanly.',
        priority: 'High', type: 'Functional', status: 'Passed', execBy: 'Rohan Deshmukh', remarks: 'Passed during sprint 2.', auto: 1
      },
      {
        code: 'TC004', suiteId: suiteStuId, req: 'REQ-STU-02',
        scenario: 'Verify duplicate SRN student validation',
        desc: 'Verify database UNIQUE constraint and API validation block duplicate SRN (student_uid) creation.',
        pre: 'Student SRN 24SUUBECS1388 already exists in students table.',
        steps: '1. Attempt POST /api/v1/students with student_uid="24SUUBECS1388".\n2. Inspect response code and message.',
        input: 'student_uid="24SUUBECS1388"',
        expected: 'HTTP 409 Conflict returned with clear duplicate SRN validation error.',
        actual: 'HTTP 409 returned; transaction rolled back cleanly.',
        priority: 'High', type: 'Integration', status: 'Passed', execBy: 'Rohan Deshmukh', remarks: 'Constraint enforced at API + DB level.', auto: 1
      },
      {
        code: 'TC005', suiteId: suiteStuId, req: 'REQ-FAC-01',
        scenario: 'Verify faculty registration & editing',
        desc: 'Verify Administrator can register and edit 5CSE24 faculty profiles and subject allocations.',
        pre: 'Logged in as Super Admin.',
        steps: '1. Navigate to Faculty -> Add or Edit Faculty.\n2. Update employee code, email, department, designation.\n3. Save.',
        input: 'faculty="Preetheshnaatha S R", department=CSE, designation="Assistant Professor"',
        expected: 'Faculty profile saved and selectable in 5CSE24 subject assignment dropdown.',
        actual: '',
        priority: 'High', type: 'Functional', status: 'Not Executed', execBy: null, remarks: 'Scheduled for current QA cycle.', auto: 0
      },
      {
        code: 'TC006', suiteId: suiteAttId, req: 'REQ-ATT-01',
        scenario: 'Verify 5CSE24 attendance entry',
        desc: 'Confirm assigned faculty Preetheshnaatha S R can mark Present/Absent/Late/On Duty attendance for 24BECSE503.',
        pre: 'Faculty Preetheshnaatha S R assigned to 24BECSE503 (ML) for 5CSE24.',
        steps: '1. Sign in as Faculty.\n2. Open Attendance (above Students) -> Select 24BECSE503, 5CSE24, valid date.\n3. Mark statuses and save.',
        input: 'subject=24BECSE503, section=5CSE24, date=2026-11-25, status=Present',
        expected: 'Attendance saved and reflected immediately in SRN student attendance percentage.',
        actual: 'Attendance rows inserted and audit entry recorded.',
        priority: 'Critical', type: 'Functional', status: 'Passed', execBy: 'Rohan Deshmukh', remarks: 'Verified with live DB.', auto: 1
      },
      {
        code: 'TC007', suiteId: suiteAttId, req: 'REQ-ATT-02',
        scenario: 'Verify duplicate attendance prevention',
        desc: 'Ensure system blocks marking duplicate attendance for the same SRN student, subject, and date.',
        pre: 'Attendance already exists for 24SUUBECS1388 in 24BECSE503 on 2026-11-23.',
        steps: '1. Submit duplicate POST /api/v1/attendance for same student, subject, and date.\n2. Verify rejection.',
        input: 'srn=24SUUBECS1388, subject=24BECSE503, attendance_date=2026-11-23',
        expected: 'HTTP 409 Conflict returned preventing duplicate attendance record.',
        actual: 'HTTP 409 returned; composite UNIQUE(student_id, subject_id, attendance_date) protected data.',
        priority: 'Critical', type: 'Integration', status: 'Passed', execBy: 'Rohan Deshmukh', remarks: 'Confirmed via automated test.', auto: 1
      },
      {
        code: 'TC008', suiteId: suiteAttId, req: 'REQ-ATT-03',
        scenario: 'Verify attendance percentage calculation',
        desc: 'Validate exact calculation: (Total Present Classes / Total Conducted Classes) * 100.',
        pre: 'Unit calculation module loaded.',
        steps: '1. Invoke calculateAttendancePercentage(15, 20) and boundary (0, 0).\n2. Compare output against expected decimal precision.',
        input: 'present=15, conducted=20; boundary present=0, conducted=0',
        expected: 'Returns 75.00 and 0 respectively without division-by-zero error.',
        actual: 'Returned 75 and 0 accurately.',
        priority: 'High', type: 'Unit', status: 'Passed', execBy: 'Rohan Deshmukh', remarks: 'Covered by Unit Suite.', auto: 1
      },
      {
        code: 'TC009', suiteId: suiteAttId, req: 'REQ-ATT-04',
        scenario: 'Verify attendance shortage identification',
        desc: 'Ensure students below configurable minimum threshold (75%) appear in Shortage Alerts and receive notifications.',
        pre: 'Student 24SUUBECS1390 has <75% attendance in 5CSE24.',
        steps: '1. Open Attendance Shortage report.\n2. Check 24SUUBECS1390 percentage and status.',
        input: 'threshold=75%, srn=24SUUBECS1390',
        expected: '24SUUBECS1390 flagged as Shortage (<75%) with exact deficit classes.',
        actual: 'Flagged at 55.0% in shortage table; retest queued for notification trigger.',
        priority: 'High', type: 'Functional', status: 'Retest Required', execBy: 'Rohan Deshmukh', remarks: 'Linked to DEF-002 retest.', auto: 1
      },
      {
        code: 'TC010', suiteId: suiteResId, req: 'REQ-RES-01',
        scenario: 'Verify result entry & marksheet editing',
        desc: 'Verify faculty can enter and edit internal, external, assignment, and practical marks with recalculation.',
        pre: 'Examination exists and faculty is assigned to subject.',
        steps: '1. Open Results & Marksheets.\n2. Enter or Edit component marks.\n3. Submit and verify grade recalculation.',
        input: 'internal=26, external=42, assignment=8, practical=9',
        expected: 'Result saved with total=85, percentage=85%, grade=A+, status=Pass.',
        actual: 'Result computed, edited, and saved accurately.',
        priority: 'Critical', type: 'Functional', status: 'Passed', execBy: 'Rohan Deshmukh', remarks: 'Verified calculations and audit trail.', auto: 1
      },
      {
        code: 'TC011', suiteId: suiteResId, req: 'REQ-RES-02',
        scenario: 'Verify marks greater than maximum marks',
        desc: 'Ensure boundary validation rejects internal > 30, external > 50, or total > max_marks.',
        pre: 'Subject max_internal=30, max_external=50.',
        steps: '1. Submit internal_marks=35 or external_marks=55.\n2. Verify validation error.',
        input: 'internal=35, external=50, assignment=10, practical=10',
        expected: 'HTTP 400 Bad Request returned with message indicating marks exceed maximum.',
        actual: 'Rejected with HTTP 400 and clear error message.',
        priority: 'Critical', type: 'Unit', status: 'Passed', execBy: 'Rohan Deshmukh', remarks: 'Boundary value test passed.', auto: 1
      },
      {
        code: 'TC012', suiteId: suiteResId, req: 'REQ-RES-03',
        scenario: 'Verify grade calculation',
        desc: 'Verify equivalence partitions for grades O (>=90), A+ (80-89), A (70-79), B+ (60-69), B (50-59), C (40-49), F (<40).',
        pre: 'Grading engine active.',
        steps: '1. Execute calculateGradeAndPoint across boundary percentages: 90, 89.9, 80, 40, 39.9.',
        input: 'percentages=[90, 89.9, 80, 40, 39.9]',
        expected: 'Returns O, A+, A+, C, F respectively.',
        actual: 'All 5 boundary partitions returned expected grades.',
        priority: 'High', type: 'Unit', status: 'Passed', execBy: 'Rohan Deshmukh', remarks: 'Equivalence partitioning passed.', auto: 1
      },
      {
        code: 'TC013', suiteId: suiteResId, req: 'REQ-RES-04',
        scenario: 'Verify pass/fail determination',
        desc: 'Confirm student scoring 39% is marked Fail (grade F, grade_point 0) and 40% is marked Pass.',
        pre: 'Passing threshold configured to 40%.',
        steps: '1. Compute result for total=39/100 and total=40/100.\n2. Verify result_status.',
        input: 'total=39 vs total=40',
        expected: '39 -> Fail (F), 40 -> Pass (C).',
        actual: 'Observed discrepancy on custom passing threshold when exam passing_marks differed from global setting.',
        priority: 'High', type: 'Regression', status: 'Failed', execBy: 'Rohan Deshmukh', remarks: 'Defect DEF-001 logged for custom exam passing override.', auto: 1
      },
      {
        code: 'TC014', suiteId: suiteAuthId, req: 'REQ-SEC-01',
        scenario: 'Verify student result access permissions',
        desc: 'Ensure authenticated Student (24SUUBECS1388) can only view their own published results and receives 403 for other SRNs.',
        pre: 'Signed in as Student 24SUUBECS1388.',
        steps: '1. Request GET /api/v1/results?studentId=2 (another student).\n2. Verify access control.',
        input: 'role=student, requestedStudentId=2',
        expected: 'HTTP 403 Forbidden returned; private academic data not leaked.',
        actual: 'HTTP 403 Forbidden returned.',
        priority: 'Critical', type: 'Security', status: 'Passed', execBy: 'Rohan Deshmukh', remarks: 'IDOR protection verified.', auto: 1
      },
      {
        code: 'TC015', suiteId: suiteAuthId, req: 'REQ-SEC-02',
        scenario: 'Verify unauthorized faculty access',
        desc: 'Verify Faculty cannot enter attendance or marks for a subject not assigned to them (e.g. Preetheshnaatha S R -> 24BECSE501).',
        pre: 'Faculty Preetheshnaatha S R is assigned to 24BECSE503, NOT 24BECSE501.',
        steps: '1. Sign in as Preetheshnaatha S R.\n2. Attempt POST /api/v1/attendance for subject 24BECSE501.\n3. Verify rejection.',
        input: 'faculty=FAC5CSE03, subject=24BECSE501',
        expected: 'HTTP 403 Forbidden preventing unauthorized subject modification.',
        actual: 'HTTP 403 Forbidden returned with assignment error.',
        priority: 'Critical', type: 'Security', status: 'Passed', execBy: 'Rohan Deshmukh', remarks: 'Verified via automated security suite.', auto: 1
      },
      {
        code: 'TC016', suiteId: suiteSysId, req: 'REQ-REP-01',
        scenario: 'Verify report generation',
        desc: 'Verify Test Execution Report and Academic Report render complete live metrics without hardcoded values.',
        pre: 'Test executions and student results exist in database.',
        steps: '1. Open Test Reports module.\n2. Select Test Execution Report.\n3. Verify counts match Test Execution dashboard.',
        input: 'reportType="Test Execution Report"',
        expected: 'Report totals, pass %, defect density match live database query.',
        actual: 'Report summary matched database totals 100%.',
        priority: 'High', type: 'System', status: 'Passed', execBy: 'Rohan Deshmukh', remarks: 'Cross-checked against SQL totals.', auto: 0
      },
      {
        code: 'TC017', suiteId: suiteSysId, req: 'REQ-REP-02',
        scenario: 'Verify PDF export',
        desc: 'Confirm downloading a Test Report or Student Marksheet generates a valid non-empty PDF file.',
        pre: 'At least one published result and test report exist.',
        steps: '1. Click Export PDF on Test Execution Report.\n2. Inspect downloaded PDF file.',
        input: 'format=PDF, report=Final Software Testing Summary',
        expected: 'Valid .pdf document downloaded containing tables, metrics, and assessment summary.',
        actual: 'Generated clean multi-section PDF via jsPDF.',
        priority: 'Medium', type: 'Usability', status: 'Passed', execBy: 'Rohan Deshmukh', remarks: 'Verified layout in Chrome.', auto: 0
      },
      {
        code: 'TC018', suiteId: suiteSysId, req: 'REQ-REP-03',
        scenario: 'Verify Excel export',
        desc: 'Confirm downloading Excel (.xlsx) report exports structured multi-sheet workbook with tabular values.',
        pre: 'Data exists in attendance/results/test_cases.',
        steps: '1. Click Export Excel on Attendance or Test Reports.\n2. Open .xlsx file.',
        input: 'format=XLSX, module=Attendance',
        expected: 'Valid .xlsx workbook downloaded with formatted columns and exact database values.',
        actual: 'Blocked pending verification of multi-sheet column widths on large datasets.',
        priority: 'Medium', type: 'Acceptance', status: 'Blocked', execBy: 'Rohan Deshmukh', remarks: 'Awaiting large batch dataset fixture.', auto: 0
      },
      {
        code: 'TC019', suiteId: suiteSysId, req: 'REQ-API-01',
        scenario: 'Verify API response validation',
        desc: 'Validate schema enforcement (Zod/Marshmallow) rejects malformed JSON payloads with descriptive 400 errors.',
        pre: 'Express server running on port 3000.',
        steps: '1. Send malformed body (missing required fields, wrong types) to /api/v1/students and /api/v1/qa/defects.\n2. Verify error payload.',
        input: 'POST /api/v1/students { "full_name": "" }',
        expected: 'HTTP 400 Bad Request with structured validation field errors.',
        actual: 'Returned HTTP 400 with field-level Zod validation details.',
        priority: 'High', type: 'Integration', status: 'Passed', execBy: 'Rohan Deshmukh', remarks: 'Verified via API integration runner.', auto: 1
      },
      {
        code: 'TC020', suiteId: suitePerfId, req: 'REQ-DB-01',
        scenario: 'Verify database transaction handling',
        desc: 'Verify bulk student import or bulk attendance entry rolls back atomically if any row violates constraints.',
        pre: 'SQLite WAL mode and foreign keys enabled.',
        steps: '1. Submit bulk batch containing valid row and duplicate SRN row.\n2. Verify partial writes do not persist.',
        input: 'batch=[valid1, duplicate_srn]',
        expected: 'Entire transaction rolls back; student count remains unchanged.',
        actual: '',
        priority: 'Critical', type: 'System', status: 'Not Executed', execBy: null, remarks: 'Ready for automated transaction test.', auto: 1
      },
    ];

    const tcStmt = db.prepare(
      `INSERT INTO test_cases (case_code, suite_id, requirement_id, scenario, description, preconditions, test_steps, test_input_data, expected_result, actual_result, priority, test_type, execution_status, assigned_to, last_executed_by, last_executed_at, remarks, is_automated)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Rohan Deshmukh', ?, ?, ?, ?)`
    );

    const tcIdMap = new Map<string, number>();
    for (const tc of tcData) {
      const executedAt = tc.status === 'Not Executed' ? null : new Date(Date.now() - 3600 * 1000 * 6).toISOString();
      const id = Number(
        tcStmt.run(
          tc.code, tc.suiteId, tc.req, tc.scenario, tc.desc, tc.pre, tc.steps, tc.input,
          tc.expected, tc.actual, tc.priority, tc.type, tc.status, tc.execBy, executedAt, tc.remarks, tc.auto
        ).lastInsertRowid
      );
      tcIdMap.set(tc.code, id);
    }

    // 18. Seed historical Test Executions
    const execStmt = db.prepare(
      `INSERT INTO test_executions (test_case_id, suite_id, run_batch_id, execution_mode, status, actual_result, duration_ms, executed_by, coverage_pct, remarks, executed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Rohan Deshmukh', ?, ?, datetime('now', ?))`
    );

    const historySeed: Array<[string, number, string, string, string, string, number, number, string]> = [
      ['TC001', suiteAuthId, 'BATCH-001', 'Automated', 'Passed', 'JWT returned', 38.4, 86.2, '-6 days'],
      ['TC002', suiteAuthId, 'BATCH-001', 'Automated', 'Passed', '401 rejected', 24.1, 86.2, '-6 days'],
      ['TC003', suiteStuId, 'BATCH-001', 'Manual', 'Passed', '5CSE24 SRN student saved', 112.0, 86.2, '-5 days'],
      ['TC004', suiteStuId, 'BATCH-002', 'Automated', 'Passed', '409 duplicate SRN caught', 19.5, 87.5, '-5 days'],
      ['TC006', suiteAttId, 'BATCH-002', 'Manual', 'Passed', '24BECSE503 attendance saved', 94.2, 87.5, '-4 days'],
      ['TC007', suiteAttId, 'BATCH-002', 'Automated', 'Passed', 'Duplicate blocked', 21.8, 87.5, '-4 days'],
      ['TC008', suiteAttId, 'BATCH-003', 'Automated', 'Passed', '75.00% verified', 4.2, 89.1, '-3 days'],
      ['TC009', suiteAttId, 'BATCH-003', 'Automated', 'Failed', 'Notification lag detected', 45.0, 89.1, '-3 days'],
      ['TC010', suiteResId, 'BATCH-003', 'Manual', 'Passed', 'Marksheet computed & edited', 82.6, 89.1, '-2 days'],
      ['TC011', suiteResId, 'BATCH-004', 'Automated', 'Passed', '400 bounds enforced', 11.4, 90.4, '-2 days'],
      ['TC012', suiteResId, 'BATCH-004', 'Automated', 'Passed', 'Grades O..F verified', 3.9, 90.4, '-1 days'],
      ['TC013', suiteResId, 'BATCH-004', 'Automated', 'Failed', 'Custom exam pass threshold mismatch', 14.7, 90.4, '-1 days'],
      ['TC014', suiteAuthId, 'BATCH-005', 'Automated', 'Passed', '403 IDOR blocked', 22.3, 91.0, '-12 hours'],
      ['TC015', suiteAuthId, 'BATCH-005', 'Automated', 'Passed', '403 unassigned faculty blocked', 25.6, 91.0, '-10 hours'],
      ['TC016', suiteSysId, 'BATCH-005', 'Manual', 'Passed', 'Report metrics matched DB', 140.0, 91.0, '-8 hours'],
      ['TC017', suiteSysId, 'BATCH-005', 'Manual', 'Passed', 'PDF export valid', 180.0, 91.0, '-6 hours'],
      ['TC018', suiteSysId, 'BATCH-005', 'Manual', 'Blocked', 'Awaiting batch fixture', 0.0, 91.0, '-5 hours'],
      ['TC019', suiteSysId, 'BATCH-005', 'Automated', 'Passed', 'Zod 400 validation verified', 16.2, 91.0, '-4 hours'],
      ['TC009', suiteAttId, 'BATCH-006', 'Manual', 'Retest Required', 'Fix deployed; awaiting retest', 32.0, 91.0, '-2 hours'],
    ];

    let failedExec13Id: number | null = null;
    let failedExec09Id: number | null = null;
    for (const [code, sId, batch, mode, status, actual, dur, cov, offset] of historySeed) {
      const tcId = tcIdMap.get(code)!;
      const insertedId = Number(
        execStmt.run(tcId, sId, batch, mode, status, actual, dur, cov, `Executed in ${batch}`, offset).lastInsertRowid
      );
      if (code === 'TC013' && status === 'Failed') failedExec13Id = insertedId;
      if (code === 'TC009' && status === 'Failed') failedExec09Id = insertedId;
    }

    // 19. Defects
    const defStmt = db.prepare(
      `INSERT INTO defects (defect_code, test_case_id, test_execution_id, title, description, steps_to_reproduce, expected_behavior, actual_behavior, severity, priority, status, module_name, assigned_developer, assigned_tester, resolution_details, retesting_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const def1Id = Number(
      defStmt.run(
        'DEF-001', tcIdMap.get('TC013'), failedExec13Id,
        'Custom exam passing_marks ignored when global passing_pct differs',
        'When an examination_subject defines custom passing_marks=45 while global academic_settings passing_pct=40, result calculation uses 40% instead of exam-specific passing_marks.',
        '1. Configure exam subject passing_marks=45.\n2. Enter total marks=42.\n3. Inspect result_status.',
        'Student scoring 42/100 should be marked Fail.',
        'Student marked Pass (Grade C).',
        'High', 'P1', 'Open', 'Results', 'Backend Engineering', 'Rohan Deshmukh', '', 'Pending'
      ).lastInsertRowid
    );

    const def2Id = Number(
      defStmt.run(
        'DEF-002', tcIdMap.get('TC009'), failedExec09Id,
        'Attendance shortage alert notification not emitted immediately on edit',
        'Updating an attendance record from Present to Absent that drops a 5CSE24 student below 75% did not immediately generate an in-app shortage notification.',
        '1. Locate student at 75%.\n2. Edit latest attendance to Absent.\n3. Check Notifications center.',
        'Shortage notification generated synchronously inside attendance transaction.',
        'Notification appeared only after manual refresh job.',
        'Medium', 'P2', 'Retest', 'Attendance', 'Backend Engineering', 'Rohan Deshmukh',
        'Added synchronous shortage check inside attendance update route.', 'Ready for Retest'
      ).lastInsertRowid
    );

    defStmt.run(
      'DEF-003', tcIdMap.get('TC018'), null,
      'Excel export column auto-width clipping long test step strings',
      'Long multi-line test steps in Excel Test Case export wrap awkwardly without explicit column width hints.',
      '1. Export test cases to XLSX.\n2. Open in Excel/LibreOffice.',
      'Columns have readable widths (wch >= 32 for steps).',
      'Default narrow 8-char column widths.',
      'Low', 'P3', 'In Progress', 'Test Reports', 'Frontend Engineering', 'Rohan Deshmukh',
      'Adding !cols metadata in XLSX sheet generator.', 'Pending'
    );

    defStmt.run(
      'DEF-004', tcIdMap.get('TC002'), null,
      'Account lockout countdown message missing minutes remaining',
      'After 5 failed login attempts, 423 Locked response did not display remaining lockout duration.',
      '1. Enter wrong password 5 times.\n2. Inspect error banner.',
      'Banner shows exact lockout expiry timestamp.',
      'Generic account locked text shown.',
      'Medium', 'P2', 'Fixed', 'Authentication', 'Backend Engineering', 'Rohan Deshmukh',
      'Added locked_until ISO timestamp in 423 response payload.', 'Verified'
    );

    defStmt.run(
      'DEF-005', tcIdMap.get('TC007'), null,
      'Bulk attendance submission allowed duplicate date payload in single array',
      'Submitting two entries for the same student_id in one bulk POST payload threw raw SQLite constraint error instead of 409.',
      '1. Send duplicate student_id in bulk attendance array.',
      'Graceful HTTP 409 validation error identifying duplicate student.',
      'Unhandled 500 error before fix.',
      'Critical', 'P1', 'Closed', 'Attendance', 'Backend Engineering', 'Rohan Deshmukh',
      'Added pre-transaction duplicate check and transaction error mapping.', 'Passed'
    );

    db.prepare(
      'INSERT INTO defect_comments (defect_id, author_name, author_role, comment) VALUES (?, ?, ?, ?)'
    ).run(def1Id, 'Rohan Deshmukh', 'Software Tester', 'Reproduced on 5CSE24 Mid-Term exam fixture. Attaching failing assertion from TC013.');
    db.prepare(
      'INSERT INTO defect_comments (defect_id, author_name, author_role, comment) VALUES (?, ?, ?, ?)'
    ).run(def2Id, 'Preetheshnaatha S R', 'Faculty', 'Confirmed shortage check now triggers immediately after marking Absent.');

    // 20. Notifications
    const notifStmt = db.prepare(
      'INSERT INTO notifications (user_id, role_target, category, title, message, is_read) VALUES (?, ?, ?, ?, ?, 0)'
    );
    notifStmt.run(studentUserId1, 'student', 'Result', '5CSE24 Mid-Term Results Published', 'Official Mid-Term marksheets for SRN 24SUUBECS1388 have been published.');
    notifStmt.run(null, 'dept_admin', 'Attendance', 'Attendance Shortage Alert: 5CSE24 Students Below 75%', 'SRNs 24SUUBECS1390, 24SUUBECS1394, and 24SUUBECS1404 are currently below the 75% minimum attendance threshold.');
    notifStmt.run(testerUserId, 'tester', 'TestFailure', 'Test Case TC013 Failed', 'Automated regression check TC013 failed on custom exam passing threshold; Defect DEF-001 opened.');
    notifStmt.run(testerUserId, 'tester', 'Defect', 'Defect DEF-002 Ready for Retest', 'Attendance shortage synchronous alert fix has been deployed and moved to Retest.');
    notifStmt.run(null, null, 'Announcement', '5CSE24 End-Semester Examination Schedule Released', 'End-Semester Final Examinations begin December 5, 2026. Faculty must finalize internal marks before December 1.');

    // 21. Audit Logs
    const auditStmt = db.prepare(
      `INSERT INTO audit_logs (user_id, actor_email, actor_role, action, entity_type, entity_id, details, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?))`
    );
    auditStmt.run(superAdminId, 'admin@arms-qa.edu', 'super_admin', 'SYSTEM_SEED', 'database', '5CSE24', 'Loaded 5CSE24 Semester V timetable, 18 faculty, and 57 SRN students', 'Success', '-6 days');
    auditStmt.run(facultyUserId1, 'faculty@arms-qa.edu', 'faculty', 'MARK_ATTENDANCE', 'attendance', '24BECSE503', 'Recorded 5CSE24 Machine Learning attendance batch', 'Success', '-2 days');
    auditStmt.run(superAdminId, 'admin@arms-qa.edu', 'super_admin', 'PUBLISH_RESULTS', 'examinations', String(exam1Id), 'Approved and published 5CSE24 Mid-Term Assessment results', 'Success', '-1 days');
    auditStmt.run(testerUserId, 'tester@arms-qa.edu', 'tester', 'EXECUTE_SUITE', 'test_suites', 'BATCH-005', 'Executed automated security & API suite (7 tests)', 'Success', '-4 hours');

    // 22. Academic Settings & Calendar
    const setStmt = db.prepare('INSERT INTO academic_settings (key, value, description) VALUES (?, ?, ?)');
    setStmt.run('min_attendance_percentage', '75', 'Minimum required attendance percentage to avoid shortage alert');
    setStmt.run('passing_percentage', '40', 'Default minimum passing percentage for examinations');
    setStmt.run('max_login_attempts', '5', 'Failed password attempts before temporary account lock');
    setStmt.run('allow_negative_marks', 'false', 'Whether negative marking is permitted during marks entry');

    const calStmt = db.prepare('INSERT INTO academic_calendar (title, event_type, event_date, description) VALUES (?, ?, ?, ?)');
    calStmt.run('5CSE24 Semester V Commencement', 'Semester', '2026-08-01', 'Classes begin for Semester V (Section 5CSE24 · Advisor: Preetheshnaatha S R).');
    calStmt.run('Mid-Term Assessment Window', 'Examination', '2026-10-12', 'Mid-Term assessments across all 5CSE24 theory & lab courses.');
    calStmt.run('QA Regression & Security Audit Freeze', 'QA Milestone', '2026-11-28', 'Complete automated Pytest, Playwright, and OWASP verification.');
    calStmt.run('End-Semester Final Examinations', 'Examination', '2026-12-05', 'Final theory and practical examinations for Semester V.');
  });

  tx();
  seedQaTopicsIfEmpty();
}
