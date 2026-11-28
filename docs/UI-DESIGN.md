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
