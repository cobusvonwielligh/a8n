"""Actual pinned BMI app behavioral baseline; never changes the source checkout.

Run against a production build of the original app. Synthetic browser storage
only. This is not A8N-generated wiring evidence.
"""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import subprocess
from threading import Thread

from playwright.sync_api import sync_playwright, expect

PIN = "cedffe4cfd7b55f64632e27f4aca6d9cf5555f61"


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args], text=True).strip()


def exercise(root, evidence):
    assert git(root, "rev-parse", "HEAD") == PIN
    assert not git(root, "status", "--porcelain", "--untracked-files=no")
    assert (root / "build" / "index.html").is_file()
    evidence.mkdir(parents=True, exist_ok=True)
    seed = [{"id": f"synthetic-{i}", "weight": str(50 + i), "height": "170",
             "date": f"2026-01-0{i + 1}", "bmi": f"{20 + i}.00"} for i in range(7)]
    errors = []
    server = ThreadingHTTPServer(("127.0.0.1", 0),
                                 partial(SimpleHTTPRequestHandler, directory=str(root / "build")))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    origin = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            try:
                context = browser.new_context(viewport={"width": 1280, "height": 900})
                context.route("**/*", lambda route: route.continue_()
                              if route.request.url.startswith(origin + "/") else route.abort())
                page = context.new_page()
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(origin + "/", wait_until="networkidle")
                page.evaluate("(records)=>localStorage.setItem('data',JSON.stringify(records))", seed)
                page.reload(wait_until="networkidle")

                cards = page.locator(".data-container .card")
                bmi_values = page.locator('[data-test="bmi"]')
                expect(cards).to_have_count(7)
                expect(bmi_values).to_have_text([f"BMI: {row['bmi']}" for row in seed])
                expect(page.locator("canvas")).to_be_visible()

                page.locator("#weight").fill("70")
                page.locator("#height").fill("170")
                page.get_by_role("button", name="Calculate BMI").click()
                expect(cards).to_have_count(7)
                expect(bmi_values.last).to_have_text("BMI: 24.22")
                page.wait_for_function("JSON.parse(localStorage.getItem('data')).some(x=>x.bmi==='24.22')")
                saved = page.evaluate("JSON.parse(localStorage.getItem('data'))")
                assert saved[:-1] == seed[1:], saved
                assert saved[-1]["weight"] == "70" and saved[-1]["height"] == "170"
                assert isinstance(saved[-1]["bmi"], str)

                cards.first.locator(".delete-btn").click()
                expect(cards).to_have_count(6)
                page.wait_for_function("(expected)=>JSON.stringify(JSON.parse(localStorage.getItem('data')))===JSON.stringify(expected)", arg=saved[1:])
                assert page.evaluate("JSON.parse(localStorage.getItem('lastState'))") == saved
                page.get_by_role("button", name="Undo", exact=True).click()
                expect(cards).to_have_count(7)
                page.wait_for_function("(expected)=>JSON.stringify(JSON.parse(localStorage.getItem('data')))===JSON.stringify(expected)", arg=saved)
                page.reload(wait_until="networkidle")
                expect(bmi_values).to_have_text([f"BMI: {row['bmi']}" for row in saved])
                expect(page.locator("canvas")).to_be_visible()
                page.screenshot(path=evidence / "original-bmi-desktop.png", full_page=True)
                page.set_viewport_size({"width": 390, "height": 844})
                expect(page.locator("#weight")).to_be_visible()
                expect(cards).to_have_count(7)
                page.screenshot(path=evidence / "original-bmi-mobile.png", full_page=True)
                assert not errors, errors
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)
    assert not git(root, "status", "--porcelain", "--untracked-files=no")
    (evidence / "baseline.json").write_text(json.dumps({
        "sourceSha": PIN, "mode": "original-unmodified-app",
        "syntheticDataOnly": True, "retention": True, "deleteUndo": True,
        "reload": True, "bmiString": True, "chartVisible": True,
        "sourceUnchanged": True, "pageErrors": errors,
        "a8nWiringVerified": False
    }, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app", type=Path)
    parser.add_argument("evidence", type=Path)
    args = parser.parse_args()
    exercise(args.app.resolve(), args.evidence.resolve())
