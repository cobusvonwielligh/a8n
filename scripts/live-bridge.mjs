// Exercise the CLI against a dedicated loopback n8n instance with an owner-issued API key.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const url = new URL(process.env.N8N_URL);
assert(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Use a dedicated loopback sandbox');
assert(process.env.N8N_API_KEY, 'Set N8N_API_KEY for the sandbox');
const scratch = await mkdtemp(join(tmpdir(), 'a8n-live-bridge-'));
const file = join(scratch, 'workflow.json');
const cli = fileURLToPath(new URL('../bin/a8nexus.mjs', import.meta.url));
function run(action, ...args) {
  return JSON.parse(execFileSync(process.execPath, [cli, 'n8n', action, file, ...args], { encoding: 'utf8' }));
}
async function request(method, id, payload) {
  const response = await fetch(new URL('/api/v1/workflows/' + encodeURIComponent(id), url), {
    method, redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { 'X-N8N-API-KEY': process.env.N8N_API_KEY, 'Content-Type': 'application/json' },
    body: payload && JSON.stringify(payload),
  });
  assert(response.ok, method + ' workflow returned HTTP ' + response.status);
  return response.json();
}
let id;
try {
  const draft = JSON.parse(await readFile(new URL('../examples/discount/workflow.json', import.meta.url)));
  draft.name = 'A8N bridge proof ' + randomUUID();
  await writeFile(file, JSON.stringify(draft));
  id = run('push', '--yes').id;
  assert(id);
  const created = await request('GET', id);
  assert.equal(created.name, draft.name);
  assert.equal(created.active, false);
  draft.name += ' updated';
  await writeFile(file, JSON.stringify(draft));
  run('push', '--yes');
  const remote = await request('GET', id);
  assert.equal(remote.name, draft.name);
  const position = [785, 296];
  remote.nodes[0].position = position;
  await request('PUT', id, {
    name: remote.name, nodes: remote.nodes, connections: remote.connections, settings: remote.settings,
  });
  assert.equal(run('status').status, 'remote-changed');
  const pull = run('pull');
  const pulled = JSON.parse(await readFile(file));
  assert.deepEqual(pulled.nodes[0].position, position);
  assert.deepEqual(JSON.parse(await readFile(pull.backup)).nodes[0].position, draft.nodes[0].position);
  assert.equal(run('status').status, 'synced');
} finally {
  try { if (id) await request('DELETE', id); }
  finally { await rm(scratch, { recursive: true, force: true }); }
}
console.log('PASS authenticated CLI create, update, remote position edit via public API, pull, backup, synced status and cleanup');
