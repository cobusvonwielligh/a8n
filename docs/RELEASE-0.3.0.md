# A8N v0.3.0 — release contract

This consolidates all six development milestones into one release. A green earlier revision is not evidence for a newer commit. Publish only after the exact main commit passes the complete CI workflow.

| Milestone | Scope |
| --- | --- |
| 0.2.0 | Context evidence, typed integration, editable graph, stability |
| 0.2.1 | Checker-based index, incremental invalidation, ranked symbol and dependency retrieval, diagnostic repair |
| 0.2.2 | NestJS/token DI, plain functions, Express, Fastify, Hono and Next route factories; explicit validation, multi-file lifecycle |
| 0.2.3 | No Operation, strict scalar boolean and composite conditions, safe numeric expressions, n8n differential tests |
| 0.2.4 | Bounded five/ten-role orchestration and live-model retrieval evaluation |
| 0.3.0 | Typed plan/graph conversion and tracked-source AST import, revision-checked update and rollback |

## Required release gates

- Linux Node 22 and 24: full tests, strict TypeScript builds, extension staging, proof and package verification.
- Windows Node 22 and 24: full tests, proof, formatting and path regressions.
- Installed VSIX in pinned VS Code: actual editor lifecycle, graph editing, review/apply/rollback and byte-identical output across Node versions.
- Pinned n8n: acceptance fixtures for numeric, boolean, identity and composite condition workflows.
- Real Nest DI/Jest, Express HTTP and Fastify injection against generated integration code.
- Live local inference: pinned llama.cpp and Qwen2.5-0.5B-Instruct, SHA256 verification, independent held-out retrieval labels, report actual results (including regressions) and fallback counts. This is constrained retrieval, not a claim about hosted models or multi-role live synthesis.
- Package/extension/compiler versions aligned; immutable release assets and SHA256SUMS from the verified main CI run.

## Supported limits

The n8n compiler is a strict single-request, single-item tree subset; no arbitrary code, loops, joins, database/network effects or credentials. Conditions use 1–16 strict typed scalar checks; numeric operations reject nonfinite values. Native project services are real bindings but business correctness and side effects depend on the caller. Hono and Next factories have typed/fake runtime coverage; complete deployments are not asserted. Source import is limited to representable changes in tracked generated orchestration, not arbitrary application code; graph edits can add or remove supported steps. External editor races are addressed by revision/hash checks, not by exclusive OS locks. Model-generated fixtures and typechecks are not independent proof of requirements correctness. No external hosted model credentials are required by CI.

## Release procedure

Review the consolidated release PR and its CI evidence. Merge only a fully verified candidate. The existing Release A8N workflow verifies main-commit provenance and publishes the tested archive and VSIX. Marketplace publication is separately opt-in via the existing trusted publishing environment. No new release version is implied by this document.
