# A8N — n8n editor bridge

## Editing contract

A8N's workflow bridge is a separate subsystem from compiler compatibility. The real n8n editor provides node placement, configuration panels, connections, expression editing, sticky notes, node search, manual testing and all other features available in the connected instance. A8N opens its workflow URL; it does not attempt to iframe or reimplement n8n. Changes must be saved in n8n before pulling.

Supported API calls: `GET /api/v1/workflows?limit=50`, `GET /api/v1/workflows/{id}`, `POST /api/v1/workflows`, `PUT /api/v1/workflows/{id}`. API key is in the `X-N8N-API-KEY` header. The API URL and editor URL are based on the same configured instance. Only a dedicated sandbox is appropriate. HTTPS or loopback HTTP; redirects disallowed for API calls. Current implementation does not publish, activate, execute, delete, or write credentials. Updates to active workflows are refused.

## Sync state

Each local file gets a `.a8nexus-sync.json` sidecar with instance URL, workflow ID, editor URL, local revision and remote revision. A content hash covers name, graph, settings, pinned and static data. Server metadata such as timestamps is excluded. Layout changes are considered edits. The state does not store API keys.

| Status | Meaning | Action |
|---|---|---|
| synced | Local and remote content hashes match | Build or edit |
| local-changed | Only local revision changed | Review and explicitly push |
| remote-changed | Only remote changed | Pull and recompile |
| conflict | Both changed | Inspect diff; take local or remote explicitly |
| diverged | Server-normalised content differs but neither has changed since sync | Pull server draft to reconcile |

The structural diff shows changed node IDs, names, and field names (not parameter values). `n8n snapshot` writes a remote draft to a new file; VS Code uses this with its native side-by-side diff. Temporary extension snapshots are removed on normal extension disposal, but may persist after a crash. It is not a full three-way merge. `keepLocal` backs up remote and resets the baseline, leaving local changes pending; it does not push. `takeRemote` backs up local before replacement. Backups may contain sensitive workflow data and are not intended for version control.

## Boundaries

- Arbitrary node configurations can be retained on import. Public API write payload contains name, nodes, connections, settings only; pinned/static data is preserved on pull and must be cleared before a push. Server-managed metadata, folder membership, tags, credentials, publication history, descriptions and grouping metadata are not a full-fidelity round-trip contract in v0.0.1.
- The compiler-compatible subset is not the limit of the editor. Unsupported drafts can be pulled and explicitly pushed, but cannot be compiled. This intentionally separates freedom of editing from guarantees about native output.
- The public API revision check is best-effort and not a verified atomic CAS. Do not save concurrently in n8n during a push. No auto-push on file save.
- Browser session and API key authentication are separate. The editor URL does not contain a credential. A URL may need to be adapted for reverse-proxy subpaths or remote setups; those are not tested.
- Native reference verification uses a user-selected published sandbox endpoint and must be tied to the local revision by the operator. Future work will capture the published revision, execution ID, trace and effects.

## Next editor improvements

A read-only canvas preview and native JSON diff are implemented. Native n8n editing remains authoritative. Next: semantic three-way merge, a per-workflow tree, status badges, clickable node-level diagnostics, save detection/pull notification, and execution trace review. Use official n8n MCP/SDK for richer execution and schema discovery after version negotiation. Avoid private API dependencies. Never silently auto-publish.
