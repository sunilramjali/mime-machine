"""Host laptop + two phones: create a QR room, join from phones, record, vote, finish.

Uses Chromium's fake camera in three contexts. Prerequisites: both servers running, playwright
and chromium installed.
"""
import os

from playwright.sync_api import sync_playwright

URL = os.getenv("BASE_URL", "http://127.0.0.1:3000")
CHROMIUM = os.getenv("CHROMIUM", "/usr/bin/chromium")

ARGS = [
    "--no-sandbox",
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
]


def record_mime(phone, name):
    phone.bring_to_front()
    phone.get_by_role("button", name="I've got it — start the countdown").click()
    try:
        phone.get_by_text("SILENT!", exact=True).wait_for(timeout=15000)
    except Exception:
        print(f"{name} did not start recording. Screen:", phone.locator("body").inner_text()[:600])
        phone.screenshot(path=f"/tmp/phone_{name}_fail.png")
        raise
    phone.get_by_text("Mime received.", exact=True).wait_for(timeout=45000)
    phone.get_by_text("Sound ready.", exact=True).wait_for(timeout=60000)
    print(f"{name}: mime recorded and scored")


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROMIUM, headless=True, args=ARGS)
        errors = []

        def new_page(kind):
            ctx = browser.new_context(
                viewport={"width": 420, "height": 860} if kind == "phone" else {"width": 1280, "height": 800},
                permissions=["camera"],
            )
            page = ctx.new_page()
            page.on("pageerror", lambda e: errors.append(f"{kind}: {e}"))
            page.on(
                "console",
                lambda m: errors.append(f"{kind} console.{m.type}: {m.text}")
                if m.type == "error"
                else None,
            )
            return page

        host = new_page("host")
        host.goto(URL, wait_until="networkidle")
        host.get_by_role("button", name="Phones · QR join").click()
        host.get_by_role("button", name="1", exact=True).click()
        host.get_by_role("button", name="Create the room →").click()
        host.get_by_text("Scan to join").wait_for(timeout=10000)
        code = host.get_by_test_id("room-code").inner_text().strip()
        host.screenshot(path="/tmp/phones_qr.png")
        print("room created:", code)

        phones = {}
        for name in ("Maya", "Leo"):
            phone = new_page("phone")
            phone.goto(f"{URL}/join/{code}", wait_until="networkidle")
            phone.get_by_placeholder("Your name").fill(name)
            phone.get_by_role("button", name="Join the cast →").click()
            phone.get_by_text(f"You're in, {name}.").wait_for(timeout=10000)
            phones[name] = phone
            print(f"{name}: joined from phone")

        host.get_by_text("Maya", exact=True).wait_for(timeout=8000)
        host.get_by_text("Leo", exact=True).wait_for(timeout=8000)
        host.get_by_role("button", name="Start the show →").click()
        host.get_by_text("Mimes in progress").wait_for(timeout=10000)
        print("host started round 1")

        record_mime(phones["Maya"], "Maya")
        record_mime(phones["Leo"], "Leo")

        host.get_by_role("button", name="Let's watch them →").click()
        host.get_by_text("Impostor round · watch closely").wait_for(timeout=15000)
        phones["Maya"].screenshot(path="/tmp/phones_done.png")
        host.get_by_role("button", name="Next mime →").click()
        host.get_by_role("button", name="To the vote →").click()
        host.get_by_text("Phones out.").wait_for(timeout=8000)

        for name, suspect in (("Maya", "Leo"), ("Leo", "Maya")):
            phone = phones[name]
            phone.get_by_text("Tap your suspect").wait_for(timeout=10000)
            phone.locator("button").filter(has_text=suspect).first.click()
            phone.get_by_role("button", name=f"Accuse {suspect} →").click()
            phone.get_by_text("Vote locked.").wait_for(timeout=10000)
            print(f"{name}: vote locked")

        host.get_by_role("button", name="Reveal the impostor →").click()
        host.get_by_text("had the decoy prompt.").wait_for(timeout=10000)
        host.screenshot(path="/tmp/phones_result.png")
        host.get_by_role("button", name="Final scores →").click()
        host.get_by_role("button", name="Final results →").click()
        host.get_by_text("Body-language report card").wait_for(timeout=15000)
        print("host reached the end screen")

        phones["Maya"].get_by_text("That's a wrap.").wait_for(timeout=10000)
        print("phone saw the wrap-up")

        print("page errors:", errors[:8])
        browser.close()


if __name__ == "__main__":
    run()
