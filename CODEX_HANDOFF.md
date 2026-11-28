# A8Nexus — Codex Cloud handoff

## Goal
Build a complete local-first software synthesis tool: Agent → n8n → Nexus, bridging validated, editable workflows to deterministic, project-aware native TypeScript. A8N is the primary short name. Use the strongest available Codex coding model with Medium reasoning and eight isolated workstreams described in AGENTS.md. No ChatGPT co-author trailers. Use the user's configured Git identity, not fabricated authorship.

## Starting state
This snapshot includes the v0.0.2 release and post-release shared workspace, editor canvas, ten-role AI orchestration, and cooperative writer locking changes. Version is still 0.0.2; do not label this a stable 0.0.3 release. Latest local suite: 66 passing tests; extension and canvas syntax checks pass. New interaction paths need dedicated tests. Live n8n runtime, actual provider calls, real VS Code Extension Host and security audit remain outstanding. Read README, docs/ARCHITECTURE.md, docs/STATUS.md and AGENTS.md, inspect git status, then rerun the baseline.

## Priority vertical slice
1. Prompt in CLI or VS Code using a selected BYOK provider, show actionable progress and cancellation. Store only secret references; both interfaces use the same workspace/session and revision contracts.
2. Produce a compiler-compatible graph; show it in a real VS Code webview. Edit parameters, positions, nodes and connections with revision-checked updates and backups. Validate unsupported edits without destroying them. Add an explicit diff and undo path.
3. Push the draft to a dedicated n8n instance, open the actual visual editor, modify and save, pull the draft safely, compare/merge changes and verify the correct published revision. No automatic activation or production side effects.
4. Compile deterministic native TypeScript using explicit repository bindings. Show generated code, diagnostics and reviewable patch. Preserve developer-authored code.
5. Run independent acceptance fixtures and real n8n-versus-native differential tests. Verify observable HTTP behavior and side effects, not merely a successful compile. Preserve original fixtures in AI repair.

## Eight-agent integration
Create eight branches/worktrees from the imported baseline. Coordinate interfaces before edits, keep branch scope separate, run independent review, integrate with conflicts resolved explicitly, and open PRs for review. If subagents unavailable, use eight Codex tasks or sequential tracks; report what actually ran. Do not expand node support without version-specific conformance. Prefer a verified end-to-end slice over hundreds of unverified node adapters.

## Deliverables
- GitHub PRs and commit SHAs, no co-author trailer requested.
- Source plus reproducible npm/VSIX builds, CI logs, test counts, and real integration evidence.
- Large meaningful regression suite: boundary and malformed inputs; graph and revision races; merge conflicts; provider protocol failures; XSS/path/security checks; native runtime and real n8n differential tests; VS Code host and webview interactions.
- Clearly separate mock-tested, live-tested, untested and blocked functionality. Report blockers, failing tests, and remaining gaps honestly.
