# Reviewed local browser persistence foundation

`emitLocalPersistence({language,namespace,collection})` produces a deterministic, typed IndexedDB-backed ordered record store. It is explicitly **local to a browser origin**, not a hosted database or shared server. The JavaScript output is an ESM module with a matching declaration emitted from the same TypeScript source. The caller supplies a record decoder and must choose a unique application namespace and collection. No credentials or network calls are generated.

Records use string IDs and JSON data. `load`, `save`, `remove`, and `replaceAll` use IndexedDB transactions; snapshots are updated and observers notified only after commit. Failed transactions preserve committed data. `replaceAll` is intentionally explicit for ordered retention/delete/undo scenarios. Other tabs must reload their snapshot; no cross-tab live synchronization is claimed. Storage availability depends on browser permissions, quota and origin. The browser may clear local data; use an actual reviewed backend for shared or durable server persistence.

The candidate supports reviewed scaffold creation, composer proposals and explicit framework bindings as described below. Source call-site wiring and selection of the application's actual legacy migration policy remain outstanding. The real BMI fork is not modified.


## Review and apply the scaffold

The CLI now supports a deterministic create-only installation beside an existing, indexed source file. Example request for a TypeScript application:

```json
{"version":1,"kind":"indexeddb","anchor":"src/types.ts","language":"typescript","namespace":"bmi-calculator","collection":"entries"}
```

Supply this JSON to `a8n integration persistence-preview --stdin`. Inspect generated code, paths, explicit local-only semantics, and project typecheck. To apply, send `{"plan": <same plan>, "revision": "<reviewed revision>"}` to `a8n integration persistence-apply --stdin --yes`. The ordinary integration rollback command accepts the same revision. Existing files, selected workflow and existing data are not overwritten. JavaScript creates an ESM module plus its declaration; TypeScript creates a single TS module. The CLI also backs the reviewed composer flow described below. It is not yet the complete single-prompt source-wiring feature.

Scaffold anchors must be in an existing Git project and included in the live, non-ignored source index. No fallback directory traversal or implicit Git initialization is performed for user projects. Tests initialize isolated Git repositories to exercise this same boundary.

### Composer proposals

The native integration CLI enables an opt-in planner response for browser-local persistence when a frontend database request cannot be represented using existing contracts. The model may propose only the bounded scaffold schema with an anchor from retrieved context. Explicit hosted, backend or named database requests cannot use this route. The extension shows local-only semantics and an Install local scaffold action with review, discard and rollback. It retains the original prompt after installation because source wiring and data migration are not yet complete. Existing native plans remain unchanged; no automatic replacement of remote persistence occurs.

### Migration and optimistic concurrency

`initialize(records)` imports validated legacy records only when no IndexedDB snapshot has ever been committed. Both an existing populated snapshot and a committed empty snapshot take precedence over legacy data. The caller should leave the original legacy data untouched until an explicitly reviewed migration policy is selected. `replaceIfUnchanged(expected, records)` compares the normalized ordered JSON snapshot with the committed database value and atomically replaces it only on equality. A conflict rejects without publishing a new snapshot; reload, inspect and retry rather than silently overwriting another tab's data. These primitives enable retention and delete/undo integration, but do not edit application call sites themselves. Browser proof covers competing instances, no legacy resurrection, failed comparison and recovery in generated TS and JS.

### React binding (explicit scaffold option)

Set `binding: "react"` in a persistence scaffold request for a detected React project. The same transaction adds a generated `useLocalRecords` hook alongside the database/store module (plus declarations for JavaScript). The caller provides a stable validated domain decoder and legacy reader, and uses `records`, `status`, `error`, `replace` and `reload` to connect UI controls. The hook does not render uncommitted mutations, gates competing actions, preserves the last successful snapshot on failure and reloads after conflicts. It does not automatically modify existing components or remove legacy records. React 16.8+ hook APIs are used; browser tests exercise real React 19 StrictMode and IndexedDB in both output languages, including a synthetic seven-record retention/delete/undo UI. This is not yet proof of the original CRA 3.1.1 application or its legacy compiler.

### Vue and Svelte bindings

The optional scaffold `binding` accepts `react`, `vue`, or `svelte` when the selected framework is detected. Vue uses `shallowRef` and mount/unmount lifecycle; Svelte uses the standard subscribable-store contract with explicit `start`/`dispose` in the component lifecycle. Both share a fixed controller template with commit-before-render snapshots, observer isolation, explicit reload, and an expected-snapshot argument that rejects stale callbacks. Construction does not access IndexedDB until mounted. All new files enter the same reviewed transaction. No existing component or legacy storage is modified. The planner may propose a binding only matching the selected frontend. The real-browser matrix exercises Vue 3 and Svelte 5 in generated TS and JS. React remains the separate existing hook; no claim of Angular, Solid or automatic source edits is made.

## Optional verified legacy localStorage reader (development candidate)

For a TypeScript React scaffold, the explicit optional request field `legacy: { "file": "src/types.ts", "symbol": "BmiEntry", "key": "data" }` selects an indexed exported scalar record interface/type and an existing localStorage key. It adds `a8n-<collection>-legacy.ts` beside the anchor to the same reviewed create-only transaction. The helper exports `decodeLocalRecord` and `readLegacyRecords`. It derives all required string, finite number and boolean fields from the actual TypeScript checker, including inherited fields; unsupported optional, nested, generic, indexed or union shapes are rejected rather than guessed. Missing keys yield an empty collection; corrupt JSON, invalid records, duplicate IDs, excessive size/count and storage failures throw. Original storage is never written or removed, and extra JSON fields are retained. The helper is not invoked by scaffolding and does not wire application call sites. Existing snapshot initialization behavior, actual migration, and delete/undo integration still require separate runtime acceptance.

## Opt-in reviewed React history wiring (experimental candidate)

With the optional legacy reader, `wiring: { "component": "App", "state": "state", "undoKey": "lastState" }` explicitly selects a TSX component and its record tuple. A bounded AST operation accepts only the verified localStorage initializer/effect/replacement/delete/undo pattern. It preserves the existing business calculations and chart logic, and previews the component edit together with generated files. Record and undo snapshots are persisted as one envelope through the existing compare-and-replace transaction; original legacy keys are read-only. This changes the database snapshot format and rejects unexpected existing records rather than overwriting them. Unsupported source shapes fail closed. Full installed BMI app, form failure behavior, lazy migration integration and original compiler proof remain release gates; this candidate is not a general-purpose React refactor.
