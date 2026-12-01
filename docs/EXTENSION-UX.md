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
