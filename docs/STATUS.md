# A8N — Status and release gates

## Implemented (v0.0.2)

- Zero npm runtime dependencies. Node.js 22+ compiler/CLI; output is strict TypeScript and ESM JavaScript.
- Compiler-compatible node versions: Webhook 2, Edit Fields (Set) 3.4, If 2.2, Respond to Webhook 1.4. Unconnected Sticky Note nodes are ignored for code emission but preserved in workflow source.
- One POST webhook, one item, tree-shaped control flow, no joins/fan-out/cycles, strict scalar mapping and one numeric/string condition per branch. Numeric arithmetic and property paths use an explicit restricted grammar; no `eval`.
- Valid JSON object body with correctly typed fields, finite numeric results, static response status. Arbitrary n8n coercion, null/missing values, exceptional HTTP responses and engine-specific errors are **not** equivalent by contract yet. The compiler rejects unsupported configurations, but equivalent behaviour of the accepted subset still needs live tests.
- Content-addressed generated artifacts and source mapping, protected from accidental overwrite; explicit context interface adapter.
- Public API bridge, mock-tested list/create/get/update/adopt/pull/diff/conflict flows. No publish or execute action in bridge.
- Six provider adapters and five-role model orchestration, mock-tested. No live provider test. Bounded repair after failed review or acceptance, frozen fixtures, optional user-supplied fixtures; invalid author/provider failures stop.
- CLI shell and VS Code sidebar, read-only graph preview and native JSON diff; syntax checked and staged. No Extension Host/Marketplace validation yet.
- Native fixture acceptance and optional live reference comparison (HTTP status and JSON body only).

## Important missing functionality

1. Real n8n validation against a pinned version, differential tests for valid and invalid input, runtime error normalisation, and exact node semantics. Test pinning, settings and public API schemas. Docker is not available in the build environment.
2. Full type-safe semantic IR, compiler AST emitter, operation registry, arrays, item linking, expressions and merge/loop semantics. Current code uses a restricted parsed expression AST and controlled text emission; it does not use the TypeScript AST emitter yet.
3. HTTP Request, databases, retries, credentials, persistent waits, sub-workflows and side-effect comparison. No external integration nodes are compiled yet.
4. Existing repository method bindings and sandbox contract mocks, framework-specific code generation, project-level test runner, patch review and integration. Current contextual adapter handles scalar interface mapping only.
5. Official MCP SDK server, streaming model calls, tool calling, provider profiles, token budgets, cancellation, streaming, richer repair diagnostics and agent-authored test review. No MCP endpoint in v0.0.2.
6. Interactive graph editing integration, automatic save notification, remote workspace support, provider profile UI, VSIX/Extension Host tests. Currently opens the full browser editor.
7. Security hardening, public API race/atomicity, source/redaction policy, credential isolation, sandbox network controls, license and trademark review. User-provided data may contain secrets; review before transmitting to a model or storing backups.
8. Benchmark A8N vs direct AI coding with the same model, tools, task budget, hidden tests and supported-task denominator. No comparative performance result claimed.

## Suggested release sequence

- 0.0.2: real n8n integration tests and API compatibility; validate browser editor round-trip with server-normalized payloads.
- 0.1: compiler registry, more scalar/collection operations, context binding to project functions, reproducible builds with CI.
- 0.2: real tool-based agent loop with MCP, per-role provider configuration, request budgets and independent tests.
- 0.3: robust VS Code editor workflow, three-way merge and trace panel, tested extension packaging.
- 1.0: stable semantic support contract, security/license review, comparative benchmark and deployment docs.


### v0.0.2 changes

- Static scalar expression checks, Math.round, bounded parser complexity and corrected unary minus semantics.
- Conservative three-way merge, common-base snapshots and backups; CLI and VS Code controls. Competing array/node order edits require human reconciliation.
- Standalone Node HTTP target; actual subprocess and socket tests, plus 2,001 threshold oracle checks. Adapter error statuses are not n8n equivalence claims.
- Linked reference verification checks stable saved revision and available publication version IDs. Execution history metadata retrieval; not per-node trace payloads.
- Reproducible offline proof command; actual n8n/AI/VS Code runtime checks still outstanding.
