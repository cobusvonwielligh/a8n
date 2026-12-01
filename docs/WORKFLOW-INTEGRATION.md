# Context-aware workflow placement and application integration

Next-release design; not a claim of completed automatic wiring.

## Goal

A8N should create a new workflow in a repository-appropriate workflows directory, then propose and connect real application consumers and providers after the user's review. A single prompt drives the flow. Do not replace a previously selected workflow.

## Implemented first slice

- Read-only local placement candidates from bounded retrieved declaration paths and verified nearest package roots.
- Prefer existing workflows directories; otherwise recommend a package-root workflows directory. Verified existing source/feature directories can also be selected by candidate ID for a new literal `workflows` child. Ambiguous monorepo contexts require selection; do not create or modify anything during recommendation.
- CLI: `a8n workspace workflow-placement --stdin` (provide the requirements on stdin). Native planner receives the same candidate metadata.
- Unit tests cover root defaults, existing folders, monorepo isolation, occupied destinations, traversal, and symlinks.

## Next implementation stages

1. New vs revise intent and unique names. Use model structured output over an allowlisted set of folder IDs and indexed feature names. Offer a sensible default, show the exact paths and request selection only for ambiguity. Keep existing workflows in place and retain selection on failure/cancellation. Use stable human-readable names and exclusive writes.
2. Plan connections using existing symbol/dependency graph. Ask the model for structured binding and call-site operations, never arbitrary text edits. Find entry points, existing routes, dependency registration, UI handlers, stores and typed client APIs. Distinguish framework-specific capabilities from neutral functions. Support both native and standalone workflow artifacts; keep n8n sync metadata separate and preserve editable graph/source correspondence.
3. Preview the complete transaction: workflow definition or native plan, generated implementation, imports, registration, call sites and tests. Use AST-based edits and existing native transaction machinery; permit new validated workflow directories only as part of a reviewed transaction. Preserve comments, formatter and unrelated source. Verify typecheck, module resolution, client/server separation, no credentials, exact effect semantics, and no stale or duplicate wiring. Do not automatically execute side effects or publish to a remote n8n instance.
4. Present one approval in VS Code with evidence, proposed file paths, connection graph and readable diff. After approval, create folders and apply all changes transactionally; recheck source revisions, roll back on failure, leave previous selection and data intact. No hidden writes or overwrite of unrelated files. Expose rollback and an actionable missing-contract flow.
5. Acceptance: actual installed VSIX prompt-to-new-workflow and automatic wiring with real app execution (success, failure and recovery), React/Vue/Svelte and supported server adapters, typed neutral function fallback for other frameworks, JS standalone where supported, monorepo and fresh project, existing workflows, duplicate naming, symlinks, stale files, cancellation, failure rollback, Windows, no secrets. For any unsupported capability, disclose and block rather than fake completion. Require full exact-head CI before protected merge. Keep v0.4.3 release untouched.


## Reviewed create-only workflow transaction

The CLI accepts a JSON request containing `prompt`, a compiler-compatible `workflow`, and optionally a local placement `candidateId`. Run `a8n workspace workflow-create-preview --stdin` to review the destination and revision. If placement is ambiguous, select one returned candidate ID and preview again. Submit the same request plus its exact `revision` to `a8n workspace workflow-create-apply --stdin --yes`. A new name is derived from the workflow name with a bounded collision suffix. Existing filenames are checked case-insensitively on every platform so case variants do not collide when a repository moves between Linux, Windows and macOS. Independent concurrent case-variant writes on a case-sensitive filesystem remain outside the workspace lock; exact-name creation is exclusive. The previous selection and existing workflow bytes are preserved until the new artifact is successfully created and selected. Apply rejects stale plans and redirected paths. The creation path does not generate a workflow with AI or insert source call sites yet; those are separate next steps. Local workflow placement is not database creation.

## Candidate implementation update

Reviewed create-only workflow installation, native JS/TS integration and the local persistence scaffold transaction now exist. The composer can propose a local-only scaffold; explicit React/Vue/Svelte bindings can be included. The remaining critical milestone is safe modification of actual existing application call sites, with project-specific decoding/migration, transactional preview/apply/rollback and runtime proof. Synthetic browser fixtures do not establish that an unmodified legacy application is already wired.
