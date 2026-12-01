# Extension-first experience

A8N is primarily an interactive VS Code product, not a CLI with a graphical wrapper. The CLI and deterministic engine provide verified contracts, but all ordinary creation, editing, testing, review and recovery should work in the extension.

## Interaction references

- VS Code Copilot: affected-file list, diff review, explicit keep/undo patterns (https://code.visualstudio.com/docs/agents/run/review-code-edits).
- n8n: input data mapping and parameter expressions (https://docs.n8n.io/data/data-mapping/data-mapping-ui/).
- Retool: block execution and inspection (https://docs.retool.com/workflows/guides/blocks/).

Implement original A8N components inspired by these interaction patterns; do not copy proprietary assets or source. Keep the Munsell green accent and VS Code theme tokens, accessible keyboard controls, reduced-motion and contrast support. No artificial progress or simulated results.

## Delivered in this candidate

Inline file review within the sidebar: bounded, local-only preview snapshots, per-file selection, real diff statistics where available, highlighted hunk lines, stable selection during progress refresh, explicit excerpt warnings, full-code review, apply/discard and rollback remain unchanged. Browser regression asserts that review is visible without writing files. No untrusted markup or editable patch text is accepted from the webview.

The **More actions** heading and **Filter workspace tools** search remain visible without opening a parent disclosure. Individual tool groups still support keyboard expansion. Filtering opens matching groups and temporarily hides unrelated groups; clearing the query restores the preceding expansion state. The installed-VSIX smoke test checks these interactions, not only markup.

## Next acceptance gates

- Inline AI conversation and consequential questions, no A8N-owned modal interruptions during normal composition.
- Three-pane input / properties / output inspector with genuine execution data and editable mapping/conditions.
- Native and standalone graph parity, accessible resizing, zoom, minimap and keyboard navigation.
- Repository-aware framework and language controls, review source and workflow changes together.
- VSIX smoke tests and visual screenshot evidence at narrow and wide viewports in dark/light/high-contrast themes. Never release on unit tests alone.

## Current inspector scope

The canvas exposes Input and Output panels alongside editable parameters. Webhook sample data and incoming connection metadata are labelled separately from execution data. A selected remote execution can expose bounded last-attempt node output. Local runs currently expose only the final workflow response; do not present fabricated intermediate traces. A complete three-pane layout and real field mapping remain acceptance gates.

For release, collect actual installed-VSIX screenshots, include accessible control names and keyboard paths, inspect focus/overflow in narrow and wide panes, and distinguish tested interactions from visual mockups. A passing syntax test is not a screenshot review.

### Historical execution provenance

Remote execution history is associated with the linked workflow, but node-name matching does not verify the historical run's graph revision against the current local draft. Label remote output accordingly. Ignore asynchronous inspection results after a selection or local revision change; clear old execution markers and details when the graph revision changes. Never treat historical output as a current node execution proof.

### Expression preview (development candidate)

Existing typed Set mappings and If operands expose Fixed value / Expression controls, a picker for scalar fields in the user-supplied webhook sample and a local preview using the compiler's restricted expression grammar. The sample is explicitly hypothetical `{body: sample}` rather than recorded intermediate input. No workflow is run or saved by preview; invalid/missing fields and nonfinite results are reported. The explicit switch from a nonliteral expression to Fixed value initializes the operand to the selected type's default; Apply parameters remains a separate step. Advanced JSON preserves unsupported parameters. Full per-node data mapping, arbitrary sample context, and installed browser acceptance remain outstanding until CI evidence is reviewed.

### Inline AI activity

Generation, native planning and provider-test progress use the A8N sidebar activity panel rather than VS Code notification progress. The host binds cancellation to the current run ID and active webview; the CLI retains its cooperative cancellation protocol. Provider-test consent and provider/key setup are addressed by the inline setup changes below; full popup-free acceptance is not yet complete. Installed-VSIX regression assertions cover progress notification absence, cancel and retry, and unchanged workflow bytes after cancellation. Passing results must be recorded against the candidate SHA before acceptance.

### Inline setup and credentials

The existing recommended/custom setup flow, AI provider/model and key choices, n8n URL/key configuration, and explicit provider-test consent use an A8N sidebar question panel. The host validates one active question ID and choice ID, rejects stale views, clears secret input on submission/close, and stores entered keys only through the existing VS Code SecretStorage paths. Cancelling or hiding the sidebar dismisses an outstanding question. File selection, adoption and sidebar command approvals are addressed below; canvas-specific confirmations are addressed below; their installed verification remains an acceptance gate. The installed smoke now exercises recommended and customized setup, cancellation and invalid-input recovery without the native Quick Pick. Exact-head proof remains required.

### Workspace file selection and command confirmations

Local workflow and acceptance-fixture selection now browse one workspace folder at a time in the inline question panel, with bounded pages and a workspace-relative path alternative. The host resolves and rechecks paths, rejects external traversal and existing adoption destinations, and does not read file contents for listing. Remote adoption uses inline workflow choice and new local destination. Palette prompts, push/merge/conflict approvals and ordinary sidebar completion/errors also use A8N feedback. Applied native integration selection also uses bounded inline pages. Canvas build recovery and execution-stop confirmation now use the canvas's own inline question panel. Approval remains explicit; build recovery rechecks the selected workflow before reserving a new directory. The remote stop engine still verifies ownership and running/waiting status before requesting cancellation. The installed smoke now exercises a real generated-artifact conflict, cancellation without writes, approved new-folder compilation with runtime output, and an authenticated loopback n8n stop after explicit consent (no stop on cancel). Both require passing exact-head browser results before acceptance. Installed browser regression covers nested selection, traversal rejection, cancellation and restoration of the previous workflow; CI proof is still required.

Canvas confirmation focus is captured before its initiating button is disabled, then restored on completion or cancellation. While a remote-stop decision is pending, the run target, execution selection and code generation controls cannot initiate conflicting work. The installed smoke also asserts Escape cancellation, restored focus, and absence of visible native dialog boxes. These browser assertions are pending exact-head installed-VSIX execution.

An approval arriving after its webview is hidden is cancelled even if the visibility event has not yet been processed. Replacement webviews retire pending questions rather than replaying credentials or approval. Choice IDs retain the original candidate ordering; detached sidebar choice buttons cannot answer a newer question. Regression tests cover hidden-view consent, view replacement and candidate-list mutation.

Native integration graph now reuses the standalone graph's bounded pointer/keyboard splitter and saved width state, independently scrolling graph/inspector on wide layouts and stacking them on narrow layouts. Neither renderer changes node selection or graph content during resizing. Installed smoke requires keyboard and real pointer resizing for both canvases, selection retention, narrow stacking and no document overflow, and width restoration after widening. Evidence images are collected at both sizes; exact-head CI must execute these assertions. This does not yet establish full three-pane properties or native graph design parity.

Installed VSIX CI 46527466152 passed all eight non-canvas jobs but failed the generation success-message assertion: the generic command completion message replaced the specific workflow-updated feedback. The host now returns after reporting generation success and emits generic completion only if no specific result exists. The installed regression retains its original assertion and checks the idle result too. Exact-head installed acceptance remains required.

CI 46545576403 passed all eight non-canvas jobs but its installed smoke hit an obsolete outer More actions disclosure selector in the merged PR snapshot. The candidate now preserves the umbrella's permanently visible More actions section, keyboard/search assertions, and individually expandable tool groups. Nested-file browsing and n8n credential smoke no longer attempt to toggle an outer disclosure. The generation success assertion remains unchanged. The next exact-head installed test must establish both paths.


### Consolidated AI UX candidate

Inline setup, activity, canvas consent and the provider credential boundary are reviewed together. At the prior candidate eee6413, eight non-canvas jobs passed but remote stop actionability failed in a 220 × 684 webview; the button was enabled and outside the viewport. The next candidate explicitly activates the Run editor and compacts the execution layout at widths up to 320 px; the installed test restores the workbench foreground after independent browser proof and retains actual click, cancel/no-write and approved exact-once assertions. This is a proposed correction, not verified acceptance. The credential boundary rejects known configured values in model content, including bounded JSON escaping, and filters contaminated cached and fresh replies; it does not discover arbitrary secrets or erase existing provider-side data. Both changes require exact combined checks.


The subsequent 6072b50 CI again passed eight jobs and failed remote-stop scrolling. Compact controls alone did not resolve the inactive 220-pixel webview. All three graph panel creation paths now share bounded existing-editor-group placement: only a single-group layout requests Beside; an existing second group is reused without closing user tabs. The installed smoke asserts group count does not grow on Run, while retaining the real click and exact-once consent assertions. Pending exact-head validation.
