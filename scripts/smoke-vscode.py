"""Run with Python Playwright, a visible or virtual display, and VSCODE_BINARY."""
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread, Event
import json
import os
import re
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import Error, expect, sync_playwright
from importlib import import_module

ROOT = Path(__file__).resolve().parents[1]
EXAMPLE = ROOT / "examples/discount/workflow.json"


def webview(page, selector, title=None):
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        for frame in page.frames:
            try:
                if frame.is_detached():
                    continue
                if frame.locator(selector).count() and frame.locator(selector).first.is_visible():
                    if title is None or (frame.locator('#title').count() and frame.locator('#title').text_content() == title):
                        return frame
            except Error as error:
                message = str(error)
                if "Frame was detached" in message:
                    continue
                # VS Code replaces webview CDP targets on editor switches. A
                # stale child frame can report TargetClosedError before Playwright
                # removes it from page.frames; the workbench may still be live.
                if "Target page, context or browser has been closed" in message and frame is not page.main_frame and not page.is_closed():
                    browser = page.context.browser
                    if browser is None or browser.is_connected():
                        continue
                raise
        page.wait_for_timeout(100)
    raise AssertionError(f"Webview control did not appear: {selector}")


def exercise_prompt(page, sidebar, workspace):
    file = workspace / "workflow.json"
    original = file.read_bytes()
    candidate = json.loads(original)
    candidate["name"] = "Installed extension first prompt"
    requests = []
    release = Event()
    request_received = Event()
    class Model(BaseHTTPRequestHandler):
        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            requests.append((self.path, body))
            request_received.set()
            if len(requests) == 1:
                self.send_response(401)
                self.end_headers()
                return
            release.wait(timeout=12)
            requirements = json.loads(body["messages"][1]["content"]).get("requirements", "")
            native = "Bind only exact indexed" in body["messages"][0]["content"]
            if requirements == "Coordinate partner ledger via SendInput" or (requirements == "Orchestrate WhatsApp via SendInput" and not native):
                output = {"unsupported": True}
            elif native:
                plan = {"version":1,"name":"sendWhatsApp","file":"src/send.workflow.ts","input":{"file":"src/input.ts","symbol":"SendInput"},"services":[{"name":"whatsapp","file":"src/whatsapp.service.ts","symbol":"WhatsAppService"}],"steps":[{"id":"sent","service":"whatsapp","method":"sendMessage","args":[{"ref":"input","path":["phoneNumber"]},{"ref":"input","path":["text"]}]}],"returns":{"ref":"sent","path":[]}}
                if requirements == "Orchestrate WhatsApp via SendInput":
                    # The recovered planner is explicitly routed to the
                    # repository's verified framework-neutral v2 target.
                    plan.update({"version": 2, "target": "function", "output": {"file": "src/input.ts", "symbol": "SendResult"}})
                output = plan
            else:
                output = candidate
            result = json.dumps({"choices":[{"message":{"content":json.dumps(output)}}]}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(result)))
            self.end_headers()
            try:
                self.wfile.write(result)
            except (BrokenPipeError, ConnectionResetError):
                # The cancelled client may already have closed the HTTP connection.
                pass
        def log_message(self, *_):
            pass
    # The real installed host uses Ollama's loopback API. No hosted account or key.
    server = ThreadingHTTPServer(("127.0.0.1", 11434), Model)
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        subprocess.run(["node", str(ROOT / "bin/a8nexus.mjs"), "workspace", "profile",
                        "--provider", "ollama", "--model", "a8n-smoke",
                        "--team-size", "1", "--rounds", "1"], cwd=workspace, check=True,
                       capture_output=False)
        prompt = sidebar.locator("#prompt")
        prompt.fill("Rename this workflow Installed extension first prompt in the context of React using JavaScript.")
        sidebar.locator("#roles").select_option("generate")
        sidebar.locator("#send").click()
        expect(sidebar.locator("#error")).to_contain_text("E2000", timeout=30000)
        expect(sidebar.locator("#recovery-hint")).to_contain_text("credentials")
        expect(prompt).to_have_value("Rename this workflow Installed extension first prompt in the context of React using JavaScript.")
        assert file.read_bytes() == original
        expect(sidebar.locator("#send")).to_be_enabled()
        request_received.clear()
        sidebar.locator("#send").click()
        expect(sidebar.locator("#composer")).to_have_attribute("data-running", "true")
        expect(sidebar.locator("#progress")).to_contain_text("waiting for response", timeout=10000)
        expect(sidebar.locator("#cancel-run")).to_be_enabled()
        expect(page.locator(".notifications-toasts").get_by_text("Generating workflow", exact=False)).to_have_count(0)
        # The model is held at the server while the user cancels in A8N.
        assert request_received.wait(timeout=10), "The cancellable model request must actually reach the server"
        sidebar.locator("#cancel-run").click()
        expect(sidebar.locator("#result")).to_contain_text("Generation cancelled", timeout=30000)
        expect(prompt).to_have_value("Rename this workflow Installed extension first prompt in the context of React using JavaScript.")
        assert file.read_bytes() == original, "Cancelled generation must not change the selected workflow"
        expect(sidebar.locator("#send")).to_be_enabled()
        request_received.clear()
        sidebar.locator("#send").click()
        expect(sidebar.locator("#progress")).to_contain_text("waiting for response", timeout=10000)
        expect(sidebar.locator("#cancel-run")).to_be_enabled()
        expect(page.locator(".notifications-toasts").get_by_text("Generating workflow", exact=False)).to_have_count(0)
        evidence = os.environ.get("A8N_CANVAS_EVIDENCE")
        if evidence:
            page.screenshot(path=Path(evidence) / "prompt-loading.png")
        release.set()
        expect(sidebar.locator("#result")).to_contain_text("Workflow updated.", timeout=30000)
        # Check the final idle state as well, so a generic completion message cannot overwrite success.
        expect(sidebar.locator("#roles")).to_be_enabled()
        expect(sidebar.locator("#result")).to_contain_text("Workflow updated.")
        expect(sidebar.locator("#recovery-hint")).to_be_hidden()
        expect(prompt).to_have_value("")
        assert json.loads(file.read_text())["name"] == candidate["name"]
        assert len(requests) == 3 and all(p == "/v1/chat/completions" for p, _ in requests)
        assert all(b["model"] == "a8n-smoke" for _, b in requests)
        assert all(json.loads(b["messages"][1]["content"])["context"]["project"]["adapter"] == "react" for _, b in requests)
        assert all(json.loads(b["messages"][1]["content"])["context"]["project"]["language"] == "javascript" for _, b in requests)
        if evidence:
            page.screenshot(path=Path(evidence) / "prompt-success.png")
        print("Installed VSIX: prompt sent without modal, authentication failure preserved draft, retry displayed activity and saved valid workflow.")
        # Model-discovered effect: the keyword router does not recognise this
        # phrasing, so standalone rejection must recover in the same session.
        fallback_start = len(requests)
        saved_workflow = file.read_bytes()
        prompt.fill("Orchestrate WhatsApp via SendInput")
        sidebar.locator("#roles").select_option("generate")
        sidebar.locator("#send").click()
        expect(sidebar.locator("#integration-verification")).to_have_text("Typecheck passed", timeout=45000)
        expect(sidebar.locator("#integration-apply")).to_be_enabled()
        expect(sidebar.locator("#error")).to_have_text("")
        expect(prompt).to_have_value("Orchestrate WhatsApp via SendInput")
        assert len(requests) == fallback_start + 2, "Exactly one standalone attempt and one native planner request"
        assert "Bind only exact indexed" not in requests[fallback_start][1]["messages"][0]["content"]
        assert "Bind only exact indexed" in requests[fallback_start + 1][1]["messages"][0]["content"]
        assert file.read_bytes() == saved_workflow
        assert not (workspace / "src/send.workflow.a8n.ts").exists()
        sidebar.locator("#integration-discard").click()
        expect(sidebar.locator("#integration-review")).not_to_be_visible()
        expect(sidebar.locator("#send")).to_be_enabled()
        missing_start = len(requests)
        prompt.fill("Coordinate partner ledger via SendInput")
        sidebar.locator("#send").click()
        expect(sidebar.locator("#integration-verification")).to_contain_text("Incomplete", timeout=45000)
        expect(sidebar.locator("#integration-apply")).to_be_disabled()
        expect(sidebar.locator("#integration-graph")).to_be_visible()
        expect(sidebar.locator("#error")).to_have_text("")
        expect(prompt).to_have_value("Coordinate partner ledger via SendInput")
        assert len(requests) == missing_start + 2
        assert file.read_bytes() == saved_workflow
        assert not (workspace / "src/send.workflow.a8n.ts").exists()
        expect(sidebar.locator("#send")).to_be_enabled()
        sidebar.locator("#integration-discard").click()
        print("Installed VSIX: model-discovered standalone refusal recovered once to reviewed native integration; missing contracts preserved draft and files.")
        native_start = len(requests)
        prompt.fill("Send a WhatsApp message using SendInput")
        sidebar.locator("#roles").select_option("integrate")
        summary = sidebar.locator("#context-evidence > summary")
        expect(summary).to_be_visible()
        geometry = summary.evaluate("""el=>{const r=el.getBoundingClientRect(),s=el.querySelector('span').getBoundingClientRect();return {width:r.width,height:r.height,labelWidth:s.width,labelHeight:s.height};}""")
        assert geometry["width"] > 100 and geometry["labelWidth"] > 70 and geometry["labelHeight"] < 64, geometry
        summary.click()
        sidebar.locator("#inspect-context").click()
        expect(sidebar.locator("#evidence-files")).to_contain_text("src/whatsapp.service.ts", timeout=30000)
        expect(sidebar.locator("#evidence-files")).to_contain_text("sendMessage")
        assert len(requests) == native_start, "Local context inspection must not contact the model"
        if evidence:
            page.screenshot(path=Path(evidence) / "context-evidence.png")
        sidebar.locator("#context-evidence > summary").click()
        release.clear()
        request_received.clear()
        sidebar.locator("#send").click()
        expect(sidebar.locator("#cancel-run")).to_be_enabled()
        expect(sidebar.locator("#progress")).to_contain_text("waiting for response", timeout=10000)
        expect(page.locator(".notifications-toasts").get_by_text("Planning native integration", exact=False)).to_have_count(0)
        assert request_received.wait(timeout=10), "Native integration must actually reach the model server"
        release.set()
        expect(sidebar.locator("#integration-verification")).to_have_text("Typecheck passed", timeout=45000)
        expect(sidebar.locator("#integration-steps")).to_contain_text("whatsapp.sendMessage")
        expect(sidebar.locator("#integration-apply")).to_be_enabled()
        assert len(requests) == native_start + 1, ("first native preview", len(requests) - native_start)
        expect(sidebar.locator("#integration-files")).to_contain_text("New · src/send.workflow.a8n.ts")
        expect(sidebar.locator("#inline-review")).to_be_visible()
        expect(sidebar.locator("#review-totals")).to_contain_text("1 file")
        expect(sidebar.locator("#review-file-select")).to_have_value("0")
        expect(sidebar.locator("#review-code")).to_contain_text("services.whatsapp.sendMessage")
        assert not (workspace / "src/send.workflow.a8n.ts").exists(), "Inline review must not write files"
        assert not (workspace / "src/send.workflow.a8n.ts").exists()
        if evidence:
            page.screenshot(path=Path(evidence) / "integration-preview.png")
        sidebar.locator("#integration-discard").click()
        expect(sidebar.locator("#integration-review")).not_to_be_visible()
        assert not (workspace / "src/send.workflow.a8n.ts").exists()
        expect(prompt).to_have_value("Send a WhatsApp message using SendInput")
        expect(sidebar.locator("#send")).to_be_enabled()
        assert len(requests) == native_start + 1, ("discard must not submit", len(requests) - native_start)
        sidebar.locator("#send").click()
        expect(sidebar.locator("#integration-apply")).to_be_enabled(timeout=45000)
        assert len(requests) == native_start + 2, ("second native preview", len(requests) - native_start)
        sidebar.locator("#integration-apply").click()
        expect(sidebar.locator("#result")).to_contain_text("Integration created:",timeout=45000)
        assert "await services.whatsapp.sendMessage(input.phoneNumber, input.text)" in (workspace / "src/send.workflow.a8n.ts").read_text()
        expect(prompt).to_have_value("")
        native_requests = [b for _,b in requests[native_start:]]
        assert len(native_requests) == 2, ("apply must not submit", len(native_requests))
        assert all("Bind only exact indexed" in b["messages"][0]["content"] for b in native_requests)
        assert all("src/whatsapp.service.ts" in b["messages"][1]["content"] for b in native_requests)
        sidebar.locator("#roles").select_option("generate")
        print("Installed VSIX: repository-grounded integration preview, discard and apply verified.")
    finally:
        release.set()
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)
        file.write_bytes(original)


def exercise_inspector_resize(page, canvas, evidence_name):
    """Mandatory installed-webview resize proof; no skip for a narrow editor."""
    viewport = page.evaluate("({width:innerWidth,height:innerHeight})")
    select = canvas.locator("#nodes")
    selected = select.input_value()
    divider = canvas.locator("#inspector-divider")
    evidence = os.environ.get("A8N_CANVAS_EVIDENCE")
    try:
        page.set_viewport_size({"width": 2000, "height": 1100})
        expect(divider).to_be_visible(timeout=15000)
        divider.focus()
        divider.press("Home")
        minimum = int(divider.get_attribute("aria-valuemin"))
        maximum = int(divider.get_attribute("aria-valuemax"))
        assert maximum >= minimum + 64, "Wide layout must provide a usable resize range"
        expect(divider).to_have_attribute("aria-valuenow", str(minimum))
        divider.press("ArrowLeft")
        expect(divider).to_have_attribute("aria-valuenow", str(minimum + 16))
        box = divider.bounding_box()
        assert box and box["height"] > 0
        x, y = box["x"] + box["width"] / 2, box["y"] + min(30, box["height"] / 2)
        page.mouse.move(x, y)
        page.mouse.down()
        try:
            page.mouse.move(x - 40, y, steps=5)
        finally:
            page.mouse.up()
        expect(divider).to_have_attribute("aria-valuenow", str(minimum + 56))
        assert select.input_value() == selected
        if evidence:
            page.screenshot(path=Path(evidence) / (evidence_name + "-wide.png"))
        page.set_viewport_size({"width": 760, "height": 850})
        expect(divider).to_be_hidden(timeout=15000)
        assert canvas.evaluate("innerWidth <= 650")
        bounds = canvas.evaluate("""() => {
          const graph=document.querySelector('main > section').getBoundingClientRect();
          const panel=document.getElementById('inspector').getBoundingClientRect();
          return {stacked:panel.top>=graph.bottom-1,
                  overflow:document.documentElement.scrollWidth>innerWidth+1};
        }""")
        assert bounds["stacked"] and not bounds["overflow"], bounds
        assert select.input_value() == selected
        if evidence:
            page.screenshot(path=Path(evidence) / (evidence_name + "-narrow.png"))
        page.set_viewport_size({"width": 2000, "height": 1100})
        expect(divider).to_be_visible(timeout=15000)
        expect(divider).to_have_attribute("aria-valuenow", str(minimum + 56))
        assert select.input_value() == selected
        divider.dblclick()
        expect(divider).to_have_attribute("aria-valuenow", str(min(maximum, max(minimum, 320))))
    finally:
        page.set_viewport_size(viewport)


def exercise(page, workspace):
    sidebar = webview(page, "#prompt")
    starter = sidebar.locator('button[data-action="start"]')
    expect(starter).to_be_visible()
    expect(sidebar.locator(".brand h1")).to_have_text("A8N")
    expect(sidebar.locator(".brand-mark")).to_be_visible()
    expect(sidebar.locator("img.brand-mark")).to_have_js_property("naturalWidth",128)
    assert sidebar.locator('.brand-tile').bounding_box()['x'] < sidebar.locator('.brand h1').bounding_box()['x']
    expect(sidebar.locator('#model-label')).to_have_text('Model setup')
    expect(sidebar.locator('#target-mode')).to_be_enabled(timeout=30000)
    expect(sidebar.locator('#target-mode')).to_have_value('auto')
    expect(sidebar.locator('#index-status')).to_contain_text('3 files')
    expect(sidebar.locator('#pattern-list')).to_contain_text('pinia:defineStore')
    expect(sidebar.locator('#n8n-status')).to_have_text('Not connected')
    sidebar.locator('.target-disclosure > summary').click()
    sidebar.locator('#target-language').select_option('typescript')
    expect(sidebar.locator('#target-save')).to_be_enabled()
    sidebar.locator('#target-save').click()
    expect(sidebar.locator('#target-status')).to_contain_text('Context ready.')
    expect(sidebar.locator('#target-save')).to_be_disabled()
    sidebar.locator('.target-disclosure > summary').click()
    expect(sidebar.locator('#target-language')).not_to_be_visible()
    expect(sidebar.locator('button[data-action="testProvider"]')).not_to_be_visible()
    expect(sidebar.locator('button[data-action="setup"]')).to_have_count(1)
    # Verify layout geometry from the real installed webview, not from CSS text.
    geometry = sidebar.locator('.toolbar').evaluate("""toolbar => {
      const roles=toolbar.querySelector('#roles').getBoundingClientRect();
      const send=toolbar.querySelector('#send').getBoundingClientRect();
      const model=toolbar.querySelector('.model-button').getBoundingClientRect();
      const icon=toolbar.querySelector('#send svg').getBoundingClientRect();
      const label=toolbar.querySelector('#send span').getBoundingClientRect();
      return {rolesHeight:roles.height,sendHeight:send.height,modelHeight:model.height,
        aligned:Math.abs(roles.top-send.top)<1,iconWidth:icon.width,iconHeight:icon.height,
        centered:Math.abs((icon.left+label.right)/2-(send.left+send.width/2))<1,
        iconAligned:Math.abs(icon.top+icon.height/2-send.top-send.height/2)<1,
        labelVisible:label.width>0&&label.height>0};
    }""")
    assert geometry["rolesHeight"] == geometry["sendHeight"] == geometry["modelHeight"] == 32, geometry
    assert geometry["aligned"] and geometry["centered"] and geometry["iconAligned"] and geometry["labelVisible"], geometry
    assert geometry["iconWidth"] == geometry["iconHeight"] == 16, geometry
    # More actions remains discoverable without opening an outer disclosure.
    expect(sidebar.get_by_role("heading", name="More actions", exact=True)).to_be_visible()
    search = sidebar.get_by_role("searchbox", name="Filter workspace tools")
    expect(search).to_be_visible()
    groups = sidebar.locator('#advanced-tools .tools details')
    expect(groups).to_have_count(5)
    # Preserve an explicitly opened group across search, not merely the defaults.
    groups.first.locator("summary").focus()
    groups.first.locator("summary").press("Enter")
    expect(groups.first).to_have_attribute("open", "")
    before = groups.evaluate_all("(items) => items.map(item => item.open)")
    assert before == [True, False, False, False, False], before
    search.focus()
    expect(search).to_be_focused()
    search.fill('execution')
    expect(sidebar.locator('.tools button[data-action="executions"]')).to_be_visible()
    expect(sidebar.locator('.tools button[data-action="adopt"]')).not_to_be_visible()
    search.fill('not-a-real-tool')
    expect(sidebar.locator('#no-tools')).to_be_visible()
    expect(sidebar.locator('#advanced-tools .tools details:visible')).to_have_count(0)
    expect(search).to_be_visible()
    expect(search).to_be_focused()
    search.fill('')
    expect(sidebar.locator('#no-tools')).not_to_be_visible()
    expect(sidebar.locator('#advanced-tools .tools details:visible')).to_have_count(5)
    assert groups.evaluate_all("(items) => items.map(item => item.open)") == before
    groups.first.locator("summary").press("Enter")
    expect(sidebar.locator('.tools button[data-action="adopt"]')).not_to_be_visible()
    expect(search).to_be_visible()
    if os.environ.get("A8N_CANVAS_EVIDENCE"):
        directory = Path(os.environ["A8N_CANVAS_EVIDENCE"])
        directory.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=directory / "onboarding.png")
    starter.click()
    expect(sidebar.locator("#workflow")).to_have_text("workflow.json", timeout=30000)
    expect(sidebar.locator("#result")).to_contain_text("Starter workflow ready")
    expect(starter).not_to_be_visible()
    assert json.loads((workspace / "workflow.json").read_text()) == json.loads(EXAMPLE.read_text())
    # Fresh installation: create → Run → Run workflow, before any model or setup wizard.
    sidebar.locator('button[data-action="run"]').click()
    first_run = webview(page, "#nodes")
    expect(first_run.locator("#execution-panel")).to_be_visible()
    expect(first_run.locator("#exec-mode")).to_have_value("local")
    assert json.loads(first_run.locator("#exec-input").input_value()) == {"amount":1500}
    expect(first_run.locator("#raw-input")).not_to_have_attribute("open", "")
    expect(first_run.locator('[data-sample-key="amount"]')).to_have_value("1500")
    first_run.locator('[data-sample-key="amount"]').fill("1000")
    first_run.locator("#exec-run").click()
    expect(first_run.locator("#exec-state")).to_have_text("Local run completed", timeout=30000)
    expect(first_run.locator("#result-fields")).to_contain_text("900")
    # Invalid form input cannot run stale data; switching to a valid complex
    # input restores Run and preserves the additional values for host validation.
    first_run.locator('[data-sample-key="amount"]').fill("")
    expect(first_run.locator("#exec-run")).to_be_disabled()
    expect(first_run.locator("#exec-error")).to_contain_text("finite number")
    expect(first_run.locator("#result-fields")).to_be_hidden()
    first_run.locator("#raw-input > summary").click()
    first_run.locator("#exec-input").fill("{invalid")
    expect(first_run.locator("#exec-run")).to_be_disabled()
    expect(first_run.locator("#exec-error")).to_contain_text("valid JSON object")
    first_run.locator("#exec-input").fill('{"amount":1500,"metadata":{"example":true}}')
    expect(first_run.locator("#sample-fields")).to_be_hidden()
    expect(first_run.locator("#exec-error")).to_be_hidden()
    expect(first_run.locator("#exec-run")).to_be_enabled()
    first_run.locator("#exec-run").click()
    expect(first_run.locator("#exec-state")).to_have_text("Local run completed", timeout=30000)
    assert json.loads(first_run.locator("#exec-output").text_content())["response"]["body"] == {"amount":1500,"discount":150,"total":1350}
    if os.environ.get("A8N_CANVAS_EVIDENCE"):
        page.screenshot(path=Path(os.environ["A8N_CANVAS_EVIDENCE"]) / "first-run-no-setup.png")
    page.keyboard.press("Control+w")
    sidebar = webview(page, "#prompt")
    print("Fresh starter ran locally with sample data before AI or execution setup.")
    # Browse a nested workflow through the installed sidebar, then restore the starter.
    browser_dir = workspace / "picker-proof"
    browser_dir.mkdir()
    copy = browser_dir / "copy.workflow.json"
    shutil.copyfile(workspace / "workflow.json", copy)
    expect(sidebar.get_by_role("heading", name="More actions", exact=True)).to_be_visible()
    group = sidebar.locator(".tools details").filter(has=sidebar.get_by_text("Workflow files", exact=True))
    if not group.evaluate("el => el.open"):
        group.locator(":scope > summary").click()
    select_workflow = group.locator('button[data-action="select"]')
    picker = sidebar.locator("#inline-question")
    select_workflow.click()
    expect(picker).to_be_visible()
    expect(page.locator(".quick-input-widget")).not_to_be_visible()
    picker.get_by_text("picker-proof", exact=True).click()
    picker.get_by_text("copy.workflow.json", exact=True).click()
    expect(sidebar.locator("#workflow")).to_contain_text("copy.workflow.json")
    expect(select_workflow).to_be_enabled()
    select_workflow.click()
    picker.get_by_text("Enter relative path", exact=True).click()
    field = picker.locator("#inline-value")
    field.fill("../outside.json")
    field.press("Enter")
    expect(picker).to_contain_text("parent traversal")
    picker.locator("#inline-cancel").click()
    expect(sidebar.locator("#workflow")).to_contain_text("copy.workflow.json")
    expect(select_workflow).to_be_enabled()
    select_workflow.click()
    picker.get_by_text("workflow.json", exact=True).click()
    expect(sidebar.locator("#workflow")).to_have_text("workflow.json")
    expect(select_workflow).to_be_enabled()
    assert copy.read_bytes() == (workspace / "workflow.json").read_bytes()
    shutil.rmtree(browser_dir)
    if group.evaluate("el => el.open"):
        group.locator(":scope > summary").click()
    expect(sidebar.locator("#tool-search")).to_be_visible()
    sidebar.locator("#prompt").fill("Raise the discount threshold to 1500.")
    expect(sidebar.locator("#send")).to_be_enabled()
    if os.environ.get("A8N_CANVAS_EVIDENCE"):
        directory = Path(os.environ["A8N_CANVAS_EVIDENCE"])
        directory.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=directory / "sidebar.png")
    exercise_prompt(page, sidebar, workspace)
    sidebar.locator('button[data-action="setup"]').click()
    picker = sidebar.locator("#inline-question")
    native_picker = page.locator(".quick-input-widget")
    expect(picker).to_be_visible()
    expect(native_picker).not_to_be_visible()
    expect(picker).to_contain_text("Use recommended setup")
    expect(picker).to_contain_text("TypeScript")
    picker.get_by_text("Use recommended setup", exact=True).click()
    expect(sidebar.locator("#result")).to_contain_text("Setup saved", timeout=30000)
    # Cancel an actual setup question, then complete the existing customization flow.
    sidebar.locator('button[data-action="setup"]').click()
    expect(picker).to_be_visible()
    picker.get_by_text("Customize how workflows run", exact=True).click()
    picker.get_by_text("Local native code", exact=True).click()
    expect(picker).to_contain_text("Default execution input (JSON object)")
    picker.locator("#inline-cancel").click()
    expect(picker).to_be_hidden()
    expect(sidebar.locator('button[data-action="setup"]')).to_be_enabled()
    sidebar.locator('button[data-action="setup"]').click()
    picker.get_by_text("Customize how workflows run", exact=True).click()
    picker.get_by_text("Local native code", exact=True).click()
    expect(picker).to_contain_text("Default execution input (JSON object)")
    field = picker.locator("#inline-value")
    field.fill('[]')
    field.press("Enter")
    expect(picker.locator("#inline-error")).to_contain_text("JSON object")
    expect(field).to_be_focused()
    field.fill('{"amount":1500}')
    field.press("Enter")
    picker.get_by_text("Keep current AI setup", exact=True).click()
    expect(native_picker).not_to_be_visible()
    expect(sidebar.locator("#result")).to_contain_text("Setup saved", timeout=30000)
    expect(sidebar.locator("#run-mode")).to_have_text("Local execution")
    expect(sidebar.locator("#current-workflow")).to_be_visible()
    expect(sidebar.locator("#workflow-hint")).to_contain_text("Local execution")
    sidebar.locator('button[data-action="run"]').click()
    canvas = webview(page, "#nodes")
    expect(canvas.locator("#execution-panel")).to_be_visible()
    expect(canvas.locator("#exec-mode")).to_have_value("local")
    assert json.loads(canvas.locator("#exec-input").input_value()) == {"amount":1500}
    canvas.locator("#exec-run").click()
    expect(canvas.locator("#exec-state")).to_have_text("Local run completed", timeout=30000)
    assert json.loads(canvas.locator("#exec-output").text_content())["response"]["body"]["total"] == 1350
    if os.environ.get("A8N_CANVAS_EVIDENCE"):
        page.screenshot(path=Path(os.environ["A8N_CANVAS_EVIDENCE"]) / "setup-run.png")
    canvas.locator("#execution-toggle").click()
    select = canvas.locator("#nodes")
    save = canvas.locator("#save")
    params = canvas.locator("#params")
    original = json.loads(EXAMPLE.read_text())
    start, branch, third = original["nodes"][:3]
    expect(save).to_be_enabled(timeout=30000)
    expect(canvas.locator('.canvas-heading .brand-mark')).to_be_visible()
    expect(canvas.locator('img.brand-mark')).to_have_js_property('naturalWidth',128)
    assert canvas.locator('img.brand-mark').get_attribute('src') == sidebar.locator('img.brand-mark').get_attribute('src')
    expect(canvas.locator('.node-branch')).to_have_count(1)
    expect(canvas.locator('.node-transform')).to_have_count(2)
    graph=canvas.locator('#graph')
    original_width=int(graph.get_attribute('width'))
    canvas.locator('#zoom-in').click()
    expect(canvas.locator('#zoom-level')).to_have_text('125%')
    assert abs(int(graph.get_attribute('width')) - original_width * 1.25) <= 0.5
    canvas.locator('#zoom-out').click()
    expect(canvas.locator('#zoom-level')).to_have_text('100%')
    canvas.locator('#zoom-out').click()
    expect(canvas.locator('#zoom-level')).to_have_text('75%')
    canvas.locator('#zoom-reset').click()
    expect(canvas.locator('#zoom-level')).to_have_text('100%')
    assert int(graph.get_attribute('width')) == original_width
    expect(canvas.locator('#inspector-state')).to_contain_text('Ready')
    toggle=canvas.locator('#toggle-inspector')
    toggle.click()
    expect(toggle).to_have_attribute('aria-expanded','false')
    expect(canvas.locator('#inspector')).not_to_be_visible()
    toggle.click()
    expect(toggle).to_have_attribute('aria-expanded','true')
    expect(save).to_be_enabled()
    exercise_inspector_resize(page, canvas, "standalone-inspector")
    assert select.input_value() == start['id']
    edges=canvas.locator('.edge').evaluate_all("edges => edges.map(e=>e.getAttribute('d'))")
    assert edges and all(' C ' in e and ' H ' not in e for e in edges), edges
    expect(canvas.locator('.node-glyph')).to_have_count(6)
    canvas.locator('#execution-toggle').click()
    canvas.locator('#raw-input > summary').click()
    canvas.locator('#exec-input').fill('{"amount":1500}')
    canvas.locator('#exec-run').click()
    expect(canvas.locator('#exec-state')).to_have_text('Local run completed',timeout=30000)
    report=json.loads(canvas.locator('#exec-output').text_content())
    assert report['response']['body']['total']==1350,report
    canvas.locator('#execution-toggle').click()
    expect(canvas.locator('.node-trigger .node-icon-path')).to_have_count(1)
    rect=canvas.locator('.node > rect:first-of-type').first
    expect(rect).to_have_attribute('width','176')
    expect(rect).to_have_attribute('height','64')
    expect(rect).to_have_attribute('rx','10')
    # The advanced position fields are intentionally collapsed until requested.
    expect(canvas.locator("#posX")).not_to_be_visible()
    canvas.locator("#position-details > summary").click()
    expect(canvas.locator("#posX")).to_be_visible()
    fields=canvas.locator('.field-pair').first.evaluate("""pair=>{
      const [a,b]=[...pair.querySelectorAll('input')].map(e=>e.getBoundingClientRect());
      return {sameTop:Math.abs(a.top-b.top)<1,sameWidth:Math.abs(a.width-b.width)<1,height:a.height};
    }""")
    assert fields["sameTop"] and fields["sameWidth"] and fields["height"]>=32, fields
    canvas.locator("#position-details > summary").click()
    expect(canvas.locator("#posX")).not_to_be_visible()
    # Switch twice in the same event turn, while the first host lookup is pending.
    stale_controls = select.evaluate("""(select, ids) => {
      for (const id of ids) {
        select.value = id;
        select.dispatchEvent(new Event('change'));
      }
      return ['save', 'params', 'disabled', 'posX', 'posY', 'move']
        .filter(id => !document.getElementById(id).disabled);
    }""", [branch["id"], third["id"]])
    assert not stale_controls, f"Inspector controls enabled during selection: {stale_controls}"
    expect(save).to_be_enabled()
    assert json.loads(params.input_value()) == third["parameters"]
    expect(canvas.locator('#visual-parameters')).to_be_visible()
    expect(canvas.locator('#advanced-parameters > summary')).to_be_visible()
    assert not params.is_visible()
    canvas.locator('#advanced-parameters > summary').click()
    assert canvas.locator('#params-highlight .json-key').count() > 0
    params.fill(json.dumps(third['parameters']))
    canvas.locator('#format-json').click()
    assert '\n' in params.input_value()
    select.select_option(start["id"])
    expect(save).to_be_enabled()
    file = workspace / "workflow.json"
    unchanged = file.read_bytes()
    params.fill("{invalid")
    save.click()
    expect(canvas.locator("#status")).to_contain_text("valid JSON")
    expect(params).to_have_value("{invalid")
    assert file.read_bytes() == unchanged
    params.fill("[]")
    save.click()
    expect(canvas.locator("#status")).to_contain_text("E2810")
    expect(save).to_be_enabled()
    expect(params).to_have_value("[]")
    assert file.read_bytes() == unchanged
    external = json.loads(unchanged)
    external["name"] += " (external edit)"
    file.write_text(json.dumps(external))
    external_bytes = file.read_bytes()
    params.fill(json.dumps(start["parameters"]))
    save.click()
    expect(canvas.locator("#status")).to_contain_text("E2811")
    expect(save).to_be_disabled()
    expect(params).to_be_disabled()
    expect(canvas.locator('#inspector-state')).to_have_text('Refresh required')
    assert file.read_bytes() == external_bytes
    canvas.locator("#refresh").click()
    expect(canvas.locator("#title")).to_have_text(external["name"])
    expect(save).to_be_enabled()
    file.write_bytes(unchanged)
    canvas.locator("#refresh").click()
    expect(canvas.locator("#title")).to_have_text(original["name"])
    expect(save).to_be_enabled()
    updated = {**start["parameters"], "path": "edited-from-canvas"}
    params.fill(json.dumps(updated))
    canvas.locator("#disabled").check()
    save.click()
    expect(save).to_be_enabled()
    file = workspace / "workflow.json"
    stored = json.loads(file.read_text())["nodes"][0]
    assert stored["parameters"] == updated and stored["disabled"]
    # Wire edits use actual node ports, not numeric inspector controls.
    assert canvas.locator('#target, #output, #input, #connect, #disconnect').count() == 0
    output = canvas.locator('.port-hit[data-direction="output"][data-node="'+start["id"]+'"][data-index="0"]')
    target = canvas.locator('.port-hit[data-direction="input"][data-node="'+branch["id"]+'"][data-index="0"]')
    expect(canvas.locator('.port-hit[data-node="'+branch["id"]+'"][data-direction="output"]')).to_have_count(2)
    before_cancel = file.read_bytes()
    output.click()
    expect(canvas.locator('#wire-hint')).to_contain_text('destination input')
    target.scroll_into_view_if_needed()
    destination_box = target.bounding_box()
    page.mouse.move(destination_box['x'] + destination_box['width']/2, destination_box['y'] + destination_box['height']/2)
    expect(canvas.locator('.wire-preview')).to_have_attribute('d', re.compile(r'^M .* C '))
    if os.environ.get("A8N_CANVAS_EVIDENCE"):
        page.screenshot(path=Path(os.environ["A8N_CANVAS_EVIDENCE"]) / "wire-preview.png")
    page.keyboard.press('Escape')
    expect(canvas.locator('#wire-cancel')).to_be_hidden()
    assert file.read_bytes() == before_cancel, "Cancelling a wire must not edit the workflow"
    output.click()
    expect(canvas.locator('#wire-hint')).to_contain_text('destination input')
    canvas.locator('#wire-cancel').click()
    expect(canvas.locator('#wire-cancel')).to_be_hidden()
    wire = canvas.locator('.edge-hit[data-source="'+start["id"]+'"][data-target="'+branch["id"]+'"]')
    wire.focus()
    page.keyboard.press('Enter')
    canvas.locator('#wire-remove').click()
    expect(save).to_be_enabled()
    connections = json.loads(file.read_text())["connections"]
    assert not connections.get(start["name"], {}).get("main", [[]])[0]
    # Reverse-order selection works as well.
    target.click()
    expect(canvas.locator('#wire-hint')).to_contain_text('source output')
    output.click()
    expect(save).to_be_enabled()
    assert json.loads(file.read_text())["connections"][start["name"]] == original["connections"][start["name"]]
    # A branch output is not just a generic port: remove and restore the False
    # branch without touching the True branch or changing the stored indices.
    false_target = next(n for n in original["nodes"] if n["name"] == original["connections"][branch["name"]]["main"][1][0]["node"])
    false_wire = canvas.locator('.edge-hit[data-source="'+branch["id"]+'"][data-output="1"]')
    false_wire.focus()
    page.keyboard.press('Enter')
    expect(canvas.locator('#wire-remove')).to_be_visible()
    page.keyboard.press('Delete')
    expect(save).to_be_enabled()
    split = json.loads(file.read_text())["connections"][branch["name"]]["main"]
    assert split[0] == original["connections"][branch["name"]]["main"][0] and (len(split) == 1 or not split[1])
    false_out = canvas.locator('.port-hit[data-node="'+branch["id"]+'"][data-direction="output"][data-index="1"]')
    false_in = canvas.locator('.port-hit[data-node="'+false_target["id"]+'"][data-direction="input"][data-index="0"]')
    false_out.click()
    false_in.click()
    expect(save).to_be_enabled()
    assert json.loads(file.read_text())["connections"][branch["name"]] == original["connections"][branch["name"]]
    # Existing connection cannot be duplicated by clicking the same pair again.
    unchanged_wires = file.read_bytes()
    false_out.click()
    false_in.click()
    expect(canvas.locator('#status')).to_contain_text('unconnected compatible port')
    page.keyboard.press('Escape')
    assert file.read_bytes() == unchanged_wires

    shape = canvas.get_by_role("button", name=start["name"], exact=True)
    shape.scroll_into_view_if_needed()
    box = shape.bounding_box()
    x, y = box["x"] + 18, box["y"] + 20
    page.mouse.move(x, y)
    before_edges=canvas.locator('.edge').evaluate_all("edges=>edges.map(e=>e.getAttribute('d'))")
    page.mouse.down()
    page.mouse.move(x + 32, y + 16, steps=4)
    during_edges=canvas.locator('.edge').evaluate_all("edges=>edges.map(e=>e.getAttribute('d'))")
    assert during_edges != before_edges, 'Edges must follow the dragged node before release'
    page.mouse.up()
    expect(shape).to_have_attribute("transform", "translate(32,16)")
    expect(save).to_be_enabled()
    assert json.loads(file.read_text())["nodes"][0]["position"] == [32, 16]
    canvas.locator("#undo").click()
    expect(shape).to_have_attribute("transform", "translate(0,0)")
    expect(canvas.locator("#undo")).to_be_disabled()
    assert json.loads(file.read_text())["nodes"][0]["position"] == original["nodes"][0]["position"]
    # Undo updates the graph before the asynchronous inspector lookup completes.
    # Wait for the authoritative node response before editing either coordinate.
    expect(canvas.locator("#position-details > summary")).to_be_visible()
    expect(canvas.locator("#posX")).not_to_be_visible()
    canvas.locator("#position-details > summary").click()
    pos_x = canvas.locator("#posX")
    pos_y = canvas.locator("#posY")
    move = canvas.locator("#move")
    expect(pos_x).to_be_enabled()
    expect(pos_y).to_be_enabled()
    expect(move).to_be_enabled()
    expect(pos_x).to_have_value(str(original["nodes"][0]["position"][0]))
    expect(pos_y).to_have_value(str(original["nodes"][0]["position"][1]))
    pos_x.fill("18")
    pos_y.fill("-9")
    expect(pos_x).to_have_value("18")
    expect(pos_y).to_have_value("-9")
    move.focus()
    page.keyboard.press("Enter")
    expect(shape).to_have_attribute("transform", "translate(18,-9)")
    assert json.loads(file.read_text())["nodes"][0]["position"] == [18, -9]
    expect(pos_x).to_be_enabled()
    expect(pos_x).to_have_value("18")
    expect(pos_y).to_have_value("-9")
    backups = list((workspace / ".a8n/backups").glob("*.pre-editor.workflow.json"))
    assert any(json.loads(p.read_text()) == original for p in backups)


    # Restore the trigger and edit the business rule through the installed canvas.
    select.select_option(start["id"])
    expect(save).to_be_enabled()
    canvas.locator("#disabled").uncheck()
    save.click()
    expect(save).to_be_enabled()
    select.select_option(branch["id"])
    expect(save).to_be_enabled()
    rule = json.loads(params.input_value())
    condition = rule["conditions"]["conditions"][0]
    assert condition["rightValue"] == 1000
    # Exercise the actual installed visual string comparator selector without
    # persisting a temporary change to the numeric workflow's contract.
    original_rule = json.dumps(rule, indent=2)
    condition["operator"]["type"] = "string"
    condition["operator"]["operation"] = "equals"
    condition["rightValue"] = "sample"
    params.fill(json.dumps(rule, indent=2))
    comparison = canvas.locator('[data-parameter="conditions.conditions.0.operator.operation"]')
    expect(comparison).to_be_enabled()
    assert set(comparison.locator("option").evaluate_all("options => options.map(o => o.value)")) == {
        "equals", "notEquals", "contains", "notContains", "startsWith", "endsWith"
    }
    for operation in ("contains", "notContains", "startsWith", "endsWith"):
        comparison.select_option(operation)
        assert json.loads(params.input_value())["conditions"]["conditions"][0]["operator"]["operation"] == operation
    params.fill(original_rule)
    # Preview is local, hypothetical and compiler-validated; it must not apply
    # edits or turn a sample into an asserted intermediate execution trace.
    before_preview = file.read_bytes()
    left = canvas.locator('[data-parameter="conditions.conditions.0.leftValue"]')
    left_mode = canvas.get_by_label("Left operand mode", exact=True)
    expect(left_mode).to_have_value("expression")
    picker = canvas.get_by_label("Left operand sample field", exact=True)
    picker.select_option("$json.body.amount")
    expect(left).to_have_value("$json.body.amount")
    preview_button = canvas.get_by_role("button", name="Preview left operand expression", exact=True)
    preview_button.click()
    expect(canvas.locator("#visual-parameters")).to_contain_text("Sample result: 1500", timeout=30000)
    left.fill("$json.body.amount / 0")
    preview_button.click()
    expect(canvas.locator("#visual-parameters")).to_contain_text("Preview unavailable", timeout=30000)
    assert file.read_bytes() == before_preview
    left_mode.select_option("fixed")
    expect(left).to_have_value("0")
    left_mode.select_option("expression")
    expect(left).to_have_value("0")
    params.fill(original_rule)
    # Edit the real numeric rule using the visual operand control, not raw JSON.
    operand = canvas.locator('[data-parameter="conditions.conditions.0.rightValue"]')
    expect(operand).to_be_enabled()
    operand.fill("1500")
    operand.press("Tab")
    assert json.loads(params.input_value())["conditions"]["conditions"][0]["rightValue"] == 1500
    save.click()
    expect(save).to_be_enabled()
    expect(canvas.locator("#build")).to_be_enabled()
    evidence = os.environ.get("A8N_CANVAS_EVIDENCE")
    if evidence:
        directory = Path(evidence)
        directory.mkdir(parents=True, exist_ok=True)
        canvas.locator("#fit").click()
        expect(canvas.locator("#fit")).to_have_attribute("aria-pressed", "true")
        page.screenshot(path=directory / "canvas.png")
    manifest = workspace / "generated/manifest.json"
    before = manifest.read_bytes() if manifest.exists() else None
    expect(canvas.locator("#build")).to_be_visible()
    expect(canvas.locator("#compareEdit")).to_be_visible()
    expect(canvas.locator("#open")).to_be_visible()
    canvas.locator("#build").click()
    # The earlier prompt requested React/JavaScript despite saved TS defaults.
    expect(canvas.locator("#status")).to_contain_text("Code generated:", timeout=30000)
    expect(canvas.locator("#build")).to_be_enabled()
    expect(page.locator(".tab.active").filter(has_text=re.compile(r"(?<![\w.])integration\.mjs\b"))).to_be_visible(timeout=20000)

    # Run the exact module produced by the button, in the temporary project.
    generated = workspace / "generated/workflow.mjs"
    deadline = time.monotonic() + 20
    while True:
        current = manifest.read_bytes() if manifest.exists() else None
        if current is not None and current != before and generated.exists():
            if json.loads(current)["artifacts"]["workflow.mjs"] == hashlib.sha256(generated.read_bytes()).hexdigest():
                break
        assert time.monotonic() < deadline, "Build did not write a manifest matching generated/workflow.mjs"
        time.sleep(0.1)
    assert json.loads(manifest.read_text())["framework"] == "react"
    assert "useCallback" in (workspace / "generated/integration.mjs").read_text()
    runner = """import { runWorkflow } from './generated/workflow.mjs';
console.log(JSON.stringify([1200, 1500].map(amount => runWorkflow({body: {amount}}))));"""
    output = subprocess.check_output(["node", "--input-type=module", "-e", runner],
                                     cwd=workspace, text=True)
    observed = json.loads(output)
    expected = [
        {"status": 200, "body": {"amount": 1200, "discount": 0, "total": 1200}},
        {"status": 200, "body": {"amount": 1500, "discount": 150, "total": 1350}},
    ]
    assert observed == expected, observed
    if evidence:
        report = {"originalThreshold": 1000, "editedThreshold": 1500,
                  "inputs": [1200, 1500], "expected": expected, "observed": observed,
                  "moduleSHA256": hashlib.sha256(generated.read_bytes()).hexdigest()}
        (directory / "canvas-results.json").write_text(json.dumps(report, indent=2) + "\n")
        shutil.copy(generated, directory / generated.name)
        shutil.copy(file, directory / "edited-workflow.json")
    print("The canvas-compiled module returned totals 1200 and 1350 for inputs 1200 and 1500.")
    # A real modified generated artifact must trigger inline recovery, never overwrite.
    original_generated = generated.read_bytes()
    modified = original_generated + b"\n// user-owned modification\n"
    generated.write_bytes(modified)
    old_manifest = manifest.read_bytes()
    before_dirs = set(workspace.glob("generated-a8n-*"))
    sidebar = webview(page, "#prompt")
    sidebar.locator('button[data-action="canvas"]').click()
    canvas = webview(page, "#build", title=json.loads(file.read_text())["name"])
    expect(canvas.locator("#build")).to_be_enabled()
    canvas.locator("#build").click()
    question = canvas.locator("#canvas-question")
    try:
        expect(question).to_be_visible(timeout=30000)
    except AssertionError as failure:
        raise AssertionError("Build recovery did not open; canvas status: " + canvas.locator("#status").text_content()) from failure
    expect(question).to_contain_text("Existing files will be kept")
    expect(page.locator(".notifications-toasts").get_by_text("Generate in new folder")).to_have_count(0)
    expect(page.locator(".monaco-dialog-box:visible")).to_have_count(0)
    expect(question.locator("#canvas-question-title")).to_be_focused()
    question.locator("#canvas-question-title").press("Escape")
    expect(canvas.locator("#status")).to_contain_text("Code generation cancelled")
    expect(canvas.locator("#build")).to_be_enabled()
    expect(canvas.locator("#build")).to_be_focused()
    assert generated.read_bytes() == modified and manifest.read_bytes() == old_manifest
    assert set(workspace.glob("generated-a8n-*")) == before_dirs
    canvas.locator("#build").click()
    expect(question).to_be_visible(timeout=30000)
    question.get_by_role("button",name="Generate in new folder").click()
    deadline = time.monotonic() + 30
    while True:
        new_dirs = set(workspace.glob("generated-a8n-*")) - before_dirs
        if len(new_dirs) == 1:
            recovered = next(iter(new_dirs))
            if (recovered / "manifest.json").exists():
                break
        assert time.monotonic() < deadline, "Approved recovery did not produce a new build"
        time.sleep(0.1)
    assert generated.read_bytes() == modified and manifest.read_bytes() == old_manifest
    recovered_runner = runner.replace("./generated/", "./" + recovered.name + "/")
    assert json.loads(subprocess.check_output(["node","--input-type=module","-e",recovered_runner],cwd=workspace,text=True)) == expected
    generated.write_bytes(original_generated)
    print("Installed VSIX: build conflict, inline cancellation and safe new-folder retry verified.")


def exercise_native_graph(page, workspace):
    # Run after the n8n canvas assertions: adding NestJS must not alter their target selection.
    shutil.copytree(ROOT / "fixtures/native-nest", workspace, dirs_exist_ok=True)
    config = workspace / "tsconfig.json"
    tsconfig = json.loads(config.read_text())
    tsconfig["exclude"] = ["src/orders.store.ts"]
    config.write_text(json.dumps(tsconfig))
    module = workspace / "src/orders/orders.module.ts"
    workflow = workspace / "src/orders/order.workflow.a8n.ts"
    spec = workspace / "src/orders/order.workflow.a8n.spec.ts"
    original = module.read_bytes()
    plan = {
        "version": 2, "target": "nestjs-provider", "name": "OrderWorkflow",
        "file": "src/orders/order.workflow.ts",
        "input": {"file": "src/orders/dto/create-order.dto.ts", "symbol": "CreateOrderDto"},
        "output": {"file": "src/orders/order.entity.ts", "symbol": "Order"},
        "services": [
            {"name": "orders", "file": "src/orders/orders.service.ts", "symbol": "OrdersService"},
            {"name": "payments", "file": "src/payments/payments.service.ts", "symbol": "PaymentsService"},
        ],
        "steps": [
            {"id": "validated", "service": "orders", "method": "validate", "args": [{"ref": "input", "path": []}]},
            {"id": "priced", "service": "orders", "method": "applyDiscount", "args": [{"ref": "validated", "path": []}, {"ref": "input", "path": ["couponCode"]}]},
            {"id": "payment", "service": "payments", "method": "charge", "args": [{"ref": "priced", "path": ["total"]}, {"ref": "input", "path": ["currency"]}, {"ref": "input", "path": ["customerId"]}]},
            {"id": "completed", "service": "orders", "method": "complete", "args": [{"ref": "priced", "path": []}, {"ref": "payment", "path": []}]},
        ],
        "returns": {"ref": "completed", "path": []},
        "module": {"file": "src/orders/orders.module.ts", "symbol": "OrdersModule"},
    }
    requests = []
    class Model(BaseHTTPRequestHandler):
        def do_POST(self):
            requests.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
            result = json.dumps({"choices": [{"message": {"content": json.dumps(plan)}}]}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(result)))
            self.end_headers()
            self.wfile.write(result)
        def log_message(self, *_):
            pass
    server = ThreadingHTTPServer(("127.0.0.1", 11434), Model)
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        sidebar = webview(page, "#prompt")
        sidebar.locator("#prompt").fill("Create an order workflow using OrdersService and PaymentsService")
        sidebar.locator("#roles").select_option("integrate")
        sidebar.locator("#send").click()
        expect(sidebar.locator("#integration-verification")).to_have_text("Typecheck passed", timeout=60000)
        expect(sidebar.locator("#integration-files li")).to_have_count(3)
        expect(sidebar.locator("#integration-graph")).to_be_enabled()
        sidebar.locator("#integration-graph").click()
        canvas = webview(page, "#native-graph")
        expect(canvas.locator("#title")).to_have_text("OrderWorkflow")
        expect(canvas.locator(".node")).to_have_count(6)
        canvas.locator("#nodes").select_option("priced")
        exercise_inspector_resize(page, canvas, "native-inspector")
        method = canvas.get_by_label("Method", exact=True)
        method.fill("nonexistentMethod")
        method.press("Tab")
        canvas.locator("#validate").click()
        expect(canvas.locator("#status")).to_contain_text("UNKNOWN_METHOD", timeout=60000)
        assert module.read_bytes() == original and not workflow.exists() and not spec.exists()
        method.fill("applyDiscount")
        method.press("Tab")
        arg = canvas.get_by_label("arg:1", exact=True)
        arg.fill('{"literal":"SPRING"}')
        arg.press("Tab")
        canvas.locator("#validate").click()
        expect(canvas.locator("#status")).to_contain_text("Verified.", timeout=60000)
        assert module.read_bytes() == original and not workflow.exists() and not spec.exists()
        assert len(requests) == 1, "Graph validation must not contact the model"
        evidence = os.environ.get("A8N_CANVAS_EVIDENCE")
        if evidence:
            page.screenshot(path=Path(evidence) / "native-graph.png")
        sidebar = webview(page, "#prompt")
        expect(sidebar.locator("#integration-apply")).to_be_enabled()
        sidebar.locator("#integration-apply").click()
        expect(sidebar.locator("#result")).to_contain_text("Integration applied: 3 reviewed files", timeout=60000)
        assert "SPRING" in workflow.read_text() and spec.exists()
        assert module.read_bytes() != original
        expect(sidebar.locator("#integration-rollback")).to_be_enabled()
        sidebar.locator("#integration-rollback").click()
        expect(sidebar.locator("#result")).to_contain_text("Integration rolled back", timeout=60000)
        assert module.read_bytes() == original and not workflow.exists() and not spec.exists()
        assert len(requests) == 1
        print("Installed VSIX: native graph rejection, edit, multi-file apply and byte-exact rollback passed.")
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


def exercise_inline_credentials(page, workspace):
    """Installed host: n8n rejected key, successful connection and saved-key reuse."""
    sidebar = webview(page, "#prompt")
    expect(sidebar.get_by_role("heading", name="More actions", exact=True)).to_be_visible()
    sidebar.locator("#tool-search").fill("")
    group = sidebar.locator(".tools details").filter(has=sidebar.get_by_text("n8n sandbox", exact=True))
    if not group.evaluate("el => el.open"):
        group.locator(":scope > summary").click()
    connect = group.locator('button[data-action="configure"]')
    picker = sidebar.locator("#inline-question")
    native_picker = page.locator(".quick-input-widget")
    requests = []
    test_key = "a8n-disposable-smoke-key"
    remote = {**json.loads(EXAMPLE.read_text()), "id": "smoke-remote", "name": "Smoke remote", "active": False}
    offer_workflow = Event()
    stopped = Event()
    posts = []
    class Sandbox(BaseHTTPRequestHandler):
        def send_json(self, value):
            payload = json.dumps(value).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        def do_GET(self):
            key = self.headers.get("X-N8N-API-KEY")
            requests.append((self.path, key == test_key))
            if key != test_key:
                self.send_response(401)
                self.end_headers()
                return
            run = {"id": "smoke-run", "workflowId": remote["id"], "status": "canceled" if stopped.is_set() else "waiting"}
            if self.path == "/api/v1/workflows?limit=50":
                self.send_json({"data": [remote] if offer_workflow.is_set() else [], "nextCursor": None})
            elif self.path == "/api/v1/workflows/smoke-remote":
                self.send_json(remote)
            elif self.path.startswith("/api/v1/executions?"):
                self.send_json({"data": [run], "nextCursor": None})
            elif self.path == "/api/v1/executions/smoke-run?includeData=false":
                self.send_json(run)
            else:
                self.send_response(404)
                self.end_headers()
        def do_POST(self):
            posts.append((self.path, self.headers.get("X-N8N-API-KEY") == test_key))
            if posts[-1] == ("/api/v1/executions/smoke-run/stop", True):
                stopped.set()
                self.send_json({"id": "smoke-run"})
            else:
                self.send_response(400)
                self.end_headers()
        def log_message(self, *_):
            pass
    server = ThreadingHTTPServer(("127.0.0.1", 0), Sandbox)
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        url = f"http://127.0.0.1:{server.server_port}"
        def enter_key(key):
            connect.click()
            expect(picker).to_be_visible()
            expect(native_picker).not_to_be_visible()
            expect(picker).to_contain_text("n8n instance base URL")
            field = picker.locator("#inline-value")
            field.fill("http://example.invalid")
            field.press("Enter")
            expect(picker.locator("#inline-error")).to_contain_text("Use HTTPS or local HTTP")
            field.fill(url)
            field.press("Enter")
            expect(picker).to_contain_text("n8n API key")
            expect(field).to_have_attribute("type", "password")
            expect(field).to_have_value("")
            field.fill(key)
            field.press("Enter")
            expect(picker).to_be_hidden()
            expect(field).to_have_value("")
        enter_key("incorrect-smoke-key")
        expect(sidebar.locator("#error")).to_contain_text("n8n API key", timeout=30000)
        expect(sidebar.locator("#n8n-status")).to_have_text("Connection failed")
        enter_key(test_key)
        expect(sidebar.locator("#n8n-status")).to_have_text("Connected", timeout=30000)
        expect(sidebar.locator("#result")).to_contain_text("0 accessible workflows")
        assert requests == [("/api/v1/workflows?limit=50", False), ("/api/v1/workflows?limit=50", True)]
        group.locator('button[data-action="testN8n"]').click()
        expect(sidebar.locator("#result")).to_contain_text("n8n connection verified", timeout=30000)
        assert requests[-1] == ("/api/v1/workflows?limit=50", True) and len(requests) == 3
        assert test_key not in sidebar.locator("body").inner_text()
        expect(native_picker).not_to_be_visible()
        print("Installed VSIX: inline n8n setup, invalid URL/key rejection, saved-key reuse and masked input verified.")
        # Adopt through the installed host, not a fabricated sync-state file.
        offer_workflow.set()
        files = sidebar.locator(".tools details").filter(has=sidebar.get_by_text("Workflow files", exact=True))
        if not files.evaluate("el => el.open"):
            files.locator(":scope > summary").click()
        files.locator('button[data-action="adopt"]').click()
        picker.get_by_role("button", name=re.compile("Smoke remote")).click()
        picker.locator("#inline-value").fill("remote-smoke.workflow.json")
        picker.locator("#inline-value").press("Enter")
        expect(sidebar.locator("#workflow")).to_have_text("remote-smoke.workflow.json", timeout=30000)
        adopted = workspace / "remote-smoke.workflow.json"
        original = adopted.read_bytes()
        assert not posts, "Adoption must be remote read-only"
        # Restore the workbench foreground after the independent browser proof.
        # Keep real locator clicks and the existing narrow viewport intact.
        page.bring_to_front()
        editor_groups = page.locator(".editor-group-container")
        before_groups = editor_groups.count()
        assert before_groups >= 1
        sidebar.locator('button[data-action="run"]').click()
        canvas = webview(page, "#build", title="Smoke remote")
        assert editor_groups.count() <= max(2, before_groups), "Run must reuse an existing editor group"
        expect(canvas.locator("#title")).to_have_text("Smoke remote")
        canvas.locator("#exec-mode").select_option("remote")
        expect(canvas.locator('#exec-select option[value="smoke-run"]')).to_have_count(1, timeout=30000)
        canvas.locator("#exec-select").select_option("smoke-run")
        stop = canvas.locator("#exec-stop")
        expect(canvas.locator("#exec-select")).to_have_value("smoke-run")
        expect(stop).to_be_visible()
        expect(stop).to_be_enabled()
        try:
            stop.scroll_into_view_if_needed()
            stop.click()
        except Error:
            # Report only geometry and state; do not dump credentials or page text.
            try:
                print("Remote stop actionability:", stop.evaluate("""el => ({
                    disabled: el.disabled, hidden: el.hidden,
                    rect: el.getBoundingClientRect().toJSON(),
                    viewport: {width: innerWidth, height: innerHeight},
                    visibility: document.visibilityState,
                    focused: document.hasFocus(),
                    panelHidden: document.getElementById("execution-panel").hidden,
                    remoteHidden: document.getElementById("remote-controls").hidden
                })"""))
            except Error as diagnostic_error:
                print("Remote stop diagnostics unavailable:", type(diagnostic_error).__name__)
            raise
        question = canvas.locator("#canvas-question")
        expect(question).to_be_visible()
        expect(question).to_contain_text("Completed side effects are not undone")
        expect(question).to_contain_text("smoke-run")
        expect(native_picker).not_to_be_visible()
        expect(page.locator(".notifications-toasts").get_by_text("Stop execution")).to_have_count(0)
        expect(page.locator(".monaco-dialog-box:visible")).to_have_count(0)
        expect(canvas.locator("#exec-mode")).to_be_disabled()
        expect(canvas.locator("#exec-select")).to_be_disabled()
        expect(canvas.locator("#build")).to_be_disabled()
        question.locator("#canvas-question-cancel").click()
        expect(canvas.locator("#exec-state")).to_have_text("Stop not requested")
        expect(stop).to_be_enabled()
        expect(stop).to_be_focused()
        expect(canvas.locator("#exec-mode")).to_be_enabled()
        expect(canvas.locator("#exec-select")).to_be_enabled()
        assert not posts and adopted.read_bytes() == original
        stop.click()
        expect(question).to_be_visible()
        question.get_by_role("button", name="Stop execution").click()
        expect(canvas.locator("#exec-state")).to_contain_text("Stop requested; refresh to confirm", timeout=30000)
        assert posts == [("/api/v1/executions/smoke-run/stop", True)]
        assert adopted.read_bytes() == original
        print("Installed VSIX: remote stop cancel and explicit approval, one authenticated request, unchanged local draft.")
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


def main():
    binary = os.environ["VSCODE_BINARY"]
    archive = os.environ.get("VSCODE_VSIX")
    if not archive:
        subprocess.run(["node", "scripts/stage-extension.mjs"], cwd=ROOT, check=True)
    with tempfile.TemporaryDirectory() as directory, sync_playwright() as playwright:
        temp = Path(directory)
        workspace = temp / "workspace"
        workspace.mkdir()
        subprocess.run(['git','init','-q',str(workspace)],check=True)
        (workspace / 'src').mkdir()
        (workspace / 'src/input.ts').write_text('export interface SendInput { phoneNumber: string; text: string; }\nexport interface SendResult { id: string; }')
        (workspace / 'src/whatsapp.service.ts').write_text('export class WhatsAppService { async sendMessage(phoneNumber:string,text:string):Promise<{id:string}>{return {id:phoneNumber+text};} }')
        (workspace / 'src/orders.store.ts').write_text('import { defineStore } from "pinia"; export const useOrders = defineStore("orders", { actions: { completeOrder() {} } });')
        (workspace / 'tsconfig.json').write_text(json.dumps({'compilerOptions':{'strict':True,'target':'ES2022','module':'NodeNext','moduleResolution':'NodeNext'},'include':['src/**/*.ts'],'exclude':['src/orders.store.ts']}))
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        endpoint = f"http://127.0.0.1:{port}"
        # Exercise a normal workbench, not a VS Code extension-test session.
        # The latter can cancel its unresolved runner and close the CDP target
        # while the independent Playwright proof is still active.
        settings = temp / "profile" / "User" / "settings.json"
        settings.parent.mkdir(parents=True)
        settings.write_text(json.dumps({
            "update.mode": "none",
            "extensions.autoUpdate": False,
            "extensions.autoCheckUpdates": False,
            "workbench.startupEditor": "none",
            "security.workspace.trust.enabled": False,
        }))
        extension_path = ROOT / "dist/vscode"
        if archive:
            cli = Path(binary).parent / "bin/code"
            subprocess.run([cli, "--user-data-dir", temp / "profile", "--extensions-dir", temp / "extensions",
                            "--install-extension", Path(archive).resolve()], check=True)
            manifest = json.loads((ROOT / "extensions/vscode/package.json").read_text())
            extension_path = temp / "extensions" / f"{manifest['publisher']}.{manifest['name']}-{manifest['version']}"
            assert (extension_path / "engine/bin/a8nexus.mjs").is_file()
        args = [binary, "--disable-gpu", "--disable-workspace-trust", "--skip-welcome",
                "--skip-release-notes", "--password-store=basic", f"--remote-debugging-port={port}",
                f"--user-data-dir={temp / 'profile'}", f"--extensions-dir={temp / 'extensions'}",
                str(workspace)]
        if not archive:
            args.insert(-1, f"--extensionDevelopmentPath={extension_path}")
        if os.environ.get("VSCODE_NO_SANDBOX") == "1":
            args.insert(1, "--no-sandbox")
        with subprocess.Popen(args) as host:
            try:
                for _ in range(150):
                    try:
                        with urlopen(endpoint + "/json/list", timeout=1) as response:
                            if json.load(response):
                                break
                    except OSError:
                        if host.poll() is not None:
                            raise RuntimeError("VS Code exited before startup")
                    time.sleep(0.2)
                browser = playwright.chromium.connect_over_cdp(endpoint)
                page = browser.contexts[0].pages[0]
                expect(page.locator(".monaco-workbench")).to_be_visible(timeout=30000)
                # Activate the real installed extension through its contributed
                # Activity Bar item, just as a user would. No test-host lifetime
                # or command executed by an artificial extension runner.
                activity = page.locator('.activitybar .action-label[aria-label^="A8N"]')
                expect(activity).to_be_visible(timeout=30000)
                activity.click()
                webview(page, "#prompt")
                exercise(page, workspace)
                exercise_native_graph(page, workspace)
                if os.environ.get("A8N_FRONTEND_BROWSER_E2E") == "1":
                    frontend = import_module("frontend-browser-proof")
                    frontend.exercise_frontends(page, workspace, playwright, webview, extension_path / 'engine')
                exercise_inline_credentials(page, workspace)
                print("Canvas selection, parameters, disable, connections, drag, undo and backup passed.")
            except BaseException:
                evidence = os.environ.get("A8N_CANVAS_EVIDENCE")
                if evidence and 'page' in locals():
                    Path(evidence).mkdir(parents=True, exist_ok=True)
                    try:
                        page.screenshot(path=Path(evidence) / "vscode-failure.png")
                    except Error:
                        pass
                raise
            finally:
                host.terminate()
                try:
                    host.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    host.kill()


if __name__ == "__main__":
    main()
