# A8Nexus — engineering instructions

A8N is the everyday brand and CLI (`a8n`); A8Nexus is the title and npm package (`a8nexus`). Build AI → editable n8n workflow → tested, contextual, deterministic native code. Do not add ChatGPT co-author trailers. Use authenticated GitHub identity/configuration, not invented authorship. Public repo: cobusvonwielligh/a8n.

## Execution

Use eight isolated coding agents/worktrees if the environment supports delegation. Otherwise work through the same tracks and explicitly report that delegation was unavailable. Select the strongest available coding model at Medium reasoning effort when supported. Preserve existing implementations and tests; coordinate shared contracts before parallel edits. Do not force-push, publish packages, expose secrets, or use production n8n instances. Submit reviewable changes and evidence; no automatic main merges without successful checks.

| Branch | Responsibility |
| --- | --- |
| agent/compiler | Compiler, typed IR, registry, HTTP Request semantics, deterministic generation |
| agent/bridge | n8n public API, saved/published revisions, safe sync/merge, edit round trips |
| agent/intelligence | BYOK, bounded agent repair, provider selection, frozen fixtures, budgets/cancel |
| agent/cli | Smart terminal UX, prompts, sessions, shared workspace, diagnostics |
| agent/vscode | Editable canvas, inspector, prompt UI, graph, diffs, n8n editor launch |
| agent/context | Project contracts, service bindings, reviewable code patches |
| agent/verification | Live n8n conformance, property/fuzz tests, real HTTP, benchmarks |
| agent/release | CI, VSIX, npm, docs, integration and security review |

## Gates

Run `npm ci`, `npm test`, `npm run demo`, `npm run check:extension`, `node --check extensions/vscode/canvas.cjs`, `npm run proof` (TypeScript 5.8.3 required). Add tests for each change. Use independent expected values, not self-comparison; test invalid inputs, errors, concurrency, graph mutations, security, output determinism and real editor/runtime integration. Do not inflate test counts or claim live proof from mocks. Establish pinned real n8n reference tests and a real VS Code Extension Host smoke test before calling the complete pipeline verified. Use official documented n8n APIs, no arbitrary eval, no unsupported-node fallback. Never alter acceptance fixtures during repair without explicit user approval. Context bindings must be explicit, not inferred silently. Keep the graph editable, preserve backups and user source; use revision checks and safe patches. Do not log or commit keys, credentials, or sensitive traces. Document all unverified features in docs/STATUS.md.
