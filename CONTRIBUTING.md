# Contributing to A8N

A8N is an extension-first workflow studio. Start with [installation](docs/INSTALL.md), [architecture](docs/ARCHITECTURE.md), [capability status](docs/STATUS.md), and [verification](docs/PROOF.md). Use Node.js 22+ and a trusted local workspace. Run `npm ci` and `npm test`; use `npm run proof` for the offline release proof. See the verification guide for actual VSIX and n8n reference testing.

## Engineering review loop

1. Implement a bounded change with explicit acceptance criteria. Preserve existing user files, configuration, and unrelated behavior.
2. Critique the initial implementation: identify unsupported assumptions, unclear terminology, missing failure paths, invalid input, concurrency, security/privacy, compatibility, accessibility, and test blind spots. Inspect actual source and observed results; distinguish severity and evidence from hypotheses.
3. Refine the implementation based on the critique. Add meaningful regression cases, not only markup assertions. Verify success, rejection, recovery and cancellation where relevant. Explain remaining limitations rather than asserting perfection.
4. Review the diff and documentation together. Confirm public UI labels, examples, capability names, framework/language matrix, prerequisites and release notes against the current code. Keep published and unreleased contracts separate.
5. Record exact-head CI, test counts including skips, and real installed-extension evidence. Resolve blockers before merging; rerun the combined candidate.

## Terminology

- **Workflow definition:** editable graph and parameters. **Native workflow:** generated JS/TS orchestration. **Framework adapter:** explicit framework-specific entry point. **Repository context:** bounded indexed declarations and metadata; detection alone is not adapter support.
- **Preview:** proposed changes without application writes. **Apply:** explicitly approved revision-checked transaction. **Rollback:** guarded restoration of reviewed originals. **Execution output:** observed runtime result, not a generated estimate. **Local persistence:** browser-origin IndexedDB, not a hosted database.
- **Supported:** defined semantics with reproducible evidence. **Candidate:** implemented but unreleased. **Planned:** not yet implemented. **Verified:** name the exact scope and evidence.

## Release gates

- Working extension onboarding, prompt, generation, review, execution and recovery; no hidden writes or unexpected side effects.
- Compiler rejection of unsupported graph semantics; test JS/TS parity and pinned n8n differential behavior for accepted configurations.
- Existing-app integration must preserve unrelated files and behavior; prove actual success/failure/recovery before advertising automatic wiring.
- Theme, viewport, accessibility and keyboard review with actual installed VSIX screenshots. Do not pass a mockup off as a screenshot.
- Review license compatibility (A8N is MIT; n8n is separately licensed), dependency provenance, credentials, logging and data-sharing disclosure. Use original assets and implementations.
- Update README, extension README, status, changelog and relevant usage/architecture/proof documentation. Keep commands copy-pasteable and terminology consistent. Never invent adoption numbers, benchmarks, features or test results.

Include a clear reproduction, version, expected/actual behavior, and sanitized logs or screenshots for bug reports. Do not post credentials or private project source.
