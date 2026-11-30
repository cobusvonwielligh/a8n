# A8N — Evidence and release gates

## Offline reproducible proof

Run `npm run proof` (Node 22+, npm, TypeScript 5.8.3 available on PATH). It creates `dist/proof/proof.json`, per-command logs, native acceptance JSON, generated source and a packed npm archive. Use `npm test` for the isolated suite. No API keys or network access required. Local TCP listeners must be permitted.

The HTTP tests launch the emitted service as a separate Node process. They exercise the CLI, five independent acceptance fixtures, malformed requests and an edit/merge/recompile round trip through an actual HTTP mock of the n8n public API. The threshold oracle checks all integer amounts 0–2000 against independently written arithmetic. These are test cases, not proof of all possible workflow semantics.

## Reproduce the live checks

Run `node scripts/live-discount.mjs` with Docker available. It runs both discount thresholds in fresh pinned n8n instances and compares each set of five fixtures with the generated function and HTTP server. The CI artifact contains all observed responses. See the [reference report](../sandbox/discount-reference.json).

Set `VSCODE_BINARY` to the VS Code executable and run `python scripts/smoke-vscode.py` with Python Playwright and a display. On headless Linux use `xvfb-run -a python scripts/smoke-vscode.py`. The script stages the extension and exercises its canvas through a real Extension Host. On Linux set `VSCODE_VSIX` to exercise a packaged extension installed in the temporary profile. GitHub Actions retains the npm package, VSIX and per-command proof logs as workflow artifacts.

Run `node scripts/live-control-flow.mjs` to check the control-flow and composite examples and the generated comparison matrix against the pinned n8n 1.119.2 sandbox and generated HTTP server. The matrix uses independently specified expected outcomes, covers each advertised comparator (including case and empty-string boundaries), and checks unknown scenario routing. The offline companion test also compiles the matrix as strict TypeScript and checks local rejection of malformed operands. The live matrix checks valid input and explicit fallback responses. Five malformed-input probes separately record both servers’ actual HTTP status/body and require A8N’s documented 422 response and successful valid recovery on both servers after each probe. The report exposes `errorBehavior.allReferenceRejected` and `errorBehavior.allErrorResponsesIdentical`; its valid-input acceptance result does not imply equivalent malformed-input behavior. Review any observed differences before expanding compatibility claims.

The strict TypeScript regression suite additionally exercises constant and nested scalar equality/inequality, including mapped records and compound conditions. Type-only widening prevents TS2367 without changing JavaScript evaluation or relaxing the compiler's scalar contracts.

The arithmetic reference matrix exercises all existing numeric operators, four supported Math helpers, parentheses and unary negation across all four OR truth-table combinations. Its offline companion checks division by zero, overflow, missing fields and wrong scalar types in JS and strict TS. Live acceptance is recorded separately under `arithmetic` in the control-flow reference artifact; no live malformed arithmetic parity is asserted.

The pure expression grammar rejects adjacent `--` decrement tokens and ambiguous leading-zero numeric literals with `E1200`; these must not be silently reinterpreted as arithmetic. Spaced subtraction and unary negation (`1 - -2`), ordinary decimal literals (`0.5`) and quoted strings are still accepted. The regression checks the original input remains unchanged.

## Manual n8n editor round trip

1. Start a pinned, compatible n8n version using `sandbox/compose.yaml` or an existing isolated instance. Record its exact version and image digest. Create an API key with workflow read/write and execution read permissions. Do not use production credentials or workflows.
2. Copy `examples/discount/workflow.json` and its fixtures into a clean directory. Set `N8N_URL` and `N8N_API_KEY` in the shell without putting secrets in source control.
3. `a8n n8n push workflow.json --yes`, then `a8n n8n open workflow.json` and open the printed URL. Inspect, edit and save in the actual n8n canvas. `a8n n8n pull workflow.json` retrieves the saved version. Review differences and update acceptance fixtures independently if intended semantics change.
4. In n8n, publish the reviewed saved draft in the **sandbox only**. `a8n n8n verify workflow.json --fixtures fixtures.json --yes` checks the saved draft, invokes the webhook and checks status/body. It reports known saved/published version IDs and whether the revision remained stable. If publication IDs are missing, equivalence remains conditional on the operator confirming the published version. A passing report does not attest the endpoint identity cryptographically. Save this JSON alongside the exact workflow export and n8n version.
5. `a8n n8n executions workflow.json` lists recent metadata, not raw input/output. Unpublish the sandbox workflow when finished.

Relevant upstream documentation: https://github.com/n8n-io/n8n-docs/blob/main/docs/build/understand-workflows/save-and-publish-workflows.md and https://docs.n8n.io/api/api-reference/. Saved and published workflows may differ, and the API surface varies by version.

## Other required gates

- Run live BYOK smoke tests with each explicitly selected provider/model and a small budget; verify provider errors, rate limits and credential handling. Offline provider response tests do not establish API compatibility with every model.
- Launch the VS Code Extension Host (F5 from repo), test the real sidebar, browser editor and saved-workflow sync; package using VSCE. Syntax and staging checks do not establish Extension Host compatibility.
- Validate supported node versions and coercion/error semantics against real n8n. Add differential tests before broadening supported operations, particularly side-effecting integrations.
- Review public API concurrency, security, sandbox isolation, licensing and naming before production release. A8N does not publish workflows automatically.


## Model-to-webhook verification

Run `node scripts/live-model-replay.mjs` with Docker to replay the raw [local Qwen result](evidence/local-model/README.md) through A8N’s generation acceptance step, then through n8n and the generated HTTP server. The raw model reply omitted the webhook identifier. Its native function passed the fixtures, but n8n returned HTTP 404 at the requested route. A8N now supplies a stable identifier for newly generated triggers. The raw model response remains available for inspection.

GitHub Actions uploads the packaged canvas screenshot, edited workflow, generated module and its two observed results under `installed-canvas-evidence`.

## Evidence reporting contract

Record the exact commit SHA, CI run URL, job name, test count, failed count, skipped count, runtime versions, and artifact links. Do not add independent branch test counts together as unique coverage. Inspect optional live-provider steps rather than inferring a real API call from a green job. Distinguish unit, integration, differential, installed-VSIX, real browser and visual manual evidence. A synthetic React/Vue/Svelte application is not proof of a user's actual project. The combined candidate must pass its own CI after integration.
