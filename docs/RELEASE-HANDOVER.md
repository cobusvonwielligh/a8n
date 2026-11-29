# A8N 0.4.0 release handover

## Owner's direction

Finish stability and ease of use before feature expansion. Make the UI approachable for non-developers: clear primary actions, smart local defaults, meaningful results, advanced controls on demand. Preserve the green brand and Marketplace identity. The owner has requested a handover to Copilot to wrap up and make the release. This is a **candidate**, not a declaration that v0.4.0 is released or ready.

## Single cumulative candidate

The release branch `refine/release-v0.4.0` descends from `refine/smart-setup` at `bc9cc8741ccae0adfd40f7dcfb44bbd4a4a76f46`, which contains the combined candidate and cumulative UI work. It targets main, currently `cecbf05001829c3ac299cc9e2f4a22e919a16c37` (published v0.3.0). Verify the current main head before integration. Do not blindly merge older branches or replace entire files with older snapshots.

| Work | Source |
| --- | --- |
| Core compiler, native target selection, project conventions, frontend factories | #38 |
| Combined test candidate (includes #42/#46/#47/#52/#53/#54) | #55 |
| Plain-language sidebar, reduced motion and recovery | #64 |
| Configuration-free starter | #69 |
| Canvas sample forms, readable results, advanced disclosure | #70 |
| Recommended setup and final input recovery fix | #71 |

## Evidence and remaining gates

- #55 at `0f8a4b8`: push [46266736142](https://github.com/cobusvonwielligh/a8n/actions/runs/46266736142) and PR [46266741929](https://github.com/cobusvonwielligh/a8n/actions/runs/46266741929) both 9/9.
- #69 at `2c92541`: [46268694595](https://github.com/cobusvonwielligh/a8n/actions/runs/46268694595) and [46268699933](https://github.com/cobusvonwielligh/a8n/actions/runs/46268699933) both success.
- #70 at `89e9755`: [46269756947](https://github.com/cobusvonwielligh/a8n/actions/runs/46269756947) and [46269761288](https://github.com/cobusvonwielligh/a8n/actions/runs/46269761288) both success. [Installed canvas evidence](https://github.com/cobusvonwielligh/a8n/actions/runs/46269756947/artifacts/15313517785).
- #71 at `833f1c2`: push [46269912283](https://github.com/cobusvonwielligh/a8n/actions/runs/46269912283) 9/9, PR [46269916624](https://github.com/cobusvonwielligh/a8n/actions/runs/46269916624) 8/9; canvas measured a collapsed coordinate field. Fix `bc9cc87` opens it before measuring and tests invalid numeric input → malformed JSON → valid nested JSON → successful execution; also clears stale results on input changes. [Fix CI](https://github.com/cobusvonwielligh/a8n/actions/runs/46271344706) pending when handed over.
- All evidence is exact-commit only. Previous green runs are not proof of a newer SHA. Candidate must have fresh green push and PR CI, with all nine expected jobs (including installed canvas and real backend runtime), no missing/skipped mandatory jobs, before release. A green pipeline is not proof of every possible repository or provider.

## Copilot wrap-up checklist

1. Take ownership of this release candidate and coordinate with existing workstreams. Freeze speculative additions. Resolve exact-head failures; do not weaken assertions, skip failing tests, or bypass branch protection. Inspect screenshots and browser traces. Check first-time local execution, recommended and custom setup, invalid input recovery, results, keyboard controls, narrow and high-contrast layouts, and apply/rollback. Check workspace default input is not inferred for arbitrary workflows.
2. Review pending PRs #59 (compiler readability) and #63 (evidence manifest). They are not in this candidate. Incorporate only reviewed, tested diffs that do not regress the already verified behavior; otherwise defer. #48 is held for incorrect output-based overload selection, #61 for multiline HTTP wrapping and overly broad reverse-source normalization. Do not merge them as-is. #40 and #62 had no implementation at handover; treat them as follow-up unless essential for release. Do not promise absent features. UI issues #65–#68 are outstanding design/verification tasks; portions of #65/#66 are covered by #69–#71. No independent Copilot sessions were confirmed for those four issues. Finish material UX blockers in scoped diffs, not a broad redesign.
3. Run `npm ci`, `npm test`, `npm run demo`, `npm run typecheck:demo`, `npm run check:extension`, `npm run proof` and full GitHub CI on the exact candidate. Verify CLI/VSIX versions, package/lock consistency, install into a fresh temporary workspace, and use the actual packaged extension. Retain screenshots, source hashes, browser trace, strict typecheck and real framework evidence. Review test reports and any optional skips. Hosted AI tests use local protocol fixtures; n8n reference uses a real pinned sandbox, but authenticated public API proof needs an explicitly authorized disposable instance and owner-issued key. Do not use production credentials or claim unrun proof. Ensure release notes and README match implemented support, and document remaining limitations.
4. Release preparation: proposed next version is 0.4.0 (new features, no change to the published 0.3.0). CLI package.json, root lockfile and extension package.json are staged consistently; both changelogs have candidate notes. Adjust notes for any final changes. Confirm v0.4.0 tag and Marketplace version do not already exist. Keep publisher `a8nexus-dev`, extension name `a8nexus-workflow-studio` and display name unchanged. Review the release workflow and package artifacts before merging. Main's existing release workflow can publish after successful main CI, so do not merge until all release gates and required owner/branch-protection approvals are satisfied.
5. After the reviewed candidate is merged through normal protected process, verify successful main push CI on the exact merged SHA and let the existing release workflow publish the verified artifacts. Check GitHub release tag target, SHA256SUMS, npm tarball/VSIX version and artifacts. Publish Marketplace only through the existing authorized trusted-publishing environment; if required, use the release workflow dispatch with the verified main CI run ID and publish_marketplace option. Do not change repo security settings, circumvent approvals, overwrite v0.3.0 or replace an existing published release. Verify Marketplace outcome; report actual failures honestly.
6. Return a final handover report: final SHA, CI run links, counts, artifact links, release and Marketplace URLs (only if actually published), any skipped or blocked proof, and deferred PRs/issues. Do not claim perfection, simulated user studies, or 100% external coverage.

## Coordination

Existing Copilot PRs remain open for provenance. The owner wants one release candidate, not indefinite parallel feature accumulation. No automatic merging by the refinement automation while Copilot owns release wrap-up. Retain all previous human changes and use exact expected SHAs for edits.
