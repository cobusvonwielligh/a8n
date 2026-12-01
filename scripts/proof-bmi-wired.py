"""Exercise the actual pinned BMI application after A8N's reviewed source apply.

This runs a real production build in isolated Chromium contexts with synthetic
browser data. It does not prove the installed VSIX composer or a hosted DB.
"""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright, expect


DATABASE = "a8n:bmi-calculator:bmi-history-v1"
PIN = "cedffe4cfd7b55f64632e27f4aca6d9cf5555f61"
READ = """async name => {
  const db = await new Promise((resolve,reject)=>{
    const open=indexedDB.open(name,1);
    open.onsuccess=()=>resolve(open.result);
    open.onerror=()=>reject(open.error);
  });
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('records','readonly');
      const get=tx.objectStore('records').get('snapshot');
      let value;
      get.onsuccess=()=>{value=get.result;};
      tx.oncomplete=()=>resolve(value);
      tx.onabort=()=>reject(tx.error);
    });
  } finally {db.close();}
}"""
EXTERNAL_WRITE = """async ({name,snapshot}) => {
  const db=await new Promise((resolve,reject)=>{
    const open=indexedDB.open(name,1);
    open.onsuccess=()=>resolve(open.result);
    open.onerror=()=>reject(open.error);
  });
  try {
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('records','readwrite');
      tx.objectStore('records').put([snapshot],'snapshot');
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error);
    });
  } finally {db.close();}
}"""


def seed_context(browser, origin, data, undo):
    context = browser.new_context(viewport={"width": 1280, "height": 900})
    context.route("**/*", lambda route: route.continue_()
                  if route.request.url.startswith(origin + "/") else route.abort())
    # Initialize the origin before React's first effect. Do not reseed on reload.
    values = json.dumps({"data": data, "lastState": undo})
    context.add_init_script("""
        if (!localStorage.getItem('a8n-proof-seeded')) {
          const values = %s;
          for (const key of Object.keys(values)) localStorage.setItem(key,values[key]);
          localStorage.setItem('a8n-proof-seeded','1');
        }
    """ % values)
    return context


def exercise(root, evidence):
    assert (root / "build" / "index.html").is_file()
    evidence.mkdir(parents=True, exist_ok=True)
    seed = [{"id": f"synthetic-{i}", "weight": str(50 + i), "height": "170",
             "date": f"2026-01-0{i + 1}", "bmi": f"{20 + i}.00"} for i in range(7)]
    legacy = json.dumps(seed)
    prior = json.dumps([seed[0]])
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
                context = seed_context(browser, origin, legacy, prior)
                page = context.new_page()
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(origin + "/", wait_until="networkidle")
                status = page.get_by_role("status")
                cards = page.locator(".data-container .card")
                values = page.locator('[data-test="bmi"]')
                expect(status).to_have_text("Local records ready")
                expect(cards).to_have_count(7)
                expect(values).to_have_text([f"BMI: {row['bmi']}" for row in seed])
                expect(page.locator("canvas")).to_be_visible()
                snapshot = page.evaluate(READ, DATABASE)[0]
                assert snapshot == {"id": "bmi-history", "entries": seed, "undo": [seed[0]]}

                page.locator("#weight").fill("70")
                page.locator("#height").fill("170")
                page.get_by_role("button", name="Calculate BMI").click()
                expect(status).to_have_text("Local records ready")
                expect(cards).to_have_count(7)
                expect(values.last).to_have_text("BMI: 24.22")
                expect(page.locator("#weight")).to_have_value("")
                saved = page.evaluate(READ, DATABASE)[0]
                assert saved["entries"][:-1] == seed[1:]
                assert saved["entries"][-1]["bmi"] == "24.22"
                assert saved["undo"] == [seed[0]]

                cards.first.locator(".delete-btn").click()
                expect(cards).to_have_count(6)
                expect(status).to_have_text("Local records ready")
                deleted = page.evaluate(READ, DATABASE)[0]
                assert deleted["entries"] == saved["entries"][1:]
                assert deleted["undo"] == saved["entries"]
                page.reload(wait_until="networkidle")
                expect(status).to_have_text("Local records ready")
                expect(cards).to_have_count(6)
                page.get_by_role("button", name="Undo", exact=True).click()
                expect(cards).to_have_count(7)
                expect(status).to_have_text("Local records ready")
                restored = page.evaluate(READ, DATABASE)[0]
                assert restored["entries"] == saved["entries"]
                assert restored["undo"] == saved["entries"]

                # Simulate a separate tab's committed change. The stale UI must
                # not overwrite it, clear the form, or claim a successful save.
                external = {**restored, "entries": restored["entries"][1:]}
                page.evaluate(EXTERNAL_WRITE, {"name": DATABASE, "snapshot": external})
                page.locator("#weight").fill("80")
                page.locator("#height").fill("180")
                page.get_by_role("button", name="Calculate BMI").click()
                expect(status).to_have_text("Local records unavailable")
                expect(page.get_by_role("alert")).to_be_visible()
                expect(cards).to_have_count(7)
                expect(page.locator("#weight")).to_have_value("80")
                expect(page.locator("#height")).to_have_value("180")
                assert page.evaluate(READ, DATABASE)[0] == external
                page.get_by_role("button", name="Reload local records").click()
                expect(status).to_have_text("Local records ready")
                expect(cards).to_have_count(6)
                expect(page.locator("#weight")).to_have_value("80")
                page.get_by_role("button", name="Calculate BMI").click()
                expect(status).to_have_text("Local records ready")
                expect(cards).to_have_count(7)
                expect(values.last).to_have_text("BMI: 24.69")
                expect(page.locator("#weight")).to_have_value("")
                recovered = page.evaluate(READ, DATABASE)[0]
                assert recovered["entries"][:-1] == external["entries"]
                assert recovered["entries"][-1]["bmi"] == "24.69"

                # The original two storage keys were never overwritten.
                assert page.evaluate("localStorage.getItem('data')") == legacy
                assert page.evaluate("localStorage.getItem('lastState')") == prior
                page.reload(wait_until="networkidle")
                expect(status).to_have_text("Local records ready")
                expect(values).to_have_text([f"BMI: {row['bmi']}" for row in recovered["entries"]])
                expect(page.locator("canvas")).to_be_visible()
                page.screenshot(path=evidence / "wired-bmi-desktop.png", full_page=True)
                page.set_viewport_size({"width": 390, "height": 844})
                expect(page.locator("#weight")).to_be_visible()
                expect(cards).to_have_count(7)
                page.screenshot(path=evidence / "wired-bmi-mobile.png", full_page=True)

                # Once the database has a committed snapshot, malformed legacy
                # storage must not obstruct a new mount. Requires lazy migration.
                page.evaluate("localStorage.setItem('data','{broken')")
                page.reload(wait_until="networkidle")
                expect(status).to_have_text("Local records ready")
                expect(cards).to_have_count(7)
                assert page.evaluate(READ, DATABASE)[0] == recovered
                assert page.evaluate("localStorage.getItem('data')") == "{broken"
                context.close()

                # Separate origin storage: first migration failure must not
                # create a committed empty snapshot or erase the source.
                broken = seed_context(browser, origin, "{broken", prior)
                page = broken.new_page()
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(origin + "/", wait_until="networkidle")
                expect(page.get_by_role("status")).to_have_text("Local records unavailable")
                assert page.evaluate("localStorage.getItem('data')") == "{broken"
                page.evaluate("(value)=>localStorage.setItem('data',value)", legacy)
                page.get_by_role("button", name="Reload local records").click()
                expect(page.get_by_role("status")).to_have_text("Local records ready")
                expect(page.locator(".data-container .card")).to_have_count(7)
                assert page.evaluate(READ, DATABASE)[0]["entries"] == seed
                broken.close()
                assert not errors, errors
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)
    (evidence / "browser-proof.json").write_text(json.dumps({
        "sourceSha": PIN, "mode": "reviewed-source-wiring-production-build",
        "syntheticDataOnly": True, "indexedDB": True, "migration": True,
        "legacyBytesPreserved": True, "retention": True, "deleteUndoReload": True,
        "conflictPreservesFormAndDatabase": True, "recovery": True,
        "corruptLegacyAfterCommit": True, "failedInitialMigrationRetry": True,
        "chartVisible": True, "pageErrors": errors, "installedVSIXVerified": False
    }, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app", type=Path)
    parser.add_argument("evidence", type=Path)
    args = parser.parse_args()
    exercise(args.app.resolve(), args.evidence.resolve())
