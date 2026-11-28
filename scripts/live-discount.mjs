// Run with Node 22+ and Docker. Uses a disposable n8n database and a loopback webhook.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { verifyFile } from '../src/project.mjs';

const image = 'n8nio/n8n:1.119.2@sha256:f4fa73d4c9672803f989d59bf02ae9cf5333045ea02c9058e3a5653bfe56654b';
const workflow = new URL('../examples/discount/workflow.json', import.meta.url);
const fixtures = new URL('../examples/discount/fixtures.json', import.meta.url);
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
const scratch = await mkdtemp(join(tmpdir(), 'a8n-live-'));
const id = 'a8nDiscountProof';
let container;

try {
  const draft = JSON.parse(await readFile(workflow, 'utf8'));
  const webhook = draft.nodes.find(node => node.type === 'n8n-nodes-base.webhook');
  const input = join(scratch, 'discount.json');
  await writeFile(input, JSON.stringify({ ...draft, id, active: false }));
  await chmod(input, 0o644); // The image runs as the unprivileged node user.
  container = docker('create', '--name', 'a8n-live-' + randomUUID(), '-p', '127.0.0.1::5678',
    '-e', 'N8N_DIAGNOSTICS_ENABLED=false', '-e', 'N8N_VERSION_NOTIFICATIONS_ENABLED=false',
    '-e', 'N8N_TEMPLATES_ENABLED=false', '--entrypoint', '/bin/sh', image, '-ec',
    'n8n import:workflow --input=/tmp/discount.json && n8n update:workflow --id="$1" --active=true && exec n8n start',
    'a8n-live', id);
  docker('cp', input, container + ':/tmp/discount.json');
  docker('start', container);
  const port = docker('inspect', '-f', '{{(index (index .NetworkSettings.Ports "5678/tcp") 0).HostPort}}', container);
  const origin = 'http://127.0.0.1:' + port;
  const deadline = Date.now() + 180000;
  while (true) {
    const response = await fetch(origin + '/healthz/readiness', { signal: AbortSignal.timeout(1500) }).catch(() => null);
    // n8n can report readiness before it registers active webhooks.
    if (response?.ok && docker('logs', container).includes('Activated workflow "' + draft.name + '" (ID: ' + id + ')')) break;
    if (Date.now() >= deadline || docker('inspect', '-f', '{{.State.Running}}', container) !== 'true') {
      throw new Error('n8n startup failed: ' + docker('logs', '--tail', '25', container));
    }
    await delay(500);
  }
  const report = await verifyFile(workflow, fixtures, { referenceUrl: origin + '/webhook/' + webhook.parameters.path });
  const imageId = docker('inspect', '-f', '{{.Image}}', container);
  const digest = docker('image', 'inspect', '-f', '{{index .RepoDigests 0}}', imageId);
  console.log(JSON.stringify({ ...report, referenceProvenance: { image, digest, workflowId: id } }, null, 2));
  if (!report.passed) process.exitCode = 1;
} finally {
  try { if (container) docker('rm', '-f', '-v', container); }
  finally { await rm(scratch, { recursive: true, force: true }); }
}
