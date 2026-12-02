import os
import requests

BASE_URL = os.environ.get("ARMS_BASE_URL", "http://127.0.0.1:3000/api/v1")


def get_token(email: str, password: str = "DemoPass@2026") -> str:
    resp = requests.post(f"{BASE_URL}/auth/login", json={"email": email, "password": password}, timeout=5)
    assert resp.status_code == 200, f"Login failed: {resp.text}"
    return resp.json()["token"]


def test_health_endpoint():
    resp = requests.get(f"{BASE_URL}/health", timeout=5)
    assert resp.status_code == 200
    assert resp.json()["status"] == "healthy"


def test_duplicate_student_uid_rejected():
    token = get_token("admin@arms-qa.edu")
    resp = requests.post(
        f"{BASE_URL}/students",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "student_uid": "STU2026001",
            "full_name": "Duplicate Probe",
            "email": "dup_probe@arms-qa.edu",
            "department_id": 1,
            "course_id": 1,
            "semester_id": 1,
            "section_id": 1,
        },
        timeout=5,
    )
    assert resp.status_code == 409


def test_marks_exceeding_maximum_rejected():
    token = get_token("faculty@arms-qa.edu")
    resp = requests.post(
        f"{BASE_URL}/results",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "examination_id": 1,
            "student_id": 1,
            "subject_id": 1,
            "internal_marks": 35,
            "external_marks": 40,
            "assignment_marks": 8,
            "practical_marks": 8,
        },
        timeout=5,
    )
    assert resp.status_code == 400
