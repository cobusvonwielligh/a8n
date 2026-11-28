# A8Nexus — engineering instructions

A8N is the everyday brand and CLI (`a8n`); A8Nexus is the main title and npm package (`a8nexus`). Build AI → editable n8n workflow → tested, context-aware, deterministic native code. Do not add ChatGPT co-author trailers. Use the configured Git identity; do not invent authorship.

Use ten engineering agents, each in an isolated worktree. When concurrency is limited, run the assignments in waves and report the actual concurrency. Select the strongest available coding model with Medium reasoning if supported.

| Branch | Scope |
|---|---|
| agent/compiler | Typed IR, capability registry, HTTP Request semantics, deterministic native output |
| agent/bridge | Real n8n public API, safe synchronization and editor round trips |
| agent/intelligence | BYOK, provider contracts, bounded repair, cancellation and frozen tests |
| agent/cli | Smart CLI, prompt and session UX, shared workspace |
| agent/vscode | Editable workflow canvas, node inspector, prompts, diffs and editor integration |
| agent/context | Repository contracts, service bindings and safe patches |
| agent/verification | Live n8n differential tests, property tests, real HTTP and benchmarks |
| agent/release | CI, reproducible npm and VSIX builds, release documentation |
| agent/security | Review BYOK secret handling, generated code execution and workspace file writes |
| agent/integration | Coordinate shared contracts and exercise the full prompt → edited workflow → validated native code path |

The source archive from the preceding development session must be imported before implementation. Do not replace the existing code with a new scaffold. Run the baseline, then extend it. As of handoff, local baseline has 66 passing tests; live n8n, paid model calls and real VS Code Extension Host tests remain outstanding.

Require npm test, demo compilation, strict TypeScript checking, extension syntax and host testing, live reference workflow tests and reproducibility checks. Distinguish mock evidence from live evidence. Preserve user workflow edits and backups, enforce revision checks, avoid arbitrary eval, keep secrets out of Git and do not silently change acceptance fixtures. No publishing, production side effects, force-push or unreviewed destructive changes. Submit reviewable PRs and exact test evidence.
