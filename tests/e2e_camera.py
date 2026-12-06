"""End-to-end walkthrough of the real webcam path with Chromium's fake capture device.

Prerequisites: `pip install playwright`, a Chromium binary (set CHROMIUM if not /usr/bin/chromium),
and both servers running (frontend :3000, backend :8000).
"""
import os

from playwright.sync_api import sync_playwright

URL = os.getenv("BASE_URL", "http://127.0.0.1:3000")
CHROMIUM = os.getenv("CHROMIUM", "/usr/bin/chromium")


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=CHROMIUM,
            headless=True,
            args=[
                "--no-sandbox",
                "--use-fake-device-for-media-stream",
                "--use-fake-ui-for-media-stream",
                "--autoplay-policy=no-user-gesture-required",
            ],
        )
        context = browser.new_context(
            viewport={"width": 1280, "height": 800},
            permissions=["camera"],
        )
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on(
            "console",
            lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None,
        )

        page.goto(URL, wait_until="networkidle")
        page.get_by_role("button", name="This laptop").click()
        page.get_by_placeholder("Priya").fill("Priya")
        page.get_by_placeholder("Sam").fill("Sam")
        page.get_by_role("button", name="2", exact=True).click()
        page.get_by_role("button", name="Start the show").click()
        page.get_by_text("Pass the laptop to").wait_for(timeout=8000)
        print("pass screen: ok")

        page.get_by_role("button", name="I'm Priya — show my card").click()
        page.get_by_role("button", name="I've got it — start the countdown").click()
        page.get_by_text("Get in position").wait_for(timeout=8000)
        print("countdown visible (real camera)")
        page.get_by_text("SILENT!", exact=True).wait_for(timeout=6000)
        print("recording started")
        page.get_by_text("Nice mime, Priya.").wait_for(timeout=40000)
        print("Priya handoff reached after real MediaRecorder upload")

        page.get_by_role("button", name="Pass to Sam").click()
        page.get_by_role("button", name="I'm Sam — show my card").click()
        page.get_by_role("button", name="I've got it — start the countdown").click()
        page.get_by_text("SILENT!", exact=True).wait_for(timeout=12000)
        page.get_by_text("Nice mime, Sam.").wait_for(timeout=40000)
        print("Sam handoff reached after real MediaRecorder upload")

        page.get_by_role("button", name="Let's hear them all").click()
        page.get_by_text("The AI judge says").first.wait_for(timeout=90000)
        print("reveal reached")
        print(page.locator("body").inner_text()[:700])
        print("page errors:", errors[:5])
        browser.close()


if __name__ == "__main__":
    run()
