"""Full one-round game: the round is the impostor round, through the vote to the end screen.

Uses Chromium's fake camera. Prerequisites: both servers running, playwright + chromium installed.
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
        page.get_by_role("button", name="1", exact=True).click()
        page.get_by_text("Round 1 is the").wait_for(timeout=5000)
        page.get_by_role("button", name="Start the show").click()

        # Pass screen should announce the impostor round.
        page.get_by_text("Impostor round · one of you has a decoy prompt").wait_for(timeout=8000)
        page.screenshot(path="/tmp/impostor_pass.png")
        print("pass screen impostor badge: ok")

        for name, next_name in (("Priya", "Sam"), ("Sam", None)):
            page.get_by_role("button", name=f"I'm {name} — show my card").click()
            page.get_by_role("button", name="I've got it — start the countdown").click()
            page.get_by_text("SILENT!", exact=True).wait_for(timeout=12000)
            page.get_by_text(f"Nice mime, {name}.").wait_for(timeout=40000)
            if next_name:
                page.get_by_role("button", name=f"Pass to {next_name}").click()

        page.get_by_role("button", name="Let's hear them all").click()
        page.get_by_text("Impostor round · watch closely").wait_for(timeout=90000)
        page.get_by_role("button", name="Next mime →").click()
        page.get_by_role("button", name="To the vote →").click()
        print("impostor reveals: ok")

        for voter, suspect in (("Priya", "Sam"), ("Sam", "Priya")):
            page.get_by_role("button", name=f"I'm {voter} — let me vote →").click()
            page.locator("main button").filter(has_text=suspect).first.click()
            page.get_by_role("button", name=f"Accuse {suspect} →").click()

        caught = page.get_by_text("CAUGHT!").is_visible() or page.get_by_text("ESCAPED!").is_visible()
        page.get_by_text("had the decoy prompt.").wait_for(timeout=8000)
        page.screenshot(path="/tmp/impostor_result.png")
        print("impostor result shown:", "caught" if page.get_by_text("CAUGHT!").is_visible() else "escaped", caught)

        page.get_by_role("button", name="Final scores →").click()
        page.get_by_text("The impostor round, settled").wait_for(timeout=8000)
        page.get_by_role("button", name="Final results →").click()
        page.get_by_text("Body-language report card").wait_for(timeout=8000)
        print("end screen reached")
        print("page errors:", errors[:5])
        browser.close()


if __name__ == "__main__":
    run()
