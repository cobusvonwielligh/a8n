// Exercise the public API against an explicitly designated disposable loopback sandbox.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { image as requiredSandboxImage } from './reference-sandbox.mjs';

const cli = fileURLToPath(new URL('../bin/a8nexus.mjs', import.meta.url));
const reproductionCommands = [
  'export N8N_URL=http://127.0.0.1:5678',
  "read -rsp 'Sandbox API key: ' N8N_API_KEY && export N8N_API_KEY && printf '\\n'",
  'export A8N_N8N_DISPOSABLE=1',
  'node scripts/live-bridge.mjs',
];

export function preflight(env) {
  if (!env.N8N_URL || !env.N8N_API_KEY || env.A8N_N8N_DISPOSABLE !== '1')
    return 'Set N8N_URL, provide an owner-issued N8N_API_KEY, and explicitly set A8N_N8N_DISPOSABLE=1.';
  let url;
  try { url = new URL(env.N8N_URL); }
  catch { return 'N8N_URL must be a valid loopback URL.'; }
  if (!['http:', 'https:'].includes(url.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    return 'The proof only accepts a dedicated loopback sandbox URL.';
  if (url.username || url.password || url.search || url.hash)
    return 'N8N_URL must not contain credentials, query parameters, or a fragment.';
  return null;
}

async function main(env = process.env) {
  const report = {
    schemaVersion: 1,
    proof: 'authenticated-n8n-public-api',
    mode: 'authenticated-live',
    status: 'not-run',
    simulated: false,
    requiredAuthorization: ['workflow read/create/update/delete', 'workflow activate/deactivate', 'execution read'],
    requiredSandboxVersion: '1.119.2',
    requiredSandboxImage,
    checks: {},
    reproductionCommands,
  };
  const blocked = preflight(env);
  if (blocked) {
    report.status = 'blocked';
    report.reason = blocked;
    return { report, exitCode: 2 };
  }

  const url = new URL(env.N8N_URL);
  const marker = randomUUID();
  const scratch = await mkdtemp(join(tmpdir(), 'a8n-live-bridge-'));
  const file = join(scratch, 'workflow.json');
  const apiKey = env.N8N_API_KEY;
  const baseUrl = url.href.replace(/\/+$/, '');
  const request = async (path, method = 'GET', payload) => {
    const response = await fetch(new URL(`${baseUrl}/api/v1/${path.replace(/^\/+/, '')}`), {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: { 'X-N8N-API-KEY': apiKey, 'Content-Type': 'application/json' },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    });
    const text = await response.text();
    assert(response.ok, `Public API ${method} returned HTTP ${response.status}`);
    return text ? JSON.parse(text) : null;
  };
  const run = (action, ...args) => JSON.parse(execFileSync(process.execPath, [cli, 'n8n', action, file, ...args], { encoding: 'utf8' }));
  const rejectsWith = (action, pattern) => {
    try { run(action, '--yes'); }
    catch (error) {
      assert.match(String(error.stderr), pattern);
      return;
    }
    assert.fail(`${action} unexpectedly succeeded`);
  };
  let id;
  let workflowName;
  let failedCheck = 'load-fixture';
  try {
    const draft = JSON.parse(await readFile(new URL('../examples/discount/workflow.json', import.meta.url)));
    workflowName = `A8N disposable API proof ${marker}`;
    draft.name = workflowName;
    const webhook = draft.nodes.find(node => node.type === 'n8n-nodes-base.webhook');
    assert(webhook, 'The fixture must have a webhook node');
    webhook.parameters.path = `a8n-proof-${marker}`;
    await writeFile(file, JSON.stringify(draft));

    failedCheck = 'create';
    id = run('push', '--yes').id;
    assert(id);
    const listed = await request('workflows?limit=50');
    assert((listed.data ?? []).some(workflow => String(workflow.id) === String(id) && workflow.name === workflowName));
    report.checks.createList = true;
    const created = await request(`workflows/${encodeURIComponent(id)}`);
    assert.equal(created.name, workflowName);
    assert.equal(created.active, false);
    report.checks.getDraft = true;

    failedCheck = 'public-api-update-and-pull';
    draft.name += ' updated';
    await writeFile(file, JSON.stringify(draft));
    run('push', '--yes');
    let remote = await request(`workflows/${encodeURIComponent(id)}`);
    assert.equal(remote.name, draft.name);
    const position = [785, 296];
    remote.nodes[0].position = position;
    await request(`workflows/${encodeURIComponent(id)}`, 'PUT', {
      name: remote.name, nodes: remote.nodes, connections: remote.connections, settings: remote.settings ?? {},
    });
    assert.equal(run('status').status, 'remote-changed');
    const pull = run('pull');
    const pulled = JSON.parse(await readFile(file));
    assert.deepEqual(pulled.nodes[0].position, position);
    assert.deepEqual(JSON.parse(await readFile(pull.backup)).nodes[0].position, draft.nodes[0].position);
    assert.equal(run('status').status, 'synced');
    report.checks.updatePullBackup = true;

    failedCheck = 'published-workflow-refusal';
    await request(`workflows/${encodeURIComponent(id)}/activate`, 'POST');
    remote = await request(`workflows/${encodeURIComponent(id)}`);
    assert.equal(remote.active, true);
    draft.name += ' local edit';
    await writeFile(file, JSON.stringify(draft));
    rejectsWith('push', /E2102|active\/published/i);
    report.checks.publishedUpdateRefused = true;

    failedCheck = 'execution-metadata';
    const fixtures = JSON.parse(await readFile(new URL('../examples/discount/fixtures.json', import.meta.url)));
    const response = await fetch(new URL(`${baseUrl}/webhook/${webhook.parameters.path}`), {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(60000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fixtures[0].body),
    });
    assert.equal(response.status, fixtures[0].expected.status);
    assert.deepEqual(await response.json(), fixtures[0].expected.body);
    const deadline = Date.now() + 30000;
    let executions = [];
    do {
      executions = run('executions').data ?? [];
      if (executions.some(execution => String(execution.workflowId) === String(id))) break;
      await new Promise(resolve => setTimeout(resolve, 500));
    } while (Date.now() < deadline);
    assert(executions.some(execution => String(execution.workflowId) === String(id) && execution.id));
    report.checks.executionMetadata = true;

    failedCheck = 'conflict-safety';
    await request(`workflows/${encodeURIComponent(id)}/deactivate`, 'POST');
    remote = await request(`workflows/${encodeURIComponent(id)}`);
    assert.equal(remote.active, false);
    const local = JSON.parse(await readFile(file));
    local.name += ' local conflict';
    await writeFile(file, JSON.stringify(local));
    remote.name += ' remote conflict';
    await request(`workflows/${encodeURIComponent(id)}`, 'PUT', {
      name: remote.name, nodes: remote.nodes, connections: remote.connections, settings: remote.settings ?? {},
    });
    assert.equal(run('status').status, 'conflict');
    rejectsWith('push', /E2103|conflict/i);
    try { run('pull'); }
    catch (error) {
      assert.match(String(error.stderr), /E2103|conflict/i);
      report.checks.conflictProtected = true;
    }
    assert.equal(report.checks.conflictProtected, true);
  } catch (error) {
    report.status = 'failed';
    report.failedCheck = failedCheck;
    report.error = error.code ?? error.name ?? 'Error';
  } finally {
    if (!id && workflowName) {
      try {
        const page = await request('workflows?limit=50');
        const matches = (page.data ?? []).filter(workflow => workflow.name === workflowName);
        if (matches.length === 1) id = matches[0].id;
      } catch { /* No workflow was discoverable for safe cleanup. */ }
    }
    if (id) {
      try {
        const remote = await request(`workflows/${encodeURIComponent(id)}`);
        assert(remote.name.includes(marker), 'Refusing cleanup of a workflow without this run’s unique marker');
        if (remote.active) await request(`workflows/${encodeURIComponent(id)}/deactivate`, 'POST');
        await request(`workflows/${encodeURIComponent(id)}`, 'DELETE');
        report.checks.cleanup = true;
      } catch {
        report.checks.cleanup = false;
        if (report.status !== 'failed') {
          report.status = 'failed';
          report.failedCheck = 'cleanup';
          report.error = 'CleanupError';
        }
      }
    }
    await rm(scratch, { recursive: true, force: true });
  }
  if (report.status !== 'failed') report.status = 'passed';
  return { report, exitCode: report.status === 'passed' ? 0 : 1 };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { report, exitCode } = await main();
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = exitCode;
}
