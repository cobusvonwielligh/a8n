# A8N reference guide

> Detailed commands and historical notes retained from v0.1.1. See the [current quick start](../README.md) for installation.

**A8N - Intelligence, compiled.**

Agent → n8n → Nexus: the bridge between executable AI-designed logic and native, context-aware code.

A8N is an experimental local-first developer tool. Design a workflow with an AI model or by hand, open it in the real n8n editor, change any node you wish, pull the saved draft, and compile the supported subset into standalone TypeScript. Compilation itself is deterministic and uses no AI, network calls, or n8n runtime.

**v0.1.1 development candidate.** The sidebar puts the selected workflow, prompt composer and canvas actions together. Five discount fixtures have matched the compiled workflow and n8n 1.119.2 over HTTP. The editable canvas has been exercised in VS Code 1.96.4. A constrained local Qwen model produced a three-node workflow. The inference record includes the rejected drafts and the accepted prompt. See the [verification scope](STATUS.md).

## Prompt costs and local storage

Use `--cache on` with `a8n prompt` or `a8n generate` to reuse validated provider responses. Setting `A8N_MODEL_CACHE=on` also enables this for VS Code when its process inherits the setting. The default is off. Use `--cache bypass` for a fresh call. Run `a8n workspace cache-clear` to delete this workspace’s entries without contacting a model. Cached replies may contain workflow data. They are stored in the user's cache directory for reuse for up to 24 hours across matching workspace, account, endpoint, model and request. The cache retains up to 64 entries of at most 128 KiB each.

Edit prompts send the current workflow once. Recent distinct requirements have an 8 KiB serialized UTF-8 budget, configurable with `A8N_HISTORY_BYTES` (zero disables history in requests). The current prompt is always sent in full. Local history retains up to 20 entries per workflow and migrates older workspaces on the next write.

The [measured request sizes and file writes](evidence/v0.0.4-efficiency.json) compare the shared CLI with v0.0.3. The [live model cache run](evidence/v0.0.4-real-cache.json) records cold and warm request counts and fixture results.

## Quick start (offline)

Requirements: Node.js 22+ and npm. TypeScript is optional for checking the emitted TS.

```sh
npm install
npm test
npm run demo
node bin/a8nexus.mjs verify examples/discount/workflow.json --fixtures examples/discount/fixtures.json
```

Install locally from this source tree:

```sh
npm link
a8n --help
a8n shell
```

The public npm package is provisionally named `a8nexus`, with `a8n` as the main CLI and `a8nexus` as an alias. It is not published; names and trademarks still require clearance before publication.

## The visual workflow editing loop

A8N deliberately uses **the actual n8n editor**, not an imitation. Use a separate development instance, set up n8n's user account and API key, and set these environment variables in your own terminal. Never commit keys or put them in a command argument.

```sh
export N8N_URL=http://localhost:5678
# Export N8N_API_KEY securely from your secret manager or shell session.
a8n init workflow.json
a8n n8n push workflow.json --yes
a8n n8n open workflow.json
```

On PowerShell, set the URL with `$env:N8N_URL = 'http://localhost:5678'` and set the API key securely in that session.

The `open` command prints the real workflow URL. Open it in your browser, sign in to n8n and edit/save the workflow. In the VS Code extension the same action opens the browser directly.

```sh
a8n n8n status workflow.json
a8n n8n diff workflow.json
a8n n8n pull workflow.json
a8n check workflow.json
# Preview the patch relative to the output directory (requires Git). Empty output means no changes.
a8n build workflow.json --out generated --diff
a8n build workflow.json --out generated
```

Import a workflow that already exists in n8n:

```sh
a8n n8n list
a8n n8n adopt existing.workflow.json --id YOUR_WORKFLOW_ID
```

`n8n list` returns one page and a cursor; pass `--cursor` for the next page. `adopt` refuses to overwrite an existing file.

Editing is independent of compilation. A8N pulls arbitrary node types and keeps their node configurations. If you add an unsupported node, your saved workflow remains available; `check` and `build` reject it with diagnostics. You may explicitly `push --draft --yes` an unsupported draft to a dedicated sandbox. This does not execute or publish it. Do not put real credentials or production connections in the sandbox.

If local and remote have changed, A8N refuses to choose automatically. Review `diff`, then explicitly choose a revision:

```sh
a8n n8n resolve workflow.json --take remote --yes
# Or preserve local, back up remote and then explicitly push:
a8n n8n resolve workflow.json --take local --yes
a8n n8n push workflow.json --yes
```

Conflicting local/remote copies are retained in `.a8n/backups/`. Sync sidecars are ignored by Git. The public REST API does not provide a proven atomic compare-and-swap here: A8N checks revisions immediately before writes, but concurrent editor saves in the narrow interval before PUT can still race. Avoid editing simultaneously. The bridge does not write pinned data, runtime static data, tags, projects or server-managed metadata. See [bridge design](BRIDGE.md).

## BYOK AI models

Set the provider's key in your environment or secret manager. Choose the exact model identifier yourself (no assumed entitlement):

| Provider | Environment key |
|---|---|
| OpenAI | `OPENAI_API_KEY` |
| Anthropic | `ANTHROPIC_API_KEY` |
| Gemini | `GEMINI_API_KEY` |
| OpenRouter | `OPENROUTER_API_KEY` |
| Ollama | No key for local default |
| OpenAI-compatible endpoint | `A8N_API_KEY` (legacy `A8NEXUS_API_KEY` also accepted) |

```sh
a8n generate workflow.json --provider openai --model YOUR_MODEL_ID --prompt "Build a discount calculation API" --yes
```

Model calls have a 60-second deadline by default. Set `A8N_MODEL_TIMEOUT_MS` to 1–900000 milliseconds for a different per-request deadline on slower hardware.

The OpenAI-family adapter uses Chat Completions; only compatible models/endpoints are supported. Anthropic uses Messages, Gemini uses generateContent. `--base-url` is available for explicitly chosen compatible endpoints; HTTPS or loopback HTTP only. No paid requests are made during compilation. `generate` can send the prompt, current workflow and optional repository metadata to the chosen provider; inspect these for sensitive literals. Pass `--context .` to include metadata. No source file contents are sent by the scanner. `--yes` permits replacement of an existing workflow; the prior draft is backed up. Review the new draft before pushing.

### Five-role AI mode

```sh
a8n generate workflow.json --provider anthropic --model YOUR_MODEL_ID --prompt "Build a discount API with a threshold of 1000 and a 10% discount" --team --yes
```

The architect and independent fixture designer run in parallel; the workflow author then constructs the draft; the correctness and integration reviewers run in parallel. Native execution must pass all fixtures and both reviews must approve before the draft is installed. The report is saved alongside the workflow as `workflow.json.team-report.json`. Model-generated fixtures are not proof of requirements correctness. Review them independently and verify against live n8n before release. Five role calls are made on a successful pass, potentially incurring five provider charges; the roles share a provider by default, but the SDK accepts per-role provider adapters. The CLI accepts `--team-config` (a JSON map from role to `{ "provider": "…", "model": "…" }`; optional `baseUrl`; never keys). Use `A8N_PROVIDER` and `A8N_MODEL` as default selections. `--prompt-file` accepts a requirements file instead of inline `--prompt`. This is not a background agent service.

## Contextual TypeScript

A8N can compile against explicitly supplied input/output interfaces in an existing project, with a cast-free generated adapter. The context scanner is currently metadata-only, not automatic architecture discovery or service binding.

```sh
node bin/a8nexus.mjs build examples/discount/workflow.json --out examples/contextual/generated --contract examples/contextual/contract.json
tsc --strict --noEmit --module NodeNext --moduleResolution NodeNext --target ES2022 examples/contextual/generated/context.ts
```

The example binds `OrderInput.amountCents` to the workflow's `amount` field and returns `OrderQuote` using existing interface names. The target project's TypeScript compiler validates the real contract. Changes to generated files are detected by artifact hashes; they are not overwritten silently. The example uses ordinary JavaScript floating-point arithmetic to demonstrate semantics, not a production money-calculation policy.

## VS Code extension

Open this repository in VS Code, select **Run A8Nexus extension** under Run and Debug, and press F5. Requires Node.js on the extension host's PATH. The A8N activity-bar view provides connection configuration, existing-workflow adoption, AI generation, push/open/pull, read-only graph preview, native side-by-side JSON diff, structural diff, conflict resolution, native compilation and acceptance fixture verification. Secrets entered in the extension are stored in VS Code SecretStorage, not settings. The native n8n canvas opens in your regular browser. The extension is currently limited to trusted, single-folder local workspaces.

To stage a self-contained extension folder:

```sh
node scripts/stage-extension.mjs
```

See [extension README](../extensions/vscode/README.md) for packaging. CI builds a downloadable VSIX and exercises the installed canvas in a real VS Code Extension Host.

## Verification

`verify` without a reference URL runs native acceptance fixtures only. For differential verification, publish **only a reviewed, dedicated sandbox workflow**, make sure its saved version matches the local export, and run:

```sh
a8n verify workflow.json --fixtures fixtures.json --reference-url http://localhost:5678/webhook/a8nexus-discount --yes
```

The reference endpoint receives real POST requests. A8N compares status and JSON body with fixture expectations and generated native output. It does not prove the URL corresponds to the current workflow revision, compare external effects, or establish equivalence for all inputs. No live production traffic should be used.

## Architecture and engineering

- [Architecture and eight engineering pillars](ARCHITECTURE.md)
- [Native n8n bridge](BRIDGE.md)
- [Supported semantics and roadmap](STATUS.md)
- [Research and license decisions](RESEARCH.md)
- [Agent collaboration guide](../AGENTS.md)

MIT for original A8N code. n8n is separately licensed and not bundled. No third-party repository source was copied.


## v0.0.2 - editable workflows, repair and proof

```sh
a8n n8n merge workflow.json                # preview only
a8n n8n merge workflow.json --apply --yes  # local merge, both drafts backed up
a8n n8n push workflow.json --yes            # explicit subsequent write
a8n n8n executions workflow.json           # metadata, no execution payloads
a8n build workflow.json --preset http --out native
node native/server.mjs                     # loopback HTTP, PORT defaults to 3000
```

Three-way merge needs a common synced base. Older sync sidecars must first be brought to a clean synced revision (pull or push when safe). Object fields can merge independently; arrays and competing node order edits are atomic conflicts. There is no remote write during merge. Sync sidecars now store the full common draft; keep them and backups private. Server-side concurrent writes remain subject to the public API's lack of an atomic compare-and-swap.

The HTTP target is a local standalone service with JSON-only POST, a 1 MiB body limit, input error handling and no dependencies. Its adapter-level error responses are A8N-defined, not guaranteed identical to n8n; only the supported valid-input subset is a candidate for equivalence.

Use `--team --rounds 3 --fixtures fixtures.json` to allow bounded repair with human-authored acceptance fixtures. Without `--fixtures`, the test-designer runs once. Fixtures stay fixed across repair rounds; each extra round can make three further provider calls, and provider-level or invalid-author errors still fail closed rather than retry indefinitely. The local live-model retrieval gate evaluates a pinned, grammar-constrained Qwen model; this is not evidence of hosted or live multi-role generation quality. Use --max-requests and --max-concurrency to bound team invocations.

For linked live sandbox proof, publish the reviewed saved workflow in the real n8n editor, then run:

```sh
a8n n8n verify workflow.json --fixtures fixtures.json --yes
```

By default this invokes the standard `/webhook/<path>` on the configured n8n base URL. Use `--reference-url` for a custom webhook URL. A8N checks saved draft equality and publication state before/after the tests, rejects a known saved/published version mismatch, and reports absent version metadata as unknown. The user must verify the reference is the correct dedicated sandbox; this command does not publish or unpublish anything. Results cover only supplied status/body fixtures and do not certify all inputs or external effects.

Reproduce the local release checks with Node.js 22+, npm, and TypeScript 5.8.3 on PATH:

```sh
npm run proof
```

The output in `dist/proof` contains logs, native acceptance results, generated application, installed-package reproducibility checks and archive hash. Tests use real local HTTP sockets and a simulated n8n API; a real n8n runtime, live AI APIs and VS Code Extension Host remain separate release gates. See `docs/PROOF.md`.

### Offline compiler benchmark

From a source checkout, run `node scripts/benchmark-compiler.mjs`. The benchmark loads the six-node discount workflow once, warms up each operation 100 times and measures 1,000 calls per operation. It checks the SHA-256 hash of every compiled result outside the timed interval.

One run with compiler 0.0.2, Node v24.22.3, Linux 6.18.57 x64 and an Intel Xeon Platinum 8573C averaged 0.204 ms for analysis and 0.292 ms for compilation including analysis. The compiled output hash was `2c43c8ea3e04800d3cb89c3a98b5488331767e4f885b1eb6663da2d5c8fb3d4b`.

## Native graph and source synchronization (v0.3.0)

In a trusted local Git workspace, use `a8n integrate --stdin --yes` and supply requirements on stdin; add `--expand-query` for an extra model request containing the requirements only. A8N returns a typed preview, not an applied change. The declared v2 targets are function, nestjs-provider, express-handler, fastify-handler, hono-handler and next-handler. HTTP factories require a caller-supplied parser and manual registration.

The default VS Code composer automatically routes recognised external-action and state-store prompts in TypeScript projects to project-native integration across the technology catalog. React, Vue and Svelte have dedicated client targets; NestJS, Express, Fastify, Hono and Next.js have dedicated server targets. Other detected frameworks and libraries can use framework-neutral typed service functions when indexed contracts support the operation; this is not a dedicated adapter. Ambiguous client targets require a selection. It previews existing typed API and store calls rather than generating a standalone webhook or inventing a database. Use **Use my existing code** explicitly for other project-native requests. JavaScript ESM output can reuse existing exported objects, classes or JSDoc contracts without a TypeScript project configuration. Missing or unverified service contracts still block preview; JavaScript NestJS decorator/DI generation is not supported. No project files are changed until the reviewed preview is applied.

The sidebar opens the native graph for editing. Add or remove calls/guards, edit data ports, validate and review the file changes. For a previously applied integration, select Open applied native graph, which parses the tracked source and checks re-emission equivalence. Unsupported edits or conflicts are rejected. The CLI exposes `a8n integration source-graph --stdin` (JSON with file), `a8n integration graph-update --stdin` (graph JSON), and revision-checked update/rollback. Backups may contain source; keep them local.
