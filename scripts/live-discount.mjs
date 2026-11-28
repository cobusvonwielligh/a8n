// Run with Node 22+ and Docker. Uses a disposable n8n database and a loopback webhook.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { buildFile, verifyFile } from '../src/project.mjs';

const image = 'n8nio/n8n:1.119.2@sha256:f4fa73d4c9672803f989d59bf02ae9cf5333045ea02c9058e3a5653bfe56654b';
const workflow = new URL('../examples/discount/workflow.json', import.meta.url);
const fixtures = new URL('../examples/discount/fixtures.json', import.meta.url);
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
const scratch = await mkdtemp(join(tmpdir(), 'a8n-live-'));
const id = 'a8nDiscountProof';
const editedFixtures = new URL('../examples/discount/fixtures-threshold-1500.json', import.meta.url);
const localCli = process.env.A8N_N8N_BINARY;

async function verifyRevision(draft, cases, directory) {
  await mkdir(directory);
  let container, child;
  let origin, checkActivation, cleanup;
  const input = join(directory, 'discount.json');
  const webhook = draft.nodes.find(node => node.type === 'n8n-nodes-base.webhook');
  await writeFile(input, JSON.stringify({ ...draft, id, active: false }));
  try {
    if (localCli) {
      const port = process.env.A8N_N8N_PORT || '15987';
      const env = { ...process.env, N8N_PORT: port, N8N_LISTEN_ADDRESS: '127.0.0.1',
        N8N_USER_FOLDER: directory, N8N_DIAGNOSTICS_ENABLED: 'false', N8N_VERSION_NOTIFICATIONS_ENABLED: 'false',
        N8N_TEMPLATES_ENABLED: 'false' };
      const cli = (...args) => execFileSync(localCli, args, { env, encoding: 'utf8' }).trim();
      assert.equal(cli('--version'), '1.119.2');
      cli('import:workflow', '--input=' + input);
      cli('update:workflow', '--id=' + id, '--active=true');
      child = spawn(localCli, ['start'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
      const stopped = new Promise(resolve => child.once('close', resolve));
      cleanup = async () => { child.kill('SIGTERM'); await stopped; };
      let logs = '';
      for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { logs = (logs + chunk).slice(-16000); });
      origin = 'http://127.0.0.1:' + port;
      checkActivation = () => {
        if (child.exitCode !== null || child.signalCode) throw new Error('n8n exited: ' + logs);
        return logs;
      };
    } else {
      await chmod(input, 0o644); // The image runs as the unprivileged node user.
      container = docker('create', '--name', 'a8n-live-' + randomUUID(), '-p', '127.0.0.1::5678',
        '-e', 'N8N_DIAGNOSTICS_ENABLED=false', '-e', 'N8N_VERSION_NOTIFICATIONS_ENABLED=false',
        '-e', 'N8N_TEMPLATES_ENABLED=false', '--entrypoint', '/bin/sh', image, '-ec',
        'n8n import:workflow --input=/tmp/discount.json && n8n update:workflow --id="$1" --active=true && exec n8n start',
        'a8n-live', id);
      docker('cp', input, container + ':/tmp/discount.json');
      docker('start', container);
      const port = docker('inspect', '-f', '{{(index (index .NetworkSettings.Ports "5678/tcp") 0).HostPort}}', container);
      origin = 'http://127.0.0.1:' + port;
      checkActivation = () => {
        if (docker('inspect', '-f', '{{.State.Running}}', container) !== 'true') throw new Error(docker('logs', container));
        return docker('logs', container);
      };
    }
    const deadline = Date.now() + 180000;
    while (true) {
      const logs = checkActivation();
      if (logs.includes('Activated workflow "' + draft.name + '" (ID: ' + id + ')')) {
        const ready = await fetch(origin + '/healthz/readiness', { signal: AbortSignal.timeout(1500) })
          .then(async response => { await response.text(); return response.ok; })
          .catch(() => false);
        if (ready) break;
      }
      if (Date.now() >= deadline) throw new Error('n8n startup timed out: ' + logs);
      await delay(500);
    }
    const report = await verifyFile(input, cases, { referenceUrl: origin + '/webhook/' + webhook.parameters.path });
    assert.ok(report.passed, JSON.stringify(report));
    const output = join(directory, 'generated');
    await buildFile(input, output, { preset: 'http' });
    const { createWorkflowServer } = await import(pathToFileURL(join(output, 'server.mjs')));
    const server = createWorkflowServer();
    try {
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const nativeUrl = 'http://127.0.0.1:' + server.address().port + '/' + webhook.parameters.path;
      const overHttp = await verifyFile(input, cases, { referenceUrl: nativeUrl });
      assert.ok(overHttp.passed, JSON.stringify(overHttp));
      const expected = JSON.parse(await readFile(cases, 'utf8'));
      for (const [index, result] of report.results.entries()) {
        assert.equal(result.name, expected[index].name);
        assert.equal(result.name, overHttp.results[index].name);
        result.input = expected[index].body;
        result.expected = expected[index].expected;
        result.nativeHttp = overHttp.results[index].reference;
        assert.deepEqual(result.nativeHttp, result.reference);
      }
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
    return report;
  } finally {
    if (cleanup) await cleanup();
    if (container) docker('rm', '-f', '-v', container);
  }
}

try {
  const draft = JSON.parse(await readFile(workflow, 'utf8'));
  const before = await verifyRevision(draft, fixtures, join(scratch, 'before'));
  const condition = draft.nodes.find(node => node.type === 'n8n-nodes-base.if').parameters.conditions.conditions[0];
  assert.equal(condition.rightValue, 1000);
  condition.rightValue = 1500;
  const after = await verifyRevision(draft, editedFixtures, join(scratch, 'after'));
  assert.notEqual(before.workflowHash, after.workflowHash);
  for (const runtime of ['native', 'reference']) {
    const witness = report => report.results.find(result => result.name === '1000')[runtime];
    assert.notDeepEqual(witness(before), witness(after));
  }
  console.log(JSON.stringify({ passed: true, before, after, referenceProvenance: localCli
    ? { executableVersion: '1.119.2' } : { image } }, null, 2));
} finally {
  await rm(scratch, { recursive: true, force: true });
}
