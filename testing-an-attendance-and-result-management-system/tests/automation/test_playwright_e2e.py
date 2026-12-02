import os
from playwright.sync_api import sync_playwright

APP_URL = os.environ.get("ARMS_APP_URL", "http://127.0.0.1:3000")


def test_e2e_login_and_qa_navigation():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(APP_URL)

        # Sign in via Software Tester quick demo or form
        page.get_by_role("button", name="Software Tester").click()
        page.wait_for_selector("text=Test Execution")

        # Navigate across QA modules
        page.get_by_role("button", name="Test Cases").click()
        page.wait_for_selector("text=TC001")

        page.get_by_role("button", name="Automation Testing").click()
        page.wait_for_selector("text=Run Unit Suite")
        browser.close()
