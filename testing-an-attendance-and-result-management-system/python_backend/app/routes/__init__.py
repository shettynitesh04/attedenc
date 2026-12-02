from functools import wraps
from flask import Blueprint, request, jsonify
from flask_jwt_extended import create_access_token, jwt_required, get_jwt, verify_jwt_in_request
from marshmallow import Schema, fields, ValidationError
from werkzeug.security import generate_password_hash, check_password_hash
from app import db
from app.models import User, Role, Student, Attendance, Result, TestCase, Defect
from app.services.calculations import calculate_attendance_percentage, calculate_result_metrics

api_bp = Blueprint("api", __name__)


def role_required(*allowed_roles):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            verify_jwt_in_request()
            claims = get_jwt()
            if claims.get("role") not in allowed_roles:
                return jsonify({"error": "Access denied for your role."}), 403
            return fn(*args, **kwargs)
        return wrapper
    return decorator


class StudentSchema(Schema):
    student_uid = fields.Str(required=True)
    full_name = fields.Str(required=True)
    email = fields.Email(required=True)
    department_id = fields.Int(required=True)


@api_bp.post("/auth/login")
def login():
    data = request.get_json() or {}
    user = User.query.filter_by(email=data.get("email", "").lower()).first()
    if not user or not check_password_hash(user.password_hash, data.get("password", "")):
        return jsonify({"error": "Invalid email or password"}), 401
    role = Role.query.get(user.role_id)
    token = create_access_token(identity=str(user.id), additional_claims={"role": role.slug})
    return jsonify({"token": token, "role": role.slug})


@api_bp.get("/students")
@jwt_required()
def list_students():
    students = Student.query.order_by(Student.student_uid.asc()).all()
    return jsonify([{"id": s.id, "student_uid": s.student_uid, "full_name": s.full_name} for s in students])


@api_bp.post("/students")
@role_required("super_admin", "dept_admin")
def create_student():
    try:
        payload = StudentSchema().load(request.get_json() or {})
    except ValidationError as err:
        return jsonify({"error": err.messages}), 400
    if Student.query.filter_by(student_uid=payload["student_uid"]).first():
        return jsonify({"error": "Duplicate student UID"}), 409
    student = Student(**payload)
    db.session.add(student)
    db.session.commit()
    return jsonify({"id": student.id, "student_uid": student.student_uid}), 201


@api_bp.post("/results")
@role_required("super_admin", "dept_admin", "faculty")
def enter_result():
    data = request.get_json() or {}
    try:
        metrics = calculate_result_metrics(
            float(data["internal_marks"]),
            float(data["external_marks"]),
            float(data["assignment_marks"]),
            float(data["practical_marks"]),
        )
    except (KeyError, ValueError) as exc:
        return jsonify({"error": str(exc)}), 400
    res = Result(
        examination_id=data["examination_id"],
        student_id=data["student_id"],
        subject_id=data["subject_id"],
        internal_marks=data["internal_marks"],
        external_marks=data["external_marks"],
        assignment_marks=data["assignment_marks"],
        practical_marks=data["practical_marks"],
        total_marks=metrics["total_marks"],
        percentage=metrics["percentage"],
        grade=metrics["grade"],
        result_status=metrics["result_status"],
    )
    db.session.add(res)
    db.session.commit()
    return jsonify(metrics), 201
