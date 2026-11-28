# A8N Studio design

A compact local-first studio that fits into VS Code rather than reproducing a separate desktop application.

| Workstream | Scope |
| --- | --- |
| Design system | Shared theme tokens, bundled icons, high contrast and reduced motion |
| Brand and layout | Corner mark, compact headings, filename truncation |
| Composer | Model profile shortcut, role selector, history and icon send action |
| Workflow tools | Compile/verify quick actions and searchable command groups |
| Canvas | Separate view controls, bounded zoom, fit and native workflow actions |
| Inspector | Grouped parameters, position, connections and readiness |
| Integration | Workspace model label and matching read-only preview |
| Verification | Installed VSIX regression tests, screenshot evidence, versioning |

These workstreams are sequential Git branches implemented in one session, not independent autonomous agents. No external web assets or runtime UI dependencies are introduced by the redesign. The palette uses VS Code theme variables; coral is an identity accent, not the sole indication of state. All actions have text or accessible names. Existing revision checks, backup semantics and acceptance fixtures are unchanged.

## Precision layout (v0.1.6)

Use 4px spacing increments, 16px icon cells, 32px minimum control heights and a 4px corner radius. Text follows 16px, 20px and 24px line-height tiers. Primary actions use the coral brand palette, with native high-contrast overrides. Graph connectors are orthogonal, with stored node positions unchanged. Installed-extension checks measure real DOM geometry, test inspector collapse and confirm right-angle path commands. Exact pixel positions vary by platform font metrics, theme and zoom.

## Munsell green branding (v0.1.8)

The canonical brand color is `#00A877`. Primary buttons use dark foreground text for contrast; light themes use a deeper green for small accent icons. The Marketplace icon and in-webview mark share the green identity. VS Code controls activity bar glyph tint, so its monochrome SVG remains theme-compatible. Semantic graph and JSON syntax colors remain distinct. RGB activity retains multiple hues, anchored by Munsell green.

### Ribbon brand and curved graph

The primary is #00A877 and the secondary is #006047. The A8N ribbon has no crossbar or central dot, using a clean gradient crossover. Graph cards use rounded corners, semantic vector icons and continuous Bézier paths; node position and edge updates are retained during drag.

## Final ribbon artwork (v0.1.9)

See [Brand identity](BRAND.md). The Marketplace raster uses the approved image-derived artwork; the embedded webviews use an original vector adaptation with the same ribbon silhouette and layered light strand. The activity bar uses a monochrome adaptation for native theme tinting.
