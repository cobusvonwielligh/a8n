# A8Nexus — engineering instructions

A8N is the everyday brand and CLI (`a8n`); A8Nexus is the main title and npm package (`a8nexus`). Build AI → editable n8n workflow → tested, context-aware, deterministic native code. Do not add ChatGPT co-author trailers. Use the configured Git identity; do not invent authorship.

## Eight engineering pillars

Each pillar has an owner and a worktree. Schedule the work in waves within the available concurrency and report how many agents actually ran. Respect the requested model and reasoning settings.

| Pillar | Branch | Responsibility |
| --- | --- | --- |
| Compiler | `agent/compiler` | Typed IR, node capabilities, HTTP Request semantics and deterministic native output |
| n8n Bridge | `agent/bridge` | Public API, draft and published revisions, synchronization, merge and editor round trips |
| Intelligence | `agent/intelligence` | Provider contracts, BYOK, bounded repair, frozen fixtures, budgets and cancellation |
| CLI | `agent/cli` | Terminal commands, prompts, shared workspace, sessions and diagnostics |
| VS Code | `agent/vscode` | Editable canvas, inspector, prompts, diffs and n8n editor launch |
| Context | `agent/context` | Repository contracts, service bindings and reviewable generated patches |
| Verification | `agent/verification` | End-to-end integration from prompt to edited workflow to validated native code, live n8n conformance, property tests and benchmarks |
| Release | `agent/release` | CI, reproducible npm and VSIX builds, release documentation and security review of secrets, generated code execution and workspace writes |

The source archive from the preceding development session must be imported before implementation. Do not replace the existing code with a new scaffold. Run the baseline, then extend it. As of handoff, local baseline has 66 passing tests; live n8n, paid model calls and real VS Code Extension Host tests remain outstanding.

Require npm test, demo compilation, strict TypeScript checking, extension syntax and host testing, live reference workflow tests and reproducibility checks. Distinguish mock evidence from live evidence. Preserve user workflow edits and backups, enforce revision checks, avoid arbitrary eval, keep secrets out of Git and do not silently change acceptance fixtures. No publishing, production side effects, force-push or unreviewed destructive changes. Submit reviewable PRs and exact test evidence.
