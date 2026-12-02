-- =============================================================================
-- Testing an Attendance and Result Management System
-- Normalized 24-Table MySQL 8.0 / TiDB Cloud Schema
-- =============================================================================

CREATE DATABASE IF NOT EXISTS arms_qa_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE arms_qa_db;

-- 1. roles
CREATE TABLE roles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  slug VARCHAR(40) NOT NULL UNIQUE,
  description TEXT,
  permissions_json JSON NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. users
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  role_id INT NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  failed_attempts INT NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  last_login_at DATETIME NULL,
  reset_token VARCHAR(64) NULL,
  reset_token_expires_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE RESTRICT,
  INDEX idx_users_email (email),
  INDEX idx_users_role (role_id)
) ENGINE=InnoDB;

-- 3. academic_years
CREATE TABLE academic_years (
  id INT AUTO_INCREMENT PRIMARY KEY,
  year_label VARCHAR(20) NOT NULL UNIQUE,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_current TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 4. departments
CREATE TABLE departments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(16) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL UNIQUE,
  head_name VARCHAR(120),
  description TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 5. courses
CREATE TABLE courses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  department_id INT NOT NULL,
  code VARCHAR(24) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  duration_years INT NOT NULL DEFAULT 4,
  total_semesters INT NOT NULL DEFAULT 8,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_courses_dept FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE,
  INDEX idx_courses_dept (department_id)
) ENGINE=InnoDB;

-- 6. semesters
CREATE TABLE semesters (
  id INT AUTO_INCREMENT PRIMARY KEY,
  academic_year_id INT NOT NULL,
  semester_number INT NOT NULL,
  name VARCHAR(80) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_sem_year (academic_year_id, semester_number),
  CONSTRAINT fk_sem_ay FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 7. sections
CREATE TABLE sections (
  id INT AUTO_INCREMENT PRIMARY KEY,
  course_id INT NOT NULL,
  semester_id INT NOT NULL,
  name VARCHAR(32) NOT NULL,
  capacity INT NOT NULL DEFAULT 60,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_section (course_id, semester_id, name),
  CONSTRAINT fk_sec_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  CONSTRAINT fk_sec_sem FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 8. subjects
CREATE TABLE subjects (
  id INT AUTO_INCREMENT PRIMARY KEY,
  department_id INT NOT NULL,
  course_id INT NOT NULL,
  semester_id INT NOT NULL,
  code VARCHAR(20) NOT NULL UNIQUE,
  name VARCHAR(140) NOT NULL,
  credits INT NOT NULL DEFAULT 4,
  max_internal INT NOT NULL DEFAULT 30,
  max_external INT NOT NULL DEFAULT 50,
  max_assignment INT NOT NULL DEFAULT 10,
  max_practical INT NOT NULL DEFAULT 10,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sub_dept FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE,
  CONSTRAINT fk_sub_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  CONSTRAINT fk_sub_sem FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 9. faculty
CREATE TABLE faculty (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNIQUE NULL,
  employee_code VARCHAR(32) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  phone VARCHAR(30),
  department_id INT NOT NULL,
  designation VARCHAR(80) NOT NULL DEFAULT 'Assistant Professor',
  qualification VARCHAR(120),
  joined_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_fac_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_fac_dept FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 10. students
CREATE TABLE students (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNIQUE NULL,
  student_uid VARCHAR(32) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  phone VARCHAR(30),
  gender VARCHAR(16) DEFAULT 'Other',
  date_of_birth DATE,
  department_id INT NOT NULL,
  course_id INT NOT NULL,
  semester_id INT NOT NULL,
  section_id INT NOT NULL,
  admission_year INT NOT NULL DEFAULT 2025,
  guardian_name VARCHAR(120),
  address TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'Active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_stu_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_stu_dept FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE RESTRICT,
  CONSTRAINT fk_stu_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE RESTRICT,
  CONSTRAINT fk_stu_sem FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE RESTRICT,
  CONSTRAINT fk_stu_sec FOREIGN KEY (section_id) REFERENCES sections(id) ON DELETE RESTRICT,
  INDEX idx_stu_dept_sec (department_id, section_id)
) ENGINE=InnoDB;

-- 11. subject_assignments
CREATE TABLE subject_assignments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  faculty_id INT NOT NULL,
  subject_id INT NOT NULL,
  section_id INT NOT NULL,
  academic_year_id INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_assignment (faculty_id, subject_id, section_id, academic_year_id),
  CONSTRAINT fk_sa_fac FOREIGN KEY (faculty_id) REFERENCES faculty(id) ON DELETE CASCADE,
  CONSTRAINT fk_sa_sub FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
  CONSTRAINT fk_sa_sec FOREIGN KEY (section_id) REFERENCES sections(id) ON DELETE CASCADE,
  CONSTRAINT fk_sa_ay FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 12. attendance
CREATE TABLE attendance (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  subject_id INT NOT NULL,
  section_id INT NOT NULL,
  faculty_id INT NULL,
  attendance_date DATE NOT NULL,
  status ENUM('Present', 'Absent', 'Late', 'On Duty') NOT NULL,
  remarks VARCHAR(255),
  recorded_by INT NULL,
  updated_by INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_att_daily (student_id, subject_id, attendance_date),
  CONSTRAINT fk_att_stu FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  CONSTRAINT fk_att_sub FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
  CONSTRAINT fk_att_sec FOREIGN KEY (section_id) REFERENCES sections(id) ON DELETE CASCADE,
  CONSTRAINT fk_att_fac FOREIGN KEY (faculty_id) REFERENCES faculty(id) ON DELETE SET NULL,
  INDEX idx_att_sub_date (subject_id, attendance_date)
) ENGINE=InnoDB;

-- 13. examinations
CREATE TABLE examinations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(160) NOT NULL,
  exam_type ENUM('Internal', 'Mid-Term', 'Final', 'Practical', 'Supplementary') NOT NULL,
  academic_year_id INT NOT NULL,
  semester_id INT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status ENUM('Scheduled', 'Ongoing', 'Completed', 'Published') NOT NULL DEFAULT 'Scheduled',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ex_ay FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE,
  CONSTRAINT fk_ex_sem FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 14. examination_subjects
CREATE TABLE examination_subjects (
  id INT AUTO_INCREMENT PRIMARY KEY,
  examination_id INT NOT NULL,
  subject_id INT NOT NULL,
  exam_date DATE NOT NULL,
  max_marks INT NOT NULL DEFAULT 100,
  passing_marks INT NOT NULL DEFAULT 40,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_exam_sub (examination_id, subject_id),
  CONSTRAINT fk_es_exam FOREIGN KEY (examination_id) REFERENCES examinations(id) ON DELETE CASCADE,
  CONSTRAINT fk_es_sub FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 15. results
CREATE TABLE results (
  id INT AUTO_INCREMENT PRIMARY KEY,
  examination_id INT NOT NULL,
  student_id INT NOT NULL,
  subject_id INT NOT NULL,
  internal_marks DECIMAL(5,2) NOT NULL DEFAULT 0,
  external_marks DECIMAL(5,2) NOT NULL DEFAULT 0,
  assignment_marks DECIMAL(5,2) NOT NULL DEFAULT 0,
  practical_marks DECIMAL(5,2) NOT NULL DEFAULT 0,
  total_marks DECIMAL(6,2) NOT NULL DEFAULT 0,
  max_marks DECIMAL(6,2) NOT NULL DEFAULT 100,
  percentage DECIMAL(5,2) NOT NULL DEFAULT 0,
  grade VARCHAR(4) NOT NULL,
  grade_point DECIMAL(4,2) NOT NULL DEFAULT 0,
  result_status ENUM('Pass', 'Fail') NOT NULL,
  is_approved TINYINT(1) NOT NULL DEFAULT 0,
  is_published TINYINT(1) NOT NULL DEFAULT 0,
  entered_by INT NULL,
  approved_by INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_result (examination_id, student_id, subject_id),
  CONSTRAINT fk_res_exam FOREIGN KEY (examination_id) REFERENCES examinations(id) ON DELETE CASCADE,
  CONSTRAINT fk_res_stu FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  CONSTRAINT fk_res_sub FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 16. test_plans
CREATE TABLE test_plans (
  id INT AUTO_INCREMENT PRIMARY KEY,
  plan_code VARCHAR(32) NOT NULL UNIQUE,
  title VARCHAR(180) NOT NULL,
  version VARCHAR(20) NOT NULL DEFAULT '1.0',
  objective TEXT NOT NULL,
  scope TEXT NOT NULL,
  strategy TEXT NOT NULL,
  environment TEXT NOT NULL,
  entry_criteria TEXT NOT NULL,
  exit_criteria TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'Active',
  owner_id INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tp_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 17. test_suites
CREATE TABLE test_suites (
  id INT AUTO_INCREMENT PRIMARY KEY,
  test_plan_id INT NULL,
  suite_code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  testing_type ENUM('Unit', 'Integration', 'Functional', 'System', 'Regression', 'Performance', 'Security', 'Usability', 'Acceptance') NOT NULL,
  description TEXT,
  automation_tool VARCHAR(80),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ts_plan FOREIGN KEY (test_plan_id) REFERENCES test_plans(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 18. test_cases
CREATE TABLE test_cases (
  id INT AUTO_INCREMENT PRIMARY KEY,
  case_code VARCHAR(32) NOT NULL UNIQUE,
  suite_id INT NULL,
  requirement_id VARCHAR(40) NOT NULL DEFAULT 'REQ-01',
  scenario VARCHAR(220) NOT NULL,
  description TEXT NOT NULL,
  preconditions TEXT NOT NULL,
  test_steps TEXT NOT NULL,
  test_input_data TEXT NOT NULL,
  expected_result TEXT NOT NULL,
  actual_result TEXT,
  priority ENUM('Critical', 'High', 'Medium', 'Low') NOT NULL DEFAULT 'High',
  test_type ENUM('Unit', 'Integration', 'Functional', 'System', 'Regression', 'Performance', 'Security', 'Usability', 'Acceptance') NOT NULL,
  execution_status ENUM('Not Executed', 'Passed', 'Failed', 'Blocked', 'Retest Required') NOT NULL DEFAULT 'Not Executed',
  assigned_to VARCHAR(120),
  last_executed_by VARCHAR(120),
  last_executed_at DATETIME NULL,
  remarks TEXT,
  is_automated TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_tc_suite FOREIGN KEY (suite_id) REFERENCES test_suites(id) ON DELETE SET NULL,
  INDEX idx_tc_status (execution_status),
  INDEX idx_tc_type (test_type)
) ENGINE=InnoDB;

-- 19. test_executions
CREATE TABLE test_executions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  test_case_id INT NULL,
  suite_id INT NULL,
  run_batch_id VARCHAR(64) NOT NULL,
  execution_mode ENUM('Manual', 'Automated') NOT NULL DEFAULT 'Manual',
  status ENUM('Passed', 'Failed', 'Blocked', 'Retest Required') NOT NULL,
  actual_result TEXT NOT NULL,
  duration_ms DECIMAL(10,2) NOT NULL DEFAULT 0,
  executed_by VARCHAR(120) NOT NULL,
  environment VARCHAR(120) NOT NULL,
  coverage_pct DECIMAL(5,2) NULL,
  remarks TEXT,
  executed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_te_case FOREIGN KEY (test_case_id) REFERENCES test_cases(id) ON DELETE CASCADE,
  CONSTRAINT fk_te_suite FOREIGN KEY (suite_id) REFERENCES test_suites(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 20. defects
CREATE TABLE defects (
  id INT AUTO_INCREMENT PRIMARY KEY,
  defect_code VARCHAR(32) NOT NULL UNIQUE,
  test_case_id INT NULL,
  test_execution_id INT NULL,
  title VARCHAR(220) NOT NULL,
  description TEXT NOT NULL,
  steps_to_reproduce TEXT NOT NULL,
  expected_behavior TEXT NOT NULL,
  actual_behavior TEXT NOT NULL,
  severity ENUM('Critical', 'High', 'Medium', 'Low') NOT NULL,
  priority ENUM('P1', 'P2', 'P3', 'P4') NOT NULL,
  status ENUM('New', 'Open', 'In Progress', 'Fixed', 'Retest', 'Reopened', 'Closed') NOT NULL DEFAULT 'New',
  module_name VARCHAR(80) NOT NULL,
  assigned_developer VARCHAR(120) NOT NULL,
  assigned_tester VARCHAR(120) NOT NULL,
  resolution_details TEXT,
  retesting_status VARCHAR(60),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  closed_at DATETIME NULL,
  CONSTRAINT fk_def_tc FOREIGN KEY (test_case_id) REFERENCES test_cases(id) ON DELETE SET NULL,
  CONSTRAINT fk_def_te FOREIGN KEY (test_execution_id) REFERENCES test_executions(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 21. defect_comments
CREATE TABLE defect_comments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  defect_id INT NOT NULL,
  author_name VARCHAR(120) NOT NULL,
  author_role VARCHAR(80) NOT NULL,
  comment TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_dc_defect FOREIGN KEY (defect_id) REFERENCES defects(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 22. test_evidence
CREATE TABLE test_evidence (
  id INT AUTO_INCREMENT PRIMARY KEY,
  test_case_id INT NULL,
  test_execution_id INT NULL,
  defect_id INT NULL,
  file_name VARCHAR(255) NOT NULL,
  file_path VARCHAR(255) NOT NULL,
  mime_type VARCHAR(80) NOT NULL,
  file_size INT NOT NULL DEFAULT 0,
  uploaded_by VARCHAR(120) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ev_tc FOREIGN KEY (test_case_id) REFERENCES test_cases(id) ON DELETE CASCADE,
  CONSTRAINT fk_ev_te FOREIGN KEY (test_execution_id) REFERENCES test_executions(id) ON DELETE CASCADE,
  CONSTRAINT fk_ev_def FOREIGN KEY (defect_id) REFERENCES defects(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 23. notifications
CREATE TABLE notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  role_target VARCHAR(40) NULL,
  category ENUM('Attendance', 'Result', 'TestAssignment', 'TestFailure', 'Defect', 'Announcement') NOT NULL,
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_not_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 24. audit_logs
CREATE TABLE audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  actor_email VARCHAR(160) NOT NULL,
  actor_role VARCHAR(40) NOT NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(60) NOT NULL,
  entity_id VARCHAR(64) NULL,
  details TEXT,
  ip_address VARCHAR(64) DEFAULT '127.0.0.1',
  status VARCHAR(20) NOT NULL DEFAULT 'Success',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_aud_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_aud_created (created_at)
) ENGINE=InnoDB;
