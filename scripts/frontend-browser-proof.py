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
import sqlite3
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
BMI_PROMPT = "create new workflow for sending the BMI info to a database and using a store"
BMI_PLAN = {"version": 2, "target": "react-hook", "name": "useSaveBmi",
    "file": "src/client/hooks/save-bmi.a8n.ts",
    "input": {"file": "src/client/bmi.ts", "symbol": "BmiInput"},
    "output": {"file": "src/client/bmi.ts", "symbol": "BmiRecord"},
    "services": [{"name": "api", "file": "src/client/bmi.ts", "symbol": "BmiApi"},
                 {"name": "store", "file": "src/client/bmi.ts", "symbol": "BmiStore"}],
    "steps": [{"id": "saved", "service": "api", "method": "saveBmi", "args": [{"ref": "input", "path": []}]},
              {"id": "stored", "service": "store", "method": "setRecord", "args": [{"ref": "saved", "path": []}]}],
    "returns": {"ref": "saved", "path": []}}

PACKAGES = {
    "react": "19.0.0", "react-dom": "19.0.0", "@types/react": "19.0.12",
    "vue": "3.5.13", "svelte": "5.20.0", "vite": "6.2.0",
    # Pin Vite's Rollup dependency to a published, established release.
    # Floating ^4.x selected an unavailable tarball and blocked real browser tests.
    "rollup": "4.68.8",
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
    shutil.copy(FIXTURE / "bmi.ts", client / "bmi.ts")
    shutil.copy(FIXTURE / "bmi.html", workspace / "bmi.html")
    shutil.copy(FIXTURE / "bmi-app.mjs", workspace / "bmi-app.mjs")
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
            if requirement == BMI_PROMPT:
                candidate = BMI_PLAN
            elif tech:
                candidate = plans[tech]
            else:
                model_failures.append("Unexpected requirement")
                self.send_response(400)
                self.end_headers()
                return
            result = json.dumps({"choices": [{"message": {"content": json.dumps(candidate)}}]}).encode()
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
            # The installed AI planner tags new companion modules; the model
            # deliberately proposes an untagged path to exercise that contract.
            generated_path = "src/client/" + folder + "/checkout.a8n.ts"
            untagged_file = workspace / p["file"]
            file = workspace / generated_path
            assert not file.exists()
            assert not untagged_file.exists()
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
            expect(sidebar.locator("#integration-files")).to_contain_text("New · " + generated_path)
            expect(sidebar.locator("#integration-apply")).to_be_enabled()
            assert not file.exists() and not untagged_file.exists(), "Preview must not write source"
            assert len(requested) == count + 1
            actual = requested[-1]["project"]
            assert target in actual["availableTargets"], actual
            assert tech in actual["technologies"], actual
            assert all(other not in actual["technologies"] for _, other, _, _, _ in TARGETS if other != tech), actual
            assert any(x["path"] == "src/client/api.ts" for x in requested[-1]["context"]["items"])
            assert system_prompt in system_prompts[-1], system_prompts[-1]
            page.screenshot(path=evidence / (tech + "-vscode-preview.png"))
            sidebar.locator("#integration-apply").click()
            expect(sidebar.locator("#result")).to_have_text("Integration created: " + generated_path, timeout=60000)
            expect(sidebar.locator("#prompt")).to_have_value("")
            assert len(requested) == count + 1, "Applying must not re-contact model"
            assert file.exists()
            assert not untagged_file.exists(), "Apply must not create an untagged companion"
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
                "generatedPath": generated_path, "sha256": digest,
                "vscodePreview": True, "typecheck": True, "applied": True,
                "modelRequests": 1, "browser": False})
            save()
            # The applied editor opens next to the sidebar; return to the same
            # visible sidebar and keep the project context disclosure open.
            sidebar = webview(page, "#prompt")
            if not sidebar.locator("#target-detect").is_visible():
                sidebar.locator(".target-disclosure > summary").click()
            if tech == "react":
                bmi_file = workspace / BMI_PLAN["file"]
                assert not bmi_file.exists()
                initial_workflow = (workspace / "workflow.json").read_bytes() if (workspace / "workflow.json").exists() else None
                for mode in ["generate", "team", "team10"]:
                    sidebar.locator("#roles").select_option(mode)
                    sidebar.locator("#prompt").fill(BMI_PROMPT)
                    count = len(requested)
                    sidebar.locator("#send").click()
                    expect(sidebar.locator("#integration-verification")).to_have_text("Typecheck passed", timeout=60000)
                    expect(sidebar.locator("#integration-files")).to_contain_text(BMI_PLAN["file"])
                    assert len(requested) == count + 1
                    assert requested[-1]["requirements"] == BMI_PROMPT
                    assert requested[-1]["project"]["requiredTarget"] == "react-hook"
                    assert not bmi_file.exists()
                    if initial_workflow is not None:
                        assert (workspace / "workflow.json").read_bytes() == initial_workflow
                    if mode != "team10":
                        sidebar.locator("#integration-discard").click()
                        expect(sidebar.locator("#send")).to_be_enabled(timeout=30000)
                sidebar.locator("#integration-apply").click()
                expect(sidebar.locator("#result")).to_have_text("Integration created: " + BMI_PLAN["file"], timeout=60000)
                expect(sidebar.locator("#prompt")).to_have_value("")
                assert len(requested) == count + 1
                assert "await services.api.saveBmi(input)" in bmi_file.read_text()
                assert "services.store.setRecord(saved)" in bmi_file.read_text()
                report["bmi"] = {"prompt": BMI_PROMPT, "applied": True, "sha256": hashlib.sha256(bmi_file.read_bytes()).hexdigest(), "browser": False}
                shutil.copy(bmi_file, evidence / "bmi-generated.ts")
                save()
                sidebar = webview(page, "#prompt")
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
            app.on("pageerror", lambda error: errors.append({"url": app.url, "message": str(error), "stack": getattr(error, "stack", None)}))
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
                exercise_bmi_browser(app, url, workspace, report, evidence)
                exercise_local_persistence(app, url, workspace, report, engine)
                exercise_react_local_records(app, url, workspace, report, engine)
                exercise_vue_svelte_records(app, url, workspace, report, engine)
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


def exercise_bmi_browser(app, url, workspace, report, evidence):
    # Synthetic records in a separate, temporary SQLite file; no user database.
    db = workspace / "bmi-proof.sqlite"
    with sqlite3.connect(db) as connection:
        connection.execute("CREATE TABLE bmi (id INTEGER PRIMARY KEY, value REAL NOT NULL)")
    origin = url.rstrip("/")
    class Api(BaseHTTPRequestHandler):
        def do_POST(self):
            data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            status = 503 if data["bmi"] < 0 else 200
            if status == 200:
                with sqlite3.connect(db) as connection:
                    cursor = connection.execute("INSERT INTO bmi(value) VALUES (?)", (data["bmi"],))
                    result = {"id": str(cursor.lastrowid), "bmi": data["bmi"]}
            else:
                result = {"error": "database unavailable"}
            body = json.dumps(result).encode()
            self.send_response(status)
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        def log_message(self, *_):
            pass
    api = ThreadingHTTPServer(("127.0.0.1", 0), Api)
    thread = Thread(target=api.serve_forever, daemon=True)
    thread.start()
    try:
        app.goto(url + "bmi.html?port=" + str(api.server_port), wait_until="networkidle")
        result = app.get_by_role("status")
        expect(result).to_have_text("ready")
        app.get_by_role("button", name="Save BMI").click()
        expect(result).to_have_text("saved:1")
        expect(app.locator("#stored")).to_have_text("1:23.4")
        with sqlite3.connect(db) as connection:
            assert connection.execute("SELECT id,value FROM bmi ORDER BY id").fetchall() == [(1, 23.4)]
        app.get_by_role("button", name="Reject BMI").click()
        expect(result).to_have_text("error: database unavailable")
        expect(app.locator("#stored")).to_have_text("1:23.4")
        with sqlite3.connect(db) as connection:
            assert connection.execute("SELECT id,value FROM bmi ORDER BY id").fetchall() == [(1, 23.4)]
        app.get_by_role("button", name="Save BMI").click()
        expect(result).to_have_text("saved:2")
        expect(app.locator("#stored")).to_have_text("2:23.4")
        with sqlite3.connect(db) as connection:
            assert connection.execute("SELECT id,value FROM bmi ORDER BY id").fetchall() == [(1, 23.4), (2, 23.4)]
        assert hashlib.sha256((workspace / BMI_PLAN["file"]).read_bytes()).hexdigest() == report["bmi"]["sha256"]
        report["bmi"].update({"browser": True, "sqlite": True, "failurePreservedStore": True, "recovery": True})
        app.screenshot(path=evidence / "bmi-browser.png")
    finally:
        api.shutdown()
        api.server_close()
        thread.join(timeout=5)


def exercise_local_persistence(app, url, workspace, report, engine):
    # Real browser IndexedDB, independent synthetic data and generated JS/TS.
    # No test double or localStorage fallback.
    generator = """
import {pathToFileURL} from 'node:url';
import {writeFile} from 'node:fs/promises';
const {emitLocalPersistence}=await import(pathToFileURL(process.argv[1]+'/src/local-persistence.mjs').href);
for(const [language,ext] of [['typescript','ts'],['javascript','mjs']]){
 const value=emitLocalPersistence({language,namespace:'a8n-browser-proof',collection:language});
 await writeFile('local-store.'+ext,value.code);
}
"""
    subprocess.run(["node", "--input-type=module", "-e", generator, str(engine)],
                   cwd=workspace, check=True, timeout=30)
    results = []
    for extension in ["ts", "mjs"]:
        outcome = app.evaluate("""async ({url, extension}) => {
          const {createLocalRecordStore} = await import(url + 'local-store.' + extension);
          const decode = value => {
            if (!value || typeof value.id !== 'string' || typeof value.bmi !== 'number' || value.bmi < 0) {
              throw Error('invalid BMI');
            }
            return {id:value.id,bmi:value.bmi};
          };
          const a=createLocalRecordStore(decode), b=createLocalRecordStore(decode);
          let failedReads=0;
          let migrationRejected=false;
          try {await a.initializeFrom(()=>{failedReads++;throw Error('legacy storage inaccessible');});} catch(e){migrationRejected=/legacy storage inaccessible/.test(String(e));}
          if(!migrationRejected || failedReads!==1 || a.getSnapshot().length!==0) throw Error('failed lazy migration published records');
          let legacyReads=0;
          const migrated=await Promise.all([
            a.initializeFrom(()=>{legacyReads++;return [{id:'legacy',bmi:20}];}),
            b.initializeFrom(()=>{legacyReads++;return [{id:'legacy',bmi:20}];})
          ]);
          const first=migrated[0];
          if(legacyReads!==1 || JSON.stringify(migrated[1])!==JSON.stringify(first)) throw Error('concurrent migration did not read exactly once');
          const existing=await b.initializeFrom(()=>{throw Error('must not read legacy again');});
          if(JSON.stringify(existing)!==JSON.stringify(first)) throw Error('committed snapshot not authoritative');
          if(first.length!==1 || first[0].id!=='legacy') throw Error('legacy import failed');
          const second=await b.initialize([{id:'other',bmi:21}]);
          if(JSON.stringify(second)!==JSON.stringify(first)) throw Error('legacy import overwrote database');
          await a.remove('legacy');
          if((await b.initialize([{id:'legacy',bmi:20}])).length!==0) throw Error('deleted legacy data resurrected');
          if((await b.initializeFrom(()=>{throw Error('must not read legacy for empty snapshot');})).length!==0) throw Error('empty committed snapshot not authoritative');
          // Both instances now see an empty committed snapshot. One wins a
          // compare-and-replace; the other must reject, not lose the winner.
          const attempts=await Promise.allSettled([
            a.replaceIfUnchanged([], [{id:'first',bmi:22}]),
            b.replaceIfUnchanged([], [{id:'second',bmi:24}])
          ]);
          if(attempts.filter(x=>x.status==='fulfilled').length!==1 ||
             attempts.filter(x=>x.status==='rejected').length!==1) throw Error('compare-and-replace was not atomic');
          const winner=await a.load();
          if(winner.length!==1 || !['first','second'].includes(winner[0].id)) throw Error('concurrent replacement lost records');
          const oldSnapshot=JSON.stringify(b.getSnapshot());
          let conflict=false;
          try {await b.replaceIfUnchanged([], []);} catch(e){conflict=/reload before retrying/.test(String(e));}
          if(!conflict || JSON.stringify(b.getSnapshot())!==oldSnapshot ||
             JSON.stringify(await a.load())!==JSON.stringify(winner)) throw Error('conflict changed state');
          await a.replaceIfUnchanged(winner, []);
          if((await b.initialize([{id:'legacy',bmi:20}])).length!==0) throw Error('empty committed snapshot not respected');
          let notifications=0;
          const stop=a.subscribe(()=>notifications++);
          a.subscribe(()=>{throw Error('observer failed');});
          await a.save({id:'z',bmi:23.4});
          const stored=await b.load();
          if (stored.length!==1 || stored[0].bmi!==23.4) throw Error('database did not persist');
          await Promise.all([a.save({id:'a',bmi:22}), b.save({id:'b',bmi:24})]);
          await a.load();
          if (a.getSnapshot().length!==3) throw Error('concurrent write lost data');
          const before=JSON.stringify(a.getSnapshot());
          let rejected=false;
          try {await a.replaceAll([{id:'x',bmi:22},{id:'x',bmi:24}]);} catch {rejected=true;}
          if (!rejected || JSON.stringify(await a.load())!==before) throw Error('failed replacement changed data');
          // Cause a real IDB transaction abort after reading a valid snapshot.
          let abortOnce=true;
          const bad=createLocalRecordStore(value=>{
            if(abortOnce){abortOnce=false;throw Error('decoder failed in transaction');}
            return decode(value);
          });
          rejected=false;
          try {await bad.remove('a');} catch {rejected=true;}
          if(!rejected || JSON.stringify(await a.load())!==before) throw Error('abort changed committed data');
          await a.replaceIfUnchanged(a.getSnapshot(),[{id:'z',bmi:23.4},{id:'a',bmi:22}]);
          await a.remove('a');
          await a.save({id:'q',bmi:25});
          stop();
          if(notifications<4 || !Object.isFrozen(a.getSnapshot())) throw Error('store notification/snapshot failed');
          return a.getSnapshot();
        }""", {"url": url, "extension": extension})
        assert outcome == [{"id": "z", "bmi": 23.4}, {"id": "q", "bmi": 25}], outcome
        app.reload(wait_until="networkidle")
        recovered = app.evaluate("""async ({url, extension}) => {
          const {createLocalRecordStore}=await import(url+'local-store.'+extension);
          return await createLocalRecordStore(value=>value).load();
        }""", {"url": url, "extension": extension})
        assert recovered == outcome, recovered
        results.append({"language": extension, "indexedDB": True, "reload": True,
                        "concurrency": True, "abortPreservesData": True, "store": True,
                        "initializeOnce": True, "compareAndReplace": True,
                        "lazyMigration": True, "migrationFailureRecovery": True})
    report["localPersistence"] = results


def exercise_react_local_records(app, url, workspace, report, engine):
    # Both generated languages run in real React with actual IndexedDB.
    generator = """
import {pathToFileURL} from 'node:url';
import {writeFile} from 'node:fs/promises';
const {emitLocalPersistence}=await import(pathToFileURL(process.argv[1]+'/src/local-persistence.mjs').href);
const {emitReactLocalRecords}=await import(pathToFileURL(process.argv[1]+'/src/react-local-records.mjs').href);
for(const [language,ext] of [['typescript','ts'],['javascript','mjs']]){
 const collection='binding-'+ext;
 const store=emitLocalPersistence({language,namespace:'a8n-react-proof',collection});
 const hook=emitReactLocalRecords({language,collection});
 await writeFile('a8n-'+collection+'-store.'+ext,store.code);
 await writeFile('a8n-'+collection+'-react.'+ext,hook.code);
}
"""
    subprocess.run(["node", "--input-type=module", "-e", generator, str(engine)],
                   cwd=workspace, check=True, timeout=30)
    for ext in ["ts", "mjs"]:
        (workspace / ("binding-" + ext + ".html")).write_text(
            '<!doctype html><div id="root"></div><script type="module" src="/binding-' + ext + '-app.mjs"></script>')
        (workspace / ("binding-" + ext + "-app.mjs")).write_text("""
import React from 'react';
import {createRoot} from 'react-dom/client';
import {useLocalRecords} from './a8n-binding-EXT-react.EXT';
import {createLocalRecordStore} from './a8n-binding-EXT-store.EXT';
const h=React.createElement;
const decode=v=>{if(!v||typeof v.id!=='string'||typeof v.bmi!=='number')throw Error('invalid');return {id:v.id,bmi:v.bmi};};
const readLegacy=()=>JSON.parse(localStorage.getItem('legacy-EXT')||'[]');
function App(){
 const {records,status,error,replace,reload}=useLocalRecords(decode,readLegacy);
 const [previous,setPrevious]=React.useState(null);
 const disabled=status!=='ready';
 return h('main',null,h('p',{role:'status'},status),h('p',{role:'alert'},error||''),
 h('p',{id:'records'},records.map(x=>x.id).join(',')),
 h('button',{disabled,onClick:()=>void replace([...records,{id:'next',bmi:22}].slice(-7))},'Add'),
 h('button',{disabled,onClick:async()=>{if(await replace(records.slice(1)))setPrevious(records);}},'Delete'),
 h('button',{disabled:disabled||!previous,onClick:()=>void replace(previous)},'Undo'),
 h('button',{disabled,onClick:()=>void replace([{id:'bad',bmi:'invalid'}])},'Invalid'),
 h('button',{onClick:reload},'Reload'),
 h('button',{disabled,onClick:async()=>{await createLocalRecordStore(decode).save({id:'external',bmi:24});document.getElementById('external').textContent='done';}},'External write'),
 h('p',{id:'external'}));
}
if(new URLSearchParams(location.search).has('denyStorage')){
 const original=Object.getOwnPropertyDescriptor(window,'indexedDB');
 Object.defineProperty(window,'indexedDB',{configurable:true,get(){throw Error('proof storage denied');}});
 window.restoreProofStorage=()=>{if(original)Object.defineProperty(window,'indexedDB',original);else delete window.indexedDB;};
}
createRoot(document.getElementById('root')).render(h(React.StrictMode,null,h(App)));
""".replace("EXT", ext))
        app.evaluate("""({ext})=>localStorage.setItem('legacy-'+ext,JSON.stringify(Array.from({length:7},(_,i)=>({id:'r'+i,bmi:20+i}))))""", {"ext": ext})
        app.goto(url + "binding-" + ext + ".html?denyStorage=1", wait_until="networkidle")
        status = app.get_by_role("status")
        records = app.locator("#records")
        expect(status).to_have_text("error")
        expect(records).to_have_text("")
        # Restore the real factory and remove only the test fault-injection flag.
        # Otherwise the following full page reload deliberately denies storage again.
        app.evaluate("window.restoreProofStorage(); history.replaceState(null, '', location.pathname)")
        app.get_by_role("button", name="Reload", exact=True).click()
        expect(status).to_have_text("ready")
        expect(records).to_have_text("r0,r1,r2,r3,r4,r5,r6")
        app.get_by_role("button", name="Add", exact=True).click()
        expect(status).to_have_text("ready")
        expect(records).to_have_text("r1,r2,r3,r4,r5,r6,next")
        app.get_by_role("button", name="Delete", exact=True).click()
        expect(records).to_have_text("r2,r3,r4,r5,r6,next")
        app.get_by_role("button", name="Undo", exact=True).click()
        expect(records).to_have_text("r1,r2,r3,r4,r5,r6,next")
        app.get_by_role("button", name="Invalid", exact=True).click()
        expect(status).to_have_text("error")
        expect(records).to_have_text("r1,r2,r3,r4,r5,r6,next")
        app.get_by_role("button", name="Reload", exact=True).click()
        expect(status).to_have_text("ready")
        app.get_by_role("button", name="External write", exact=True).click()
        expect(app.locator("#external")).to_have_text("done")
        app.get_by_role("button", name="Delete", exact=True).click()
        expect(status).to_have_text("error")
        expect(records).to_have_text("r1,r2,r3,r4,r5,r6,next")
        app.get_by_role("button", name="Reload", exact=True).click()
        expect(records).to_have_text("r1,r2,r3,r4,r5,r6,next,external")
        app.reload(wait_until="networkidle")
        expect(status).to_have_text("ready")
        expect(records).to_have_text("r1,r2,r3,r4,r5,r6,next,external")
        assert app.evaluate("(ext)=>JSON.parse(localStorage.getItem('legacy-'+ext)).length", ext) == 7
        # Existing DB remains accessible even when the original legacy source is malformed.
        legacy_bytes = app.evaluate("(ext)=>localStorage.getItem('legacy-'+ext)", ext)
        app.evaluate("(ext)=>localStorage.setItem('legacy-'+ext,'{broken')", ext)
        app.reload(wait_until="networkidle")
        expect(status).to_have_text("ready")
        expect(records).to_have_text("r1,r2,r3,r4,r5,r6,next,external")
        assert app.evaluate("(ext)=>localStorage.getItem('legacy-'+ext)", ext) == "{broken"
        app.evaluate("({ext,legacy})=>localStorage.setItem('legacy-'+ext,legacy)", {"ext":ext,"legacy":legacy_bytes})
    report["reactLocalRecords"] = {"languages": ["typescript", "javascript"], "migration": True,
        "retention": True, "deleteUndo": True, "invalidSavePreservedState": True,
        "conflictRecovery": True, "reload": True, "legacyPreserved": True, "strictMode": True,
        "obsoleteMalformedLegacyIgnored": True, "deniedStorageRecovery": True}


def exercise_vue_svelte_records(app, url, workspace, report, engine):
    generator = """
import {pathToFileURL} from 'node:url';
import {writeFile} from 'node:fs/promises';
const {emitLocalPersistence}=await import(pathToFileURL(process.argv[1]+'/src/local-persistence.mjs').href);
const {emitFrontendLocalRecords}=await import(pathToFileURL(process.argv[1]+'/src/frontend-local-records.mjs').href);
for(const framework of ['vue','svelte'])for(const [language,ext] of [['typescript','ts'],['javascript','mjs']]){
 const collection=framework+'-'+ext;
 const store=emitLocalPersistence({language,namespace:'a8n-cross-framework-proof',collection});
 const binding=emitFrontendLocalRecords({framework,language,collection});
 await writeFile('a8n-'+collection+'-store.'+ext,store.code);
 await writeFile('a8n-'+collection+'-'+framework+'.'+ext,binding.code);
}
"""
    subprocess.run(["node", "--input-type=module", "-e", generator, str(engine)],
                   cwd=workspace, check=True, timeout=30)
    proofs = []
    for framework in ["vue", "svelte"]:
        for ext in ["ts", "mjs"]:
            name = framework + "-" + ext
            (workspace / (name + ".html")).write_text(
                '<!doctype html><div id="root"></div><script type="module" src="/' + name + '-app.mjs"></script>')
            common = """
const decode=v=>{if(!v||typeof v.id!=='string'||typeof v.bmi!=='number')throw Error('invalid');return {id:v.id,bmi:v.bmi};};
const legacy=()=>{if(localStorage.getItem('broken-legacy-NAME'))throw Error('legacy inaccessible');return [{id:'legacy',bmi:20}];};
"""
            if framework == "vue":
                code = """
import {createApp,h} from 'vue';
import {useLocalRecords} from './a8n-NAME-vue.EXT';
""" + common + """
createApp({setup(){
 const binding=useLocalRecords(decode,legacy);
 return ()=>{const s=binding.state.value;return h('main',[
 h('p',{role:'status'},s.status),h('p',{id:'records'},s.records.map(x=>x.id).join(',')),
 h('button',{disabled:s.status!=='ready',onClick:()=>binding.replace(s.records,[...s.records,{id:'new',bmi:22}])},'Add'),
 h('button',{disabled:s.status!=='ready',onClick:()=>binding.replace(s.records,[{id:'invalid',bmi:'bad'}])},'Invalid'),
 h('button',{onClick:binding.reload},'Reload')]);};
}}).mount('#root');
"""
            else:
                component = """
<script>
 import {onMount} from 'svelte';
 import {createLocalRecordsController} from './a8n-NAME-svelte.EXT';
""" + common + """
 const binding=createLocalRecordsController(decode,legacy);
 onMount(()=>{void binding.start();return ()=>binding.dispose();});
</script>
<p role="status">{$binding.status}</p>
<p id="records">{$binding.records.map(x=>x.id).join(',')}</p>
<button disabled={$binding.status!=='ready'} onclick={()=>binding.replace($binding.records,[...$binding.records,{id:'new',bmi:22}])}>Add</button>
<button disabled={$binding.status!=='ready'} onclick={()=>binding.replace($binding.records,[{id:'invalid',bmi:'bad'}])}>Invalid</button>
<button onclick={binding.reload}>Reload</button>
"""
                (workspace / (name + ".svelte")).write_text(component.replace("NAME", name).replace("EXT", ext))
                subprocess.run(["node", "--input-type=module", "-e",
                    "import {compile} from 'svelte/compiler';import {readFileSync,writeFileSync} from 'node:fs';const f=process.argv[1];writeFileSync(f+'.mjs',compile(readFileSync(f,'utf8'),{filename:f,generate:'client',runes:true}).js.code);",
                    name + ".svelte"], cwd=workspace, check=True, timeout=30)
                code = "import {mount} from 'svelte';import App from './NAME.svelte.mjs';mount(App,{target:document.getElementById('root')});"
            (workspace / (name + "-app.mjs")).write_text(code.replace("NAME", name).replace("EXT", ext))
            case_errors = []
            def capture(error):
                case_errors.append({"url": app.url, "message": str(error), "stack": getattr(error, "stack", None)})
            app.on("pageerror", capture)
            app.goto(url + name + ".html", wait_until="networkidle")
            status = app.get_by_role("status")
            records = app.locator("#records")
            expect(status).to_have_text("ready")
            expect(records).to_have_text("legacy")
            app.get_by_role("button", name="Add", exact=True).click()
            expect(records).to_have_text("legacy,new")
            app.get_by_role("button", name="Invalid", exact=True).click()
            expect(status).to_have_text("error")
            expect(records).to_have_text("legacy,new")
            app.get_by_role("button", name="Reload", exact=True).click()
            expect(status).to_have_text("ready")
            app.reload(wait_until="networkidle")
            expect(status).to_have_text("ready")
            expect(records).to_have_text("legacy,new")
            app.evaluate("name=>localStorage.setItem('broken-legacy-'+name,'1')", name)
            app.reload(wait_until="networkidle")
            expect(status).to_have_text("ready")
            expect(records).to_have_text("legacy,new")
            app.evaluate("name=>localStorage.removeItem('broken-legacy-'+name)", name)
            # Do not suppress runtime errors or allow later cases to obscure their origin.
            app.remove_listener("pageerror", capture)
            assert not case_errors, (framework, ext, case_errors)
            proofs.append({"framework":framework,"language":ext,"migration":True,"commit":True,"failure":True,"reload":True})
    report["vueSvelteLocalRecords"] = proofs
