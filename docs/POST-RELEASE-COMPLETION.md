# Post-v0.4.0 agent completion candidate

Base: published main 2e08e8b0faa071ef1963170c576a96cea9aae387. The v0.4.0 release and Marketplace remain unchanged.

- #59: carry forward the reviewed scalar compiler readability patch and regression tests.
- #63: carry forward the capability inventory and evidence attestation tool, with strict primitive SHA validation and canonical entrypoint resolution. Evidence records are not independently verified certification.
- #48: retain argument-only overload selection. Reject ambiguous, generic and rest overloads; never resolve identical parameter types by desired return/downstream output. Verify actual emitted TypeScript and the negative call-signature regression.
- #61: deferred pending safe direct-return emission through all HTTP wrappers and narrowly scoped source recovery.
- #40 and #62: no implementation at the last inspection; monorepo boundary and first-run installed CLI work still outstanding.
- Existing #38/#55 and the previously incorporated #42/#46/#47/#52/#53/#54/#64/#69/#70/#71 are represented in released main. Do not merge those old snapshots again. The old React locator failure was corrected in the release.

Require all current-head CI jobs, including real installed VSIX/browser proof, Windows/Linux and native framework runtime, before further integration. No automatic merge or version bump. Retain actual evidence, do not claim authenticated provider/n8n proof without credentials.
