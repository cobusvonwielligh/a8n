# A8Nexus — Architecture

## Product invariants

1. Workflow editor and native compiler are distinct. Editing can remain unrestricted; compiling must fail closed.
2. The local n8n draft JSON is the source of truth for v0.0.1; imported remote drafts become local source only through explicit sync. Production files are derived artifacts. Later, a typed semantic graph can become an authoring frontend if lossless import/export is demonstrated.
3. AI is optional after synthesis. The compiler accepts no model response or tool execution at build time.
4. The reference sandbox and native output are separate execution environments. A native acceptance result is not live equivalence.
5. Context bindings are explicit compiler inputs. No inferred imports, unchecked type assertions or automatic repository edits.

## Architecture

```text
Human / model provider / future external agent
                 |
          CLI or VS Code
                 |
        n8n workflow JSON <----------> n8n public API <--> real n8n canvas
                 |                         |
       version-specific checks         sync sidecar
                 |
          structured graph IR
                 |
        deterministic source emitter <----- explicit context contract
                 |
         TypeScript / ESM JavaScript
                 |
        native acceptance + optional reference HTTP comparison
```

## Five engineering workstreams

These are ownership boundaries, not a claim that five independent coding agents were executed in this chat.

| Workstream | Owns | This milestone | Next milestone |
|---|---|---|---|
| 01 Compiler | `compiler`, `expressions`, `context-contract` | Four node types, strict grammar, deterministic source and mappings | Extract node registry; typed IR; scalar/cardinality schema; AST emitter |
| 02 Workflow bridge | `bridge`, `sync`, `sandbox` | Public API, adopt, revision checks, structural diff, backups | Real instance conformance, optimistic concurrency, version history, live editor round-trip |
| 03 Agent intelligence | `providers`, `team` | Six provider adapters and five-role synthesis gate | Tool calling, compact graph DSL, bounded repairs, model budgets, MCP SDK |
| 04 Developer experience | `bin`, `extensions/vscode`, `scripts` | Interactive command shell, VS Code dashboard, graph preview, native diff editor | Provider profiles, cancellation and diagnostics |
| 05 Verification and release | `test`, `examples`, `.github`, `docs` | Offline tests, reproducibility, strict typecheck, staging | Docker integration, fuzz/property tests, VS Code Extension Host tests, benchmarks |

## Five-role product mode

The five roles are model invocations with separately scoped prompts. The SDK accepts a provider override per role. Planning and fixture authoring run concurrently without seeing candidate code. Synthesis creates a validated draft; two reviewers inspect it concurrently. The compiler executes the generated JavaScript against fixtures and requires both review approvals. All role outputs are untrusted data. No role can execute external commands or write a file directly. Failure blocks candidate installation; no hidden fallback generates arbitrary source code.

## ADRs

- ADR-001: Keep implementation ESM JavaScript with JSDoc-compatible APIs in the prototype, to run on Node 22 without dependencies. Generated artifacts are strict TypeScript and ESM JavaScript. Introduce a typed source build when the IR stabilizes.
- ADR-002: Use official public n8n API, not private editor REST endpoints or embedded authenticated iframes. Launch the existing editor externally to preserve the complete native UX.
- ADR-003: Do not redistribute n8n node implementations; prefer independently written semantic rules and conformance fixtures. No workflow interpreter in output.
- ADR-004: Use version-specific compatibility checks and reject unsupported configuration. A note on the canvas is allowed without changing emitted code.
- ADR-005: Use explicit context contract mappings; allow no arbitrary source execution in compiler.
- ADR-006: Store model keys in environment or editor SecretStorage, not project JSON. Keep repository scan metadata-only until granular context approval is implemented.
