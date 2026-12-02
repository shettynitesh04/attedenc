import os
import requests

BASE_URL = os.environ.get("ARMS_BASE_URL", "http://127.0.0.1:3000/api/v1")


def test_unauthenticated_students_denied():
    resp = requests.get(f"{BASE_URL}/students", timeout=5)
    assert resp.status_code == 401


def test_sqli_login_payload_blocked():
    resp = requests.post(
        f"{BASE_URL}/auth/login",
        json={"email": "' OR 1=1 --", "password": "' OR '1'='1"},
        timeout=5,
    )
    assert resp.status_code in (400, 401)


def test_student_idor_results_blocked():
    login = requests.post(
        f"{BASE_URL}/auth/login",
        json={"email": "student@arms-qa.edu", "password": "DemoPass@2026"},
        timeout=5,
    )
    token = login.json()["token"]
    resp = requests.get(
        f"{BASE_URL}/results?studentId=2",
        headers={"Authorization": f"Bearer {token}"},
        timeout=5,
    )
    assert resp.status_code == 403
