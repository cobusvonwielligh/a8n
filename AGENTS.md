# A8Nexus — engineering instructions

A8N is the everyday brand and CLI (`a8n`); A8Nexus is the title and npm package (`a8nexus`). Build AI → editable n8n workflow → tested, contextual, deterministic native code. Do not add ChatGPT co-author trailers. Use authenticated GitHub identity/configuration, not invented authorship. Public repo: cobusvonwielligh/a8n.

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

Preserve existing implementations and tests. Coordinate shared contracts before parallel edits. Submit reviewable changes with test evidence. Avoid force-pushes, package publication, secret exposure and production side effects.

## Gates

Run `npm ci`, `npm test`, `npm run demo`, `npm run check:extension`, `node --check extensions/vscode/canvas.cjs`, `npm run proof` (TypeScript 5.8.3 required). Add tests for each change. Use independent expected values, not self-comparison; test invalid inputs, errors, concurrency, graph mutations, security, output determinism and real editor/runtime integration. Do not inflate test counts or claim live proof from mocks. Establish pinned real n8n reference tests and a real VS Code Extension Host smoke test before calling the complete pipeline verified. Use official documented n8n APIs, no arbitrary eval, no unsupported-node fallback. Never alter acceptance fixtures during repair without explicit user approval. Context bindings must be explicit, not inferred silently. Keep the graph editable, preserve backups and user source; use revision checks and safe patches. Do not log or commit keys, credentials, or sensitive traces. Document all unverified features in docs/STATUS.md.
