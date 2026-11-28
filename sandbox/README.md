# Dedicated n8n sandbox

Use a separately installed n8n instance or the experimental Compose recipe in this directory. Set `A8N_N8N_IMAGE` to an explicitly reviewed and pinned image tag or digest. From the repository root run `docker compose -f sandbox/compose.yaml up -d`, complete the local owner setup, and create an API key using n8n's UI. Set `N8N_URL=http://localhost:5678` and `N8N_API_KEY` securely in your environment. The recipe binds the host port to loopback, but it does not restrict outbound network access or securely isolate arbitrary workflow execution. Do not use real credentials or production connections. The Compose recipe is untested. No n8n license or binaries are bundled.

## Discount webhook conformance

Run `node scripts/live-discount.mjs` with Node 22+ and Docker. The script tests two revisions of the discount example in fresh n8n 1.119.2 containers. It raises the threshold from 1000 to 1500 and checks five frozen cases per revision against the compiled function, the generated HTTP server and the live n8n webhook. It prints the image digest, workflow hash and per-fixture results as JSON, exits unsuccessfully on a mismatch, and removes the disposable container on completion. It requires no n8n credentials.

The recorded [discount reference run](discount-reference.json) used the Linux amd64 image layers directly after Docker exhausted its layer storage. GitHub Actions independently ran the container launcher end to end and retained its JSON report.

## Authenticated workflow round trip

On a dedicated loopback n8n instance, complete owner setup and create an API key with workflow create, read, update and delete scopes. With `N8N_URL` and `N8N_API_KEY` set in the environment, run `node scripts/live-bridge.mjs`. It creates a uniquely named inactive workflow through the CLI, pushes a local rename, changes a node position through the public API, pulls that change and checks the local backup and sync status. It deletes its test workflow on exit.

This check passed against n8n 1.119.2 on Linux amd64 using the unpacked image identified in the discount reference report. The sandbox owner created the key through the same authenticated requests used by n8n's settings UI. The remote position edit exercises the public API independently of a browser-editor save.

## Browser editor round trip

A separate Chromium/Playwright run opened the linked inactive workflow in the n8n 1.119.2 editor with a signed-in disposable owner. Dragging **Eligible for discount** and clicking **Save** produced an editor PATCH response with HTTP 200. The CLI then reported `remote-changed`. After `n8n pull`, the node position had changed from `[240, 0]` to `[320, 80]`, the local backup matched the pre-edit document, and `n8n status` reported `synced`.

To repeat, push a disposable copy of the discount workflow, open its linked editor URL, drag the node, save it and run the CLI status and pull commands against that copy. Check the coordinates by node ID because the canvas snaps positions to its grid.
