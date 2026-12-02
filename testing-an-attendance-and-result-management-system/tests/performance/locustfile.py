from locust import HttpUser, task, between


class ArmsQaUser(HttpUser):
    wait_time = between(0.5, 2.0)
    token = ""

    def on_start(self):
        resp = self.client.post(
            "/api/v1/auth/login",
            json={"email": "admin@arms-qa.edu", "password": "DemoPass@2026"},
        )
        if resp.status_code == 200:
            self.token = resp.json().get("token", "")

    @task(3)
    def view_overview(self):
        self.client.get(
            "/api/v1/dashboard/overview",
            headers={"Authorization": f"Bearer {self.token}"},
        )

    @task(2)
    def list_students(self):
        self.client.get(
            "/api/v1/students?limit=25",
            headers={"Authorization": f"Bearer {self.token}"},
        )

    @task(2)
    def view_qa_analytics(self):
        self.client.get(
            "/api/v1/qa/analytics",
            headers={"Authorization": f"Bearer {self.token}"},
        )
