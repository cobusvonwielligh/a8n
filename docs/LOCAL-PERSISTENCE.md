# Reviewed local browser persistence foundation

`emitLocalPersistence({language,namespace,collection})` produces a deterministic, typed IndexedDB-backed ordered record store. It is explicitly **local to a browser origin**, not a hosted database or shared server. The JavaScript output is an ESM module with a matching declaration emitted from the same TypeScript source. The caller supplies a record decoder and must choose a unique application namespace and collection. No credentials or network calls are generated.

Records use string IDs and JSON data. `load`, `save`, `remove`, and `replaceAll` use IndexedDB transactions; snapshots are updated and observers notified only after commit. Failed transactions preserve committed data. `replaceAll` is intentionally explicit for ordered retention/delete/undo scenarios. Other tabs must reload their snapshot; no cross-tab live synchronization is claimed. Storage availability depends on browser permissions, quota and origin. The browser may clear local data; use an actual reviewed backend for shared or durable server persistence.

This is a scaffold engine component, not automatic application integration. Planner selection, reviewable file creation, source call-site wiring, migration from existing localStorage, and user approval still need integration. The real BMI fork is not modified.
