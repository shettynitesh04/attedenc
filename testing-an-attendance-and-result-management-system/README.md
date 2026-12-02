# Testing an Attendance and Result Management System

A full-stack Academic Attendance & Result Management System paired with an integrated Software Testing, Automated Verification, Defect Tracking, and Quality Assurance Platform.

## Architecture Overview

- **Live Runtime (Port 3000)**: React 19 + TypeScript + Tailwind CSS + Recharts frontend served by Express + TypeScript REST API (`/api/v1/*`) backed by a 24-table relational SQLite database (`better-sqlite3` with foreign keys, unique constraints, indexes, and ACID transactions).
- **Reference Python/Flask & MySQL Package**: Complete Flask + SQLAlchemy + Marshmallow + Flask-JWT-Extended codebase (`python_backend/`) and MySQL 8.0 / TiDB Cloud DDL (`database/mysql_schema.sql`).
- **Automated Testing Suites**: Live in-process Unit, API Integration, OWASP Security, Concurrent Load, and Regression test engine plus standalone Pytest (`tests/unit`, `tests/integration`, `tests/security`), Playwright (`tests/automation`), Locust (`tests/performance`), Postman (`tests/postman`), and GitHub Actions (`.github/workflows/ci_cd_qa.yml`).

## Demo Role Accounts (Password: `DemoPass@2026`)

| Role | Email |
| --- | --- |
| Super Administrator | `admin@arms-qa.edu` |
| Department Administrator | `deptadmin@arms-qa.edu` |
| Faculty | `faculty@arms-qa.edu` |
| Student | `student@arms-qa.edu` |
| Software Tester | `tester@arms-qa.edu` |

## Quick Start (Live Node/SQLite App)

```bash
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:3000`.

## Running Python / Pytest / Locust / Playwright Suites

```bash
pip install -r python_backend/requirements.txt
coverage run -m pytest tests/unit -v && coverage report -m
pytest tests/integration tests/security -v
locust -f tests/performance/locustfile.py --host=http://127.0.0.1:3000
pytest tests/automation/test_playwright_e2e.py -v
```
