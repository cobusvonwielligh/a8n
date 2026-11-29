# Capability evidence matrix

This is an inventory and evidence-accounting tool, not a certification of the
complete pipeline. It derives workflow node/version IDs from `capabilities`,
native IDs from `TARGETS`, adapter IDs from `adapterFrameworks`, and provider
IDs from `providerNames`. IDs are respectively `node:name@version`,
`native:name`, `adapter:name`, and `provider:name`. Every ID gets every evidence
kind; an irrelevant or untested cell is **absent**, not automatically passed.

## Reproduce

From a clean checkout with Node 22+, Git and the pinned dependencies:

```sh
npm ci
node scripts/capability-evidence.mjs > /tmp/a8n-evidence.json
node scripts/capability-evidence.mjs /tmp/evidence-input.json > /tmp/a8n-evidence.json
node --test test/capability-evidence.test.mjs
```

The first report contains only absent cells. The optional JSON input is
explicitly supplied evidence; no tests are discovered or executed by the
report. The CLI rejects a dirty working tree (including untracked files), an
unknown capability, duplicate cell, malformed record, or any record not tied
to the full exact current HEAD SHA. Store outputs outside the checkout.
Ignored files and external dependencies are not checked for modifications;
use a clean reproducible environment and review artifacts independently.

## Input schema, version 1

```json
{
  "version": 1,
  "records": [
    {
      "capability": "node:webhook@2",
      "kind": "unit-typecheck",
      "status": "passed",
      "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "source": "synthetic",
      "command": "synthetic test command",
      "artifact": "synthetic fixture"
    }
  ]
}
```

This example is synthetic and is not evidence that a test passed. Replace the
commit with the full lowercase SHA of the exact clean checkout. Each record
must have precisely these fields: a known capability ID, evidence kind, status,
commit, source (`real` or `synthetic`), reproducible command, and artifact
reference. Command and artifact are nonempty single-line strings; use
non-sensitive references, not credentials, response bodies, or traces.
Statuses are `passed`, `failed`, `skipped`, or `blocked`. Omitted cells are
`absent`. Synthetic passing records render as `synthetic`, never `passed`;
synthetic failures, skips, and blocks retain their status and source label.
Only one record per capability and kind is accepted. A stale record rejects the
whole report rather than silently dropping it.

Kinds are `unit-typecheck`, `local-http-fixture`, `real-framework-runtime`,
`browser-e2e`, and `authenticated-live-external`. Classify by what was actually
executed: local mock servers are not authenticated live providers or n8n;
framework stubs are not real framework runtime proof; simulated UI is not an
installed browser/extension-host E2E. Record each directly exercised capability
explicitly, not all capabilities touched indirectly by a test.

Records are **attestations**, not cryptographically verified results. The tool
validates structure and commit equality, not whether a command ran, an artifact
exists, its content, environment, or its attribution to that capability.
Review the command, logs, artifact, exact revision, and environment before
relying on a real passing entry. It makes no claims about currently unverified
live n8n, vendor accounts, installed VSIX, or real framework coverage.
No CI or release gate is configured by this workstream.
