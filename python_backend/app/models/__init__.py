from datetime import datetime
from app import db


class Role(db.Model):
    __tablename__ = "roles"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(80), unique=True, nullable=False)
    slug = db.Column(db.String(40), unique=True, nullable=False)
    description = db.Column(db.Text)


class User(db.Model):
    __tablename__ = "users"
    id = db.Column(db.Integer, primary_key=True)
    role_id = db.Column(db.Integer, db.ForeignKey("roles.id"), nullable=False)
    full_name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(160), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    is_active = db.Column(db.Boolean, default=True, nullable=False)
    failed_attempts = db.Column(db.Integer, default=0, nullable=False)
    locked_until = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)


class Department(db.Model):
    __tablename__ = "departments"
    id = db.Column(db.Integer, primary_key=True)
    code = db.Column(db.String(16), unique=True, nullable=False)
    name = db.Column(db.String(120), unique=True, nullable=False)
    head_name = db.Column(db.String(120))


class Student(db.Model):
    __tablename__ = "students"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), unique=True, nullable=True)
    student_uid = db.Column(db.String(32), unique=True, nullable=False, index=True)
    full_name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(160), unique=True, nullable=False)
    department_id = db.Column(db.Integer, db.ForeignKey("departments.id"), nullable=False)
    status = db.Column(db.String(20), default="Active", nullable=False)


class Subject(db.Model):
    __tablename__ = "subjects"
    id = db.Column(db.Integer, primary_key=True)
    department_id = db.Column(db.Integer, db.ForeignKey("departments.id"), nullable=False)
    code = db.Column(db.String(20), unique=True, nullable=False)
    name = db.Column(db.String(140), nullable=False)
    credits = db.Column(db.Integer, default=4, nullable=False)
    max_internal = db.Column(db.Integer, default=30, nullable=False)
    max_external = db.Column(db.Integer, default=50, nullable=False)
    max_assignment = db.Column(db.Integer, default=10, nullable=False)
    max_practical = db.Column(db.Integer, default=10, nullable=False)


class Attendance(db.Model):
    __tablename__ = "attendance"
    id = db.Column(db.Integer, primary_key=True)
    student_id = db.Column(db.Integer, db.ForeignKey("students.id"), nullable=False)
    subject_id = db.Column(db.Integer, db.ForeignKey("subjects.id"), nullable=False)
    attendance_date = db.Column(db.Date, nullable=False)
    status = db.Column(db.Enum("Present", "Absent", "Late", "On Duty"), nullable=False)
    __table_args__ = (
        db.UniqueConstraint("student_id", "subject_id", "attendance_date", name="uq_att_daily"),
    )


class Result(db.Model):
    __tablename__ = "results"
    id = db.Column(db.Integer, primary_key=True)
    examination_id = db.Column(db.Integer, nullable=False)
    student_id = db.Column(db.Integer, db.ForeignKey("students.id"), nullable=False)
    subject_id = db.Column(db.Integer, db.ForeignKey("subjects.id"), nullable=False)
    internal_marks = db.Column(db.Float, nullable=False)
    external_marks = db.Column(db.Float, nullable=False)
    assignment_marks = db.Column(db.Float, nullable=False)
    practical_marks = db.Column(db.Float, nullable=False)
    total_marks = db.Column(db.Float, nullable=False)
    percentage = db.Column(db.Float, nullable=False)
    grade = db.Column(db.String(4), nullable=False)
    result_status = db.Column(db.Enum("Pass", "Fail"), nullable=False)
    is_published = db.Column(db.Boolean, default=False, nullable=False)


class TestCase(db.Model):
    __tablename__ = "test_cases"
    id = db.Column(db.Integer, primary_key=True)
    case_code = db.Column(db.String(32), unique=True, nullable=False)
    scenario = db.Column(db.String(220), nullable=False)
    test_type = db.Column(db.String(32), nullable=False)
    priority = db.Column(db.String(16), nullable=False)
    execution_status = db.Column(db.String(32), default="Not Executed", nullable=False)


class Defect(db.Model):
    __tablename__ = "defects"
    id = db.Column(db.Integer, primary_key=True)
    defect_code = db.Column(db.String(32), unique=True, nullable=False)
    test_case_id = db.Column(db.Integer, db.ForeignKey("test_cases.id"), nullable=True)
    title = db.Column(db.String(220), nullable=False)
    severity = db.Column(db.String(20), nullable=False)
    status = db.Column(db.String(20), default="New", nullable=False)
