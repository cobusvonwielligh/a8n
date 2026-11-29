"""Actual browser proof for integrations applied through the installed VSIX.

Model responses are deterministic fixtures. React, Vue, Svelte, Vite and
Chromium are real runtimes. No external service or hosted model is contacted.
"""
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import time
from urllib.request import urlopen
from playwright.sync_api import expect

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / "fixtures/frontend-browser"
TARGETS = [
    ("React", "react", "react-hook", "useCheckout", "hooks"),
    ("Vue", "vue", "vue-composable", "useCheckout", "composables"),
    ("Svelte", "svelte", "svelte-controller", "createCheckout", "controllers"),
]
PACKAGES = {
    "react": "19.0.0", "react-dom": "19.0.0", "@types/react": "19.0.12",
    "vue": "3.5.13", "svelte": "5.20.0", "vite": "6.2.0",
}


def plan(target, name, directory):
    return {
        "version": 2, "target": target, "name": name,
        "file": "src/client/" + directory + "/checkout.ts",
        "input": {"file": "src/client/api.ts", "symbol": "CheckoutInput"},
        "output": {"file": "src/client/api.ts", "symbol": "Receipt"},
        "services": [{"name": "checkout", "file": "src/client/api.ts", "symbol": "CheckoutApi"}],
        "steps": [
            {"id": "total", "service": "checkout", "method": "quote", "args": [{"ref": "input", "path": ["amount"]}]},
            {"id": "receipt", "service": "checkout", "method": "submit", "args": [{"ref": "input", "path": ["customerId"]}, {"ref": "total", "path": []}]},
        ],
        "returns": {"ref": "receipt", "path": []},
    }


def technology_button(container, label):
    return container.locator("button").filter(has_text=re.compile(rf"^{re.escape(label)}$"))


def exercise_frontends(page, workspace, playwright, webview, engine):
    evidence = Path(os.environ["A8N_CANVAS_EVIDENCE"])
    evidence.mkdir(parents=True, exist_ok=True)
    report = {"source": "installed VSIX", "model": "deterministic loopback fixture",
              "runtime": "real Chromium DOM with React, Vue and Svelte",
              "packages": PACKAGES, "cases": [], "passed": False}
    def save():
        (evidence / "frontend-e2e.json").write_text(json.dumps(report, indent=2) + "\n")
    save()
    client = workspace / "src/client"
    for _, _, _, _, folder in TARGETS:
        (client / folder).mkdir(parents=True, exist_ok=True)
    shutil.copy(FIXTURE / "api.ts", client / "api.ts")
    for filename in ["index.html", "app.mjs", "checkout.svelte"]:
        shutil.copy(FIXTURE / filename, workspace / filename)
    # The temporary workspace previously exercised NestJS using declaration
    # fixtures. Preserve its source/configuration and replace only the temporary
    # package manifest for this independent frontend phase.
    (workspace / "package.json").write_text(json.dumps({"name": "a8n-ui-proof", "private": True, "dependencies": PACKAGES}))
    subprocess.run(["npm", "install", "--ignore-scripts", "--no-audit", "--no-fund", "--package-lock=false"],
                   cwd=workspace, check=True, timeout=240)
    config_path = workspace / "tsconfig.json"
    config = json.loads(config_path.read_text())
    config["compilerOptions"]["skipLibCheck"] = True
    config["compilerOptions"]["lib"] = ["ES2021", "DOM"]
    config_path.write_text(json.dumps(config))
    requested = []
    system_prompts = []
    model_failures = []
    plans = {tech: plan(target, name, folder) for _, tech, target, name, folder in TARGETS}
    class Model(BaseHTTPRequestHandler):
        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            request = json.loads(body["messages"][1]["content"])
            requested.append(request)
            system_prompts.append(body["messages"][0]["content"])
            requirement = request["requirements"]
            tech = next((tech for tech in plans if requirement.startswith("Frontend proof " + tech + ":")), None)
            if not tech:
                model_failures.append("Unexpected requirement")
                self.send_response(400)
                self.end_headers()
                return
            result = json.dumps({"choices": [{"message": {"content": json.dumps(plans[tech])}}]}).encode()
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
        disclosure = sidebar.locator(".target-disclosure > summary")
        if not sidebar.locator("#target-detect").is_visible():
            disclosure.click()
        sidebar.locator("#target-detect").click()
        expect(sidebar.locator("#target-status")).to_contain_text("Context ready.", timeout=60000)
        expect(sidebar.locator("#target-detect")).to_be_enabled(timeout=60000)
        for label, tech, target, name, folder in TARGETS:
            # Set the actual VS Code project selector, not a direct CLI shortcut.
            if sidebar.locator("#target-mode").input_value() != "manual":
                sidebar.locator("#target-mode").select_option("manual")
            sidebar.locator("#target-language").select_option("typescript")
            sidebar.locator("#target-adapter").select_option("auto")
            for other, _, _, _, _ in TARGETS:
                pill = technology_button(sidebar.locator("#target-pills"), other)
                if other != label and pill.count():
                    pill.click()
            catalog = sidebar.locator("#target-catalog")
            all_technologies = sidebar.locator("#all-technologies")
            all_technologies_summary = sidebar.locator("#all-technologies > summary")
            if not technology_button(sidebar.locator("#target-pills"), label).count():
                if all_technologies.get_attribute("open") is None:
                    all_technologies_summary.click()
                target_button = technology_button(catalog, label)
                expect(target_button).to_have_count(1)
                expect(target_button).to_be_visible(timeout=30000)
                expect(target_button).to_be_enabled()
                target_button.click()
                if all_technologies.get_attribute("open") is not None:
                    all_technologies_summary.click()
            # Preserve legitimate non-frontend technology selections.
            frontend_labels = {entry[0] for entry in TARGETS}
            active = sidebar.locator("#target-pills button[aria-pressed='true']")
            expected_selection = set(active.all_text_contents())
            assert expected_selection & frontend_labels == {label}, expected_selection
            guidance = sidebar.locator("#system-prompt")
            if not guidance.is_visible():
                guidance.locator("xpath=..").locator("summary").click()
            system_prompt = "Use the existing CheckoutApi contract; no invented API endpoint."
            guidance.fill(system_prompt)
            expect(sidebar.locator("#target-save")).to_be_enabled()
            sidebar.locator("#target-save").click()
            expect(sidebar.locator("#target-save")).to_be_disabled(timeout=60000)
            expect(sidebar.locator("#target-mode")).to_be_enabled(timeout=60000)
            expect(sidebar.locator("#target-status")).to_contain_text("Context ready.", timeout=60000)
            sidebar.locator("#target-detect").click()
            expect(sidebar.locator("#target-detect")).to_be_enabled(timeout=60000)
            expect(sidebar.locator("#target-status")).to_contain_text("Context ready.", timeout=60000)
            assert sidebar.locator("#target-mode").input_value() == "manual"
            actual_selection = set(sidebar.locator("#target-pills button[aria-pressed='true']").all_text_contents())
            assert actual_selection == expected_selection, {"expected": sorted(expected_selection), "actual": sorted(actual_selection)}
            assert actual_selection & frontend_labels == {label}, actual_selection
            expect(guidance).to_have_value(system_prompt)
            # Other framework packages can remain installed. Only the selected
            # framework is a frontend candidate in the request.
            p = plans[tech]
            file = workspace / p["file"]
            assert not file.exists()
            # React exercises automatic routing through the normal composer;
            # Vue and Svelte retain explicit integration-mode coverage.
            sidebar.locator("#roles").select_option("generate" if tech == "react" else "integrate")
            requirement = "Frontend proof " + tech + ": checkout using CheckoutInput and CheckoutApi"
            if tech == "react":
                requirement += "; call the external API to submit the checkout"
            sidebar.locator("#prompt").fill(requirement)
            count = len(requested)
            sidebar.locator("#send").click()
            expect(sidebar.locator("#integration-verification")).to_have_text("Typecheck passed", timeout=60000)
            expect(sidebar.locator("#integration-files")).to_contain_text(p["file"])
            expect(sidebar.locator("#integration-apply")).to_be_enabled()
            assert not file.exists(), "Preview must not write source"
            assert len(requested) == count + 1
            actual = requested[-1]["project"]
            assert target in actual["availableTargets"], actual
            assert tech in actual["technologies"], actual
            assert all(other not in actual["technologies"] for _, other, _, _, _ in TARGETS if other != tech), actual
            assert any(x["path"] == "src/client/api.ts" for x in requested[-1]["context"]["items"])
            assert system_prompt in system_prompts[-1], system_prompts[-1]
            page.screenshot(path=evidence / (tech + "-vscode-preview.png"))
            sidebar.locator("#integration-apply").click()
            expect(sidebar.locator("#result")).to_have_text("Integration created: " + p["file"], timeout=60000)
            expect(sidebar.locator("#prompt")).to_have_value("")
            assert len(requested) == count + 1, "Applying must not re-contact model"
            assert file.exists()
            code = file.read_text()
            assert "services.checkout.quote(input.amount)" in code
            assert "services.checkout.submit(input.customerId, total)" in code
            assert "fetch(" not in code and "process.env" not in code
            if tech == "react":
                assert "useCallback" in code
            else:
                assert "useCallback" not in code
            generated_evidence = evidence / (tech + "-generated.ts")
            shutil.copy(file, generated_evidence)
            digest = hashlib.sha256(file.read_bytes()).hexdigest()
            assert hashlib.sha256(generated_evidence.read_bytes()).hexdigest() == digest
            report["cases"].append({"framework": label, "target": target,
                "generatedPath": p["file"], "sha256": digest,
                "vscodePreview": True, "typecheck": True, "applied": True,
                "modelRequests": 1, "browser": False})
            save()
            # The applied editor opens next to the sidebar; return to the same
            # visible sidebar and keep the project context disclosure open.
            sidebar = webview(page, "#prompt")
            if not sidebar.locator("#target-detect").is_visible():
                sidebar.locator(".target-disclosure > summary").click()
        assert not model_failures
        assert len(report["cases"]) == len(TARGETS), report
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)
    shutil.copy(FIXTURE / 'standalone-transport.ts', workspace / 'standalone-transport.ts')
    # Compile the standalone adapters using the actual installed VSIX engine.
    # Browser fixtures consume both JS and TS versions, not a recreated template.
    for _, tech, _, _, _ in TARGETS:
        output = workspace / "standalone" / tech
        result = subprocess.run(["node", str(engine / "bin/a8nexus.mjs"), "build",
                                 str(engine / "examples/discount/workflow.json"),
                                 "--framework", tech, "--out", str(output)],
                                cwd=workspace, check=True, timeout=60, capture_output=True, text=True)
        manifest = json.loads(result.stdout)["manifest"]
        assert manifest["framework"] == tech, manifest
        # Check against the actual framework dependencies installed above, rather
        # than the offline signature fixture used in the packaging proof.
        subprocess.run(["node", str(engine / "node_modules/typescript/bin/tsc"),
                        "--strict", "--noEmit", "--skipLibCheck", "--target", "ES2022",
                        "--module", "NodeNext", "--moduleResolution", "NodeNext",
                        str(output / "integration.ts")], cwd=workspace, check=True, timeout=60)
        case = next(x for x in report["cases"] if x["framework"].lower() == tech)
        case["standalone"] = {"typescript": hashlib.sha256((output / "integration.ts").read_bytes()).hexdigest(),
                              "javascript": hashlib.sha256((output / "integration.mjs").read_bytes()).hexdigest(),
                              "realFrameworkTypecheck": True, "browser": False}
    save()
    # Compile a real Svelte component with the installed Svelte compiler.
    subprocess.run(["node", "--input-type=module", "-e",
                    "import {compile} from 'svelte/compiler'; import {readFileSync,writeFileSync} from 'node:fs'; writeFileSync('checkout.svelte.mjs',compile(readFileSync('checkout.svelte','utf8'),{filename:'checkout.svelte',generate:'client'}).js.code);"],
                   cwd=workspace, check=True, timeout=60)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    url = f"http://127.0.0.1:{port}/"
    with (evidence / "frontend-vite.log").open("w") as log:
        vite = subprocess.Popen(["node", str(workspace / "node_modules/vite/bin/vite.js"), "--host", "127.0.0.1", "--port", str(port), "--strictPort"],
                                cwd=workspace, stdout=log, stderr=subprocess.STDOUT)
        try:
            deadline = time.monotonic() + 45
            while time.monotonic() < deadline:
                try:
                    with urlopen(url, timeout=2) as response:
                        if response.status == 200:
                            break
                except OSError:
                    if vite.poll() is not None:
                        raise RuntimeError("Vite exited; see frontend-vite.log")
                    time.sleep(.2)
            else:
                raise AssertionError("Vite not ready")
            browser = playwright.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1100, "height": 800})
            context.tracing.start(screenshots=True, snapshots=True, sources=True)
            app = context.new_page()
            errors = []
            app.on("pageerror", lambda error: errors.append(str(error)))
            try:
                app.goto(url, wait_until="networkidle")
                for case, (label, tech, _, _, _) in zip(report["cases"], TARGETS):
                    section = app.get_by_role("region", name=label, exact=True)
                    result = section.get_by_role("status")
                    expect(result).to_have_text("ready", timeout=30000)
                    section.get_by_role("button", name="Checkout", exact=True).click()
                    expect(result).to_have_text("customer:19")
                    section.get_by_role("button", name="Reject", exact=True).click()
                    expect(result).to_have_text("error: declined")
                    section.get_by_role("button", name="Checkout", exact=True).click()
                    expect(result).to_have_text("customer:19")
                    case["browser"] = True
                    case["standalone"]["browser"] = True
                    case["observed"] = ["customer:19", "error: declined", "customer:19"]
                    generated_evidence = evidence / (tech + "-generated.ts")
                    assert hashlib.sha256(generated_evidence.read_bytes()).hexdigest() == case["sha256"]
                    assert hashlib.sha256((workspace / case["generatedPath"]).read_bytes()).hexdigest() == case["sha256"]
                    save()
                assert not errors, errors
                assert len(report["cases"]) == len(TARGETS) and all(case["browser"] for case in report["cases"]), report
                app.screenshot(path=evidence / "frontend-browser.png")
                report["passed"] = True
                save()
                print("Installed VSIX -> native TypeScript and standalone JS/TS -> real React/Vue/Svelte browser success, rejection and recovery passed.")
            except BaseException:
                app.screenshot(path=evidence / "frontend-browser-failure.png")
                report["pageErrors"] = errors
                save()
                raise
            finally:
                context.tracing.stop(path=evidence / "frontend-browser-trace.zip")
                browser.close()
        finally:
            vite.terminate()
            try:
                vite.wait(timeout=10)
            except subprocess.TimeoutExpired:
                vite.kill()
