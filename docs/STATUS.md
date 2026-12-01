# A8N - Status and release gates

## Current release and development candidate

Source candidate version: **v0.5.4**. Check [Releases](https://github.com/cobusvonwielligh/a8n/releases) for publication status. The release umbrella is [PR #79](https://github.com/cobusvonwielligh/a8n/pull/79).

Release focus: [v0.5.0 release acceptance contract](RELEASE-0.5.0-SCOPE.md). The owner prioritizes a complete extension-first journey and bounded, fully verified capabilities over new feature breadth. PRs #95 and #96 are integrated. Baseline `217b0be4b63934ec0e951946bc89d1fdb545bf23` passed all nine jobs in [CI 46502251851](https://github.com/cobusvonwielligh/a8n/actions/runs/46502251851). This is exact-commit evidence, not release approval.

| Capability | Candidate contract | Boundary |
| --- | --- | --- |
| Standalone compilation | Restricted n8n graph to deterministic JS/TS | Documented node/version/expression subset; not general n8n parity |
| Standalone framework adapters | Express, Fastify, Hono, Next.js, React, Vue, Svelte | Client adapters require a caller-provided transport; host mounts server handlers |
| Native orchestration | Typed project services, native TS and checked JS/JSDoc; supported frontend/server targets and neutral functions | Requires indexed verified contracts; no invented endpoints, credentials or arbitrary component edits |
| Technology detection | Bounded package metadata and explicit selection | Detection is not dedicated framework emission |
| Local persistence | Reviewed IndexedDB store plus explicit React/Vue/Svelte bindings | Browser origin only; not a remote database; automatic call-site wiring and migration policy remain incomplete |
| Extension | Visual editing, resize, inline review and recovery, bounded recorded remote output | Local intermediate traces, full three-pane inspector, drag-and-drop and exhaustive theme/viewport verification remain open |
| AI | Optional configured provider, contextual planner and role-based review | No universal provider/model compatibility or guaranteed correctness |

**Evidence:** previous combined head `66201bd` passed both complete CI pipelines ([PR](https://github.com/cobusvonwielligh/a8n/actions/runs/46474256953), [push](https://github.com/cobusvonwielligh/a8n/actions/runs/46474240569)). Linux Node 24: 474 tests, 467 passed, 0 failed, 7 skipped. Vue/Svelte head `ba1587f` passed both pipelines ([PR](https://github.com/cobusvonwielligh/a8n/actions/runs/46474648430), [push](https://github.com/cobusvonwielligh/a8n/actions/runs/46474625840)); Linux Node 24: 472 tests, 465 passed, 0 failed, 7 skipped. These counts are separate suites, not additive unique tests. Combined integration and documentation changes require fresh exact-head verification. A successful job is not proof that optional gated tests ran; report skips and scope separately.

## v0.5.4 candidate additions

Responsive sidebar review, middle-button viewport panning, canvas-safe generated editor placement and repository-aware generated source tagging. Verification is pending for this candidate; prior CI reports are historical evidence.

## v0.5.3 candidate additions

- Theme-aware studio accents and compiler-observed local path replay were merged through PR #121 after its nine CI jobs passed. Local per-node payloads are not captured.
- PR #122 adds opt-in CLI partial planning (`--partial`, enabled in the extension): read-only missing-binding graphs, downstream dependency markers and independently typechecked straight-line prefix previews where available. Incomplete plans cannot be applied or executed.
- The exact original BMI source supports a separate reviewed browser monitor proposal alongside the existing persistence adapter. No general scheduler or arbitrary source wiring is implied.
- [Advanced showcases](../README.md#advanced-showcases) map the capability families to runnable fixtures. The latest combined candidate requires fresh verification; historical reports below do not prove the latest head.

## Remaining acceptance coverage

- Actual BMI app wiring, migration, reload, delete/undo and rollback; equivalent supported-target proof.
- Visual expressions with real sample data and compiler-backed validation.
- Complete advertised n8n-lite operation matrix and pinned differential proof.
- Inline AI setup, progress, cancellation, review and recovery in the installed VSIX.
- Catalog-backed three-pane inspector with data provenance and accessibility proof.

The integrated umbrella includes the bounded BMI source-wiring path and consolidated AI UX #98. At `bf778ce`, [CI 46560791117](https://github.com/cobusvonwielligh/a8n/actions/runs/46560791117) passed 9/9 jobs including installed remote-stop consent. The subsequent credential input-contract correction and version staging are newer than that evidence. The owner authorized publication and deferred further discretionary development/acceptance work; the existing release pipeline still requires successful main CI. General automatic source wiring and complete actual-app installed prompt/rollback coverage remain limited.

## Historical v0.3.0 release scope

See [the historical release contract](RELEASE-0.3.0.md). The sections below preserve historical development evidence; historical limitations are not necessarily current.

## Historical development snapshot

- Node.js 22+ compiler/CLI with bundled TypeScript 5.8.3; output is strict TypeScript and ESM JavaScript.
- Compiler-compatible node versions: Webhook 2, Edit Fields (Set) 3.4, If 2.2, Respond to Webhook 1.4, No Operation 1. Unconnected Sticky Note nodes are ignored for code emission but preserved in workflow source.
- One POST webhook, one item, tree-shaped control flow, no joins/fan-out/cycles, strict scalar mapping and one numeric/string/boolean condition per branch. Numeric arithmetic and property paths use an explicit restricted grammar; no `eval`.
- Valid JSON object body with correctly typed fields, finite numeric results, static response status. Arbitrary n8n coercion, null/missing values, exceptional HTTP responses and engine-specific errors are **not** equivalent by contract yet. The compiler rejects unsupported configurations, but equivalent behaviour of the accepted subset still needs live tests.
- Content-addressed generated artifacts and source mapping, protected from accidental overwrite; explicit context interface adapter.
- The public API bridge created and updated an inactive workflow on n8n 1.119.2 using an owner-issued key, detected an independent remote edit, pulled the change with a backup, and returned to synced status. A separate Chromium run saved a node move in the real n8n editor, and the CLI pulled the updated coordinates with a matching pre-edit backup. See the [browser round trip](../sandbox/README.md#browser-editor-round-trip). Offline tests cover adoption, conflict handling and merge.
- Six provider adapters and optional five- or ten-role model orchestration with cancellation, tested using provider doubles. A constrained Qwen2.5-0.5B single-role run completed locally via llama.cpp. Hosted providers and live multi-role generation still need coverage. Bounded repair after failed review or acceptance, frozen fixtures, optional user-supplied fixtures; invalid author/provider failures stop.
- CLI and VS Code share workflow selection, prompt history and provider profiles. A real VS Code 1.96.4 Extension Host exercised selection, node parameters, enable/disable, connection editing, drag, backup and undo. CI packages the VSIX, installs it into a fresh VS Code profile and runs the canvas smoke test.
- All five discount fixtures matched the generated native code and the real n8n 1.119.2 webhook on HTTP status and JSON body. The exact tested workflow and image digest are in the [reference report](../sandbox/discount-reference.json).

## Important missing functionality

1. Expand pinned n8n differential coverage to invalid inputs, runtime errors and additional node settings.
2. Full type-safe semantic IR, compiler AST emitter, operation registry, arrays, item linking, expressions and merge/loop semantics. Current code uses a restricted parsed expression AST and controlled text emission; it does not use the TypeScript AST emitter yet.
3. HTTP Request, databases, retries, credentials, persistent waits, sub-workflows and side-effect comparison. No external integration nodes are compiled yet.
4. Existing repository method bindings and sandbox contract mocks, framework-specific code generation, project-level test runner, patch review and integration. Current contextual adapter handles scalar interface mapping only.
5. Official MCP SDK server, streaming model calls, tool calling, token budgets, richer repair diagnostics and agent-authored test review. No MCP endpoint in v0.0.2.
6. Remote workspace support, Marketplace installation checks, and broader browser coverage for parameter and connection changes.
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
- Reproducible offline proof command; for the original v0.0.2 baseline.

### v0.1.1 development candidate

- HTTP, network, malformed JSON and timeout diagnostics; preserve cancellation and never automatically retry mutations.
- Safe VS Code recovery hints and revision-conflict refresh. CI must verify the new regression cases. Hosted provider failure coverage and exhaustive redaction remain unverified.

### v0.1.2 development candidate

- Offline starter onboarding, Node.js runtime checks, branded theme-aware studio and canvas, 256px Marketplace icon.
- CI packages the VSIX and captures screenshots from the installed extension. The manual release workflow promotes the exact successful CI build. Marketplace publication requires a registered publisher and an authorized publishing credential; it is not yet confirmed.

### v0.1.3 development candidate

- Studio design-system pass, compact corner mark, model profile label, searchable tools, canvas zoom and improved inspector.
- UI checks cover installed VS Code interactions. Full cross-platform and visual contrast verification remains outstanding until tested.

### v0.1.4

Marketplace package identifier updated to `a8nexus-dev.a8nexus-workflow-studio`. Publication and name acceptance must be verified by the Marketplace. The v0.1.3 UI and functionality are preserved.

### v0.1.5

Marketplace display name changed to A8N - Workflow-to-TypeScript Studio. Availability remains subject to Marketplace validation.

### v0.1.6 development candidate

Precision grid, aligned control geometry, orthogonal connectors and collapsible inspector. Publisher reports the Marketplace listing live; no change to its identifier or display name. Full CI verification is required for this update.

### v0.1.7 development candidate

Context selection, fixed-template framework handlers and guided AI setup. Live provider-account compatibility remains unverified. The activity feed shows actual stages, not token streaming or private model reasoning.

### v0.1.8 candidate

Includes first-prompt interaction and diagnostics, composer simplification, live graph connections, editable JSON syntax highlighting and project-local Prettier. Hosted account behavior remains unverified; all release claims require the integrated CI run.

### Execution console candidate

Local native execution and remote webhook trigger/history/inspect/stop are implemented. Remote endpoint compatibility is version-dependent; fixture tests do not prove a particular user's server supports cancellation.

### v0.1.9

Brand asset refresh only; retains the v0.1.8 execution console and compiler behavior. Verify the packaged VSIX through CI before publication.

### Context intelligence iteration: local evidence review

The composer can inspect its current prompt's retrieved repository evidence before submitting to a provider. This is a local index/retrieval call, not an AI request. Editing the prompt invalidates stale preview responses. Installed VS Code Playwright coverage checks the relevant service and method appear and no model request occurs. Pending combined CI verification. Context evidence is a preview of retrieval, not proof of eventual binding or delivery.

### Multi-file review compatibility

The extension host accepts the additive native preview files[] shape and falls back to version-1 single-file plans. It displays proposed file changes and opens review code/diffs. The engine remains responsible for transactional application, revision validation and backups; those features are not provided by this UI adapter. Saved n8n connection testing is separate from re-entering credentials. Pending combined CI.

### Combined v0.2.0 baseline

Includes Claude's baseline retrieval test correction unchanged and stacked UI changes. The installed extension smoke test now checks exact provider call counts at preview, discard, second preview and apply, with actionable failure labels. No semantic engine changes from later milestones are included in this baseline. Pending CI.

### Explicit test entrypoints

The npm test command now discovers *.test.mjs, *.test.cjs and *.test.js recursively under test/, excluding fixture applications and generated directories. Tests still explicitly load and compile fixtures. This prevents Node from treating NestJS application decorators and parameter properties as standalone tests and avoids platform-dependent shell globbing. Pending combined CI.

### Native integration: real-world validation (opt-in)

`A8N_REALWORLD=1 node --test test/native-realworld.test.mjs` fetches Sairyss/domain-driven-hexagon (MIT) at commit `5c2d15a7e2d69e83dfddf28468ee9f30e02c30de` into a temp directory and verifies the SHA. Nothing is vendored. The test is skipped in the default suite and is not in CI.

What the test does:
- Applies a hand-written plan that orchestrates two existing providers. `UserRepositoryPort` is bound through its DI token (`@Inject(USER_REPOSITORY)`), and `CreateUserService.execute` is a CQRS command handler. A presence guard registers a user only when `findOneByEmail` returns null.

Proven on a Windows host, Node 24.22.1:
- The repository typechecks with 0 diagnostics both before and after apply, using its own tsconfig (5 `paths` aliases).
- The new file is formatted by the repository's own Prettier 2.8.8 and `.prettierrc`.
- The `UserModule` diff is exactly two added lines: an import and a provider after `...mappers`. Nothing is removed or reprinted.
- The repository's own Jest 28.1.3 and ts-jest 28.0.8 passed 2 of 2 tests, both in a hand-written proof using the real Nest 9.4.3 container:
  - The workflow resolves from the **modified** `UserModule` and runs the real `CreateUserService` and `UserEntity.create`. Only the repository port and unrelated infrastructure are faked: `USER_REPOSITORY` is overridden, and `useMocker` stubs the rest, such as the database pool and the console.
  - An existing user is returned without creating a new one.
- Rollback leaves every tracked file byte-identical and leaves no generated files.

Not reproducible:
- The repository has no lockfile, and its declared peers conflict (slonik versus @slonik/migrator). `npm ci` is impossible, and plain `npm install` fails with ERESOLVE. The test installs with `npm install --legacy-peer-deps`, so dependency versions are resolved at run time; the test prints them.

General fixes found here, each covered by `test/native-ports.test.mjs` on a small fixture:
- Token-bound ports, with interface methods including inherited generic interfaces.
- Spread provider lists.
- `execute` no longer reserved.
- Presence-check guards with narrowing.
- `UNUSED_SERVICE` diagnostic.
- `tsconfig` `extends` confined to the project root.
- CRLF module files.
- `@Inject` in the fake runtime.

Still unverified:
- Index retrieval of `*.di-tokens.ts` files. These are excluded by the index's sensitive-path policy ('tokens'), so `planNative` cannot ground a token file through retrieval; only frozen plans reach them.
- Generated specs for conditional plans.
- Any second real-world repository.

### Native integration: real-runtime proof (opt-in) and crash recovery

Live-proven on a Windows dev host (Node 24.22.1) with `A8N_REAL_RUNTIME=1 node --test test/native-real-runtime.test.mjs`. The test needs network access for `npm ci` from committed lockfiles. It is skipped in the default `npm test` and is **not in CI**; adding it as a CI job is proposed for Codex.
- **NestJS** (`fixtures/native-nest-real`; @nestjs/common, core and testing 10.4.22, reflect-metadata 0.2.2, rxjs 7.8.2, jest 29.7.0, ts-jest 29.4.15, typescript 5.8.3):
  - The generated workflow, module edit and spec typecheck against the real Nest and Jest declarations.
  - Real Jest with ts-jest ran 3 tests in 2 suites and all passed: the generated `order.workflow.spec.ts`, plus a hand-written DI proof.
  - In the DI proof, `Test.createTestingModule({imports:[OrdersModule]})` resolves `OrderWorkflow` from the *modified* module. `execute()` runs the real `OrdersService` logic, with only the database and payment gateway faked, and returns the expected order. Without the provider, resolution fails.
  - Swapping two arguments in the workflow makes the generated spec fail under real Jest.
- **Express 4.22.3** (`fixtures/native-express-real`): the generated handler is compiled with real tsc. It serves real HTTP over TCP on an ephemeral port: 200 with the expected JSON, and 400 through `next(error)` for an invalid body.
- **Fastify 5.12.8** (`fixtures/native-fastify-real`): the compiled handler answers `app.inject`: 200 with the expected JSON, and 400 for an invalid body.
- Still unverified:
  - Vitest at runtime.
  - Prisma or any real database.
  - A full Nest HTTP application bootstrap (`NestFactory`).
  - Linux and macOS for the real-runtime test.

Crash recovery: `rollbackNative` recovers interrupted applies (`pending`) and interrupted undo (`rollback-incomplete`) file by file. Files edited after the crash are reported in `conflicts[]` and never touched. `statusNative().recovery` lists interrupted operations. The native lock records its pid and host, and a lock is cleared only when its holder is provably dead on the same host. This is tested by killing a child process at four stages. Power loss during an atomic rename itself relies on the filesystem's rename atomicity and is not tested.

### Native integration: synchronisation and graph view model

- Applied v2 integrations are recorded in `.a8n/integrations/<sha256(file)>.json` with the plan, revision and generated output, and no timestamps. `statusNative` reports each one as in-sync, user-edited, missing or stale-plan. Stale-plan detection re-runs checker binding and emission. `updateNative` performs a conservative line-based three-way update: overlapping or adjacent hunks conflict and block apply. It is not a semantic or AST merge.
- `planGraph` / `graphToPlan` map plans to an editable canvas graph and back. Round trips are property-tested on 300 seeded plans. Graph edits are re-validated by the checker. The VS Code canvas does not render this graph yet (Codex).
- Unverified: merges of real-world user edits beyond the tested cases, and concurrent external editors during update (detected only by before-hash checks).

### v0.2.3 Workflow Intelligence and v0.2.4 Production Intelligence (native integration)

- The repair loop re-retrieves context from source-free checker feedback through `retrieveProject(index, prompt, {feedback})`. It is still bounded to three attempts with one provider request each.
- Fake-run verification transpiles the deterministic emitter output with `ts.transpileModule`, replaces every import with an inert stub, and runs the result against hand-written fakes. The generated NestJS spec runs under a minimal hand-written Jest/@nestjs/testing runtime (`src/native-verify.mjs`), not under real Jest or Vitest.
- The `express-handler` and `fastify-handler` targets are verified on their own fixtures (`fixtures/native-express`, `fixtures/native-fastify`) with NodeNext `.js` specifiers. Express and Fastify are type-only stubs, and no real HTTP server is started. Request bodies are passed through an explicit `parse` function supplied by the caller. A8N never emits an unchecked cast.
- A frozen-provider end-to-end test covers prompt, retrieval, plan v2, repair, files[], forced post-apply failure, rollback, apply, typecheck, fake-run, spec, rollback, and a byte-identical restore of the whole tree.
- Unverified: real framework runtimes and test runners, network-backed services, and behaviour under real request validation.

### v0.2.2 Native Integration (Claude B, `agent/context-native`)

Implemented and tested offline: checker-based binding for v1 and v2 plans, the v2 `nestjs-provider` and `function` targets, `when` guards and escaped literals in the grammar, multi-file preview `files[]` with unified diffs, AST-positioned `@Module` registration, generated Jest/Vitest specs, revision-checked apply with backups in `.a8n/backups/<revision>/`, rollback after a post-apply typecheck failure, and `rollbackNative` and `discardNative`.

Unverified or limited:
- The default offline suite uses type-only stubs. Real Nest, Jest, Express and Fastify runs exist only in the opt-in real-runtime test above. Vitest and Prisma have not been run for real.
- Module reachability ignores dynamic modules (`forRoot()`), `forwardRef`, custom provider tokens and barrels re-exporting modules. Conservative results are surfaced as review items or diagnostics, never silently.
- Symlink refusal is tested only on hosts that permit symlink creation (CI Linux). It is skipped on Windows without the privilege.
- Concurrency control covers A8N writers through the `.a8n` lock only. External editors are detected only by before-hash checks.
- `.a8n/backups/` holds copies of user source. It is git-ignored in this repo, but users must keep it out of shared storage.
- Typecheck and spec success do not prove business semantics or real side effects.

### v0.2.1 Semantic Intelligence (index, symbol graph, retrieval): development candidate

- The project index (v4) uses an in-memory TypeScript program and checker to extract decorators, constructor DI parameters, typed method signatures, DTO class fields, `@Module` metadata and re-exports. It also records call/inject/type/module links, counted conventions and `suggestPlacement`. Cached records are revalidated as untrusted input. A dependency change re-extracts its dependents (Merkle keys over import SCCs).
- Retrieval is symbol-granular with DI closure, `explain` and optional `feedback` re-ranking. Numbers and weaknesses are in [CONTEXT-RESEARCH.md](CONTEXT-RESEARCH.md#v021-semantic-intelligence-index-symbol-graph-and-retrieval).
- **Unverified / limits:**
  - Types from `node_modules` are not resolved: they are printed by name and get no `typeFile`.
  - Only tsconfig `paths`/`baseUrl` are honoured; `extends`, `references` and other compiler options are ignored.
  - Diagnostic-code emphasis in `feedback` is not yet driven by the native planner's real repair loop. That wiring belongs to the Native Integration workstream.
  - The benchmark is small and self-authored, and paraphrase retrieval is weak.
  - The secret-name filter drops legitimate identifiers containing words such as `token`.
  - Performance is only sanity-bounded on synthetic files.
  - On Windows, 17 pre-existing tests outside this workstream fail at 508d554 (path-separator and process issues). Linux CI is the authority.
- **v0.2.4 additions:** JSDoc `doc` and decorator `route` evidence (effect unmeasured: the fixtures carry little JSDoc); optional `expandQuery` (unmeasured with a real model); a default-on synonym lexicon whose paraphrase gains are optimistic because the same author wrote the lexicon and the queries; Fastify held-out MRR is worse than the baseline. A one-file edit still rebuilds the whole in-memory program (about 1.25 s for 1200 files). Symlink cache-poisoning cases run only where the host permits symlinks (Linux CI).
- **Later additions:** May-impact incremental indexing (1200 files: warm 0.28 s, leaf edit 0.50 s; a leaf edit still rebuilds the checker). Declaration-aware secret filter (PascalCase type names may contain token/secret). File-level call edges. Router/hook/plugin evidence. `retrieveProjectExpanded` (model-first path tested only with a frozen double). The independent held-out headline is recall@5 0.796 vs baseline 0.644, mostly from the lexicon (0.676 without it).
- **Model-driven query expansion is unmeasured.** No local or hosted model was available on the development host. `expandQuery` and `retrieveProjectExpanded` are verified only for validation, caching, fallback and abort behaviour, using a frozen provider double. Their effect on retrieval quality has not been measured.
- **Real-world validation (opt-in, `A8N_REALWORLD=1 npm test` or `node --test test/context-realworld.test.mjs`, needs network).** Repository: Sairyss/domain-driven-hexagon (MIT), pinned at `5c2d15a7e2d69e83dfddf28468ee9f30e02c30de` and fetched into a temp dir; nothing is vendored. Measured on the Windows dev machine:
  - **Coverage:** 92 of 97 JS/TS files indexed. Excluded by path policy: `database.config.ts`, two `*.di-tokens.ts` files and two dot-files.
  - **Symbols:** 119 exported symbols, 68 of them classes.
  - **tsconfig:** five `paths` aliases. All 87 alias imports resolve; no file with alias imports is left without dependencies.
  - **Timings:** cold 0.5–0.8 s; warm in a fresh process 0.13–0.26 s; leaf edit 0.16–0.53 s with 1 file re-extracted.
  - **Type resolution:** constructor parameters have `typeFile` for 24 of 50; named parameters overall for 52 of 83. The rest are `node_modules` types, which are not resolved (known gap): `CommandBus`, `QueryBus`, `EventEmitter2`, `DatabasePool`, `ExecutionContext` and others. `UserModel`/`WalletModel` are zod-inferred types whose base comes from `node_modules`.
  - **Graph edges:** inject 21, call 93, module-provider 13, module-controller 4.
  - **Gaps found:**
    - The path policy excludes DI token files named `*.di-tokens.ts`, so `@Inject(USER_REPOSITORY)` tokens have no declaring file in the index.
    - The root tsconfig has no `extends`, so `extends` support (implemented, bounded to in-repo relative bases) is covered by a fixture test rather than this repo.
  - **Real-world retrieval** (16 coordinator labels; first run): recall@5 0.375 baseline, 0.667 new, 0.604 with lexicon off; MRR 0.553 / 0.705 / 0.692. After test-file damping, MRR for the new ranker is 0.715. 3 of 16 queries involve files that import an excluded `*.di-tokens.ts`.

### Native lifecycle interface

CLI now exposes status/update/rollback/discard on the engine's existing v2 integration API; VS Code adds tracked integration status and host-owned last-apply rollback receipt. Native generation participates in CLI cancellation. Version remains 0.2.0 pending release verification. No live service execution implied. Rollback receipt in the sidebar is session-local; CLI status and revision-based rollback remain available after restart.
