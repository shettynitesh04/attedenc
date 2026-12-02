export type RoleSlug = 'super_admin' | 'dept_admin' | 'faculty' | 'student' | 'tester';

export type NavPageId =
  | 'overview'
  | 'students'
  | 'faculty'
  | 'departments'
  | 'subjects'
  | 'attendance'
  | 'examinations'
  | 'results'
  | 'software_testing'
  | 'test_cases'
  | 'test_execution'
  | 'automation_testing'
  | 'defect_tracking'
  | 'test_reports'
  | 'notifications'
  | 'audit_logs'
  | 'settings';

export interface AuthUser {
  id: number;
  fullName: string;
  email: string;
  roleSlug: RoleSlug;
  roleName: string;
  permissions: string[];
  lastLoginAt?: string;
  studentProfile?: { id: number; student_uid: string; section_id: number } | null;
  facultyProfile?: { id: number; employee_code: string; department_id: number } | null;
}

export interface Student {
  id: number;
  student_uid: string;
  full_name: string;
  email: string;
  phone: string;
  gender: string;
  date_of_birth: string;
  department_id: number;
  department_code: string;
  department_name: string;
  course_id: number;
  course_code: string;
  semester_id: number;
  semester_name: string;
  section_id: number;
  section_name: string;
  admission_year: number;
  guardian_name: string;
  address: string;
  status: string;
}

export interface Faculty {
  id: number;
  employee_code: string;
  full_name: string;
  email: string;
  phone: string;
  department_id: number;
  department_code: string;
  department_name: string;
  designation: string;
  qualification: string;
  joined_date: string;
  status: string;
  assigned_subjects_count: number;
}

export interface Subject {
  id: number;
  department_id: number;
  department_code: string;
  course_id: number;
  course_code: string;
  semester_id: number;
  semester_number: number;
  code: string;
  short_code?: string;
  name: string;
  credits: number;
  max_internal: number;
  max_external: number;
  max_assignment: number;
  max_practical: number;
  room_allocation?: string;
}

export interface AttendanceRecord {
  id: number;
  student_id: number;
  student_uid: string;
  student_name: string;
  subject_id: number;
  subject_code: string;
  subject_name: string;
  section_id: number;
  section_name: string;
  faculty_name: string | null;
  attendance_date: string;
  status: 'Present' | 'Absent' | 'Late' | 'On Duty';
  remarks: string;
}

export interface AttendanceSummaryRow {
  student_id: number;
  student_uid: string;
  student_name: string;
  department_code: string;
  section_name: string;
  conducted_classes: number;
  present_classes: number;
  absent_classes: number;
  percentage: number;
  is_shortage: boolean;
}

export interface Examination {
  id: number;
  title: string;
  exam_type: string;
  academic_year_id: number;
  year_label: string;
  semester_id: number;
  semester_name: string;
  start_date: string;
  end_date: string;
  status: string;
}

export interface ResultRecord {
  id: number;
  examination_id: number;
  examination_title: string;
  exam_type: string;
  student_id: number;
  student_uid: string;
  student_name: string;
  subject_id: number;
  subject_code: string;
  subject_name: string;
  credits: number;
  internal_marks: number;
  external_marks: number;
  assignment_marks: number;
  practical_marks: number;
  total_marks: number;
  max_marks: number;
  percentage: number;
  grade: string;
  grade_point: number;
  result_status: 'Pass' | 'Fail';
  is_approved: number;
  is_published: number;
}

export type TestStatus = 'Not Executed' | 'Passed' | 'Failed' | 'Blocked' | 'Retest Required';
export type TestingType =
  | 'Unit'
  | 'Integration'
  | 'Functional'
  | 'System'
  | 'Regression'
  | 'Performance'
  | 'Security'
  | 'Usability'
  | 'Acceptance';

export interface TestCase {
  id: number;
  case_code: string;
  suite_id: number | null;
  suite_name: string | null;
  requirement_id: string;
  scenario: string;
  description: string;
  preconditions: string;
  test_steps: string;
  test_input_data: string;
  expected_result: string;
  actual_result: string;
  priority: 'Critical' | 'High' | 'Medium' | 'Low';
  test_type: TestingType;
  execution_status: TestStatus;
  assigned_to: string;
  last_executed_by: string | null;
  last_executed_at: string | null;
  remarks: string;
  is_automated: number;
  evidence_count: number;
}

export interface Defect {
  id: number;
  defect_code: string;
  test_case_id: number | null;
  case_code: string | null;
  title: string;
  description: string;
  steps_to_reproduce: string;
  expected_behavior: string;
  actual_behavior: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  priority: 'P1' | 'P2' | 'P3' | 'P4';
  status: 'New' | 'Open' | 'In Progress' | 'Fixed' | 'Retest' | 'Reopened' | 'Closed';
  module_name: string;
  assigned_developer: string;
  assigned_tester: string;
  resolution_details: string;
  retesting_status: string;
  comment_count: number;
  evidence_count: number;
  created_at: string;
  updated_at: string;
}

export interface NotificationItem {
  id: number;
  category: string;
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}

export interface AuditLogItem {
  id: number;
  actor_email: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: string;
  ip_address: string;
  status: string;
  created_at: string;
}

export interface QaTopic {
  id: number;
  category: 'Methodology' | 'SRS_Topic';
  topic_code: string;
  title: string;
  subtopic: string;
  description: string;
  sort_order: number;
  updated_at?: string;
}
