# Extension-first experience

A8N is primarily an interactive VS Code product, not a CLI with a graphical wrapper. The CLI and deterministic engine provide verified contracts, but all ordinary creation, editing, testing, review and recovery should work in the extension.

## Interaction references

- VS Code Copilot: affected-file list, diff review, explicit keep/undo patterns (https://code.visualstudio.com/docs/agents/run/review-code-edits).
- n8n: input data mapping and parameter expressions (https://docs.n8n.io/data/data-mapping/data-mapping-ui/).
- Retool: block execution and inspection (https://docs.retool.com/workflows/guides/blocks/).

Implement original A8N components inspired by these interaction patterns; do not copy proprietary assets or source. Keep the Munsell green accent and VS Code theme tokens, accessible keyboard controls, reduced-motion and contrast support. No artificial progress or simulated results.

## Delivered in this candidate

Inline file review within the sidebar: bounded, local-only preview snapshots, per-file selection, real diff statistics where available, highlighted hunk lines, stable selection during progress refresh, explicit excerpt warnings, full-code review, apply/discard and rollback remain unchanged. Browser regression asserts that review is visible without writing files. No untrusted markup or editable patch text is accepted from the webview.

## Next acceptance gates

- Inline AI conversation and consequential questions, no A8N-owned modal interruptions during normal composition.
- Three-pane input / properties / output inspector with genuine execution data and editable mapping/conditions.
- Native and standalone graph parity, accessible resizing, zoom, minimap and keyboard navigation.
- Repository-aware framework and language controls, review source and workflow changes together.
- VSIX smoke tests and visual screenshot evidence at narrow and wide viewports in dark/light/high-contrast themes. Never release on unit tests alone.
