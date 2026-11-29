import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import test from 'node:test';
import { hash } from '../src/util.mjs';
import { createProvider } from '../src/providers.mjs';

const exec = promisify(execFile);
const cli = fileURLToPath(new URL('../bin/a8nexus.mjs', import.meta.url));
const workflow = await readFile(new URL('../examples/discount/workflow.json', import.meta.url), 'utf8');

test('fresh CLI processes reuse validated output and isolate workspace, endpoint, model, provider and payload', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'a8n-cache-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const first = join(dir, 'first'), second = join(dir, 'second'), cache = join(dir, 'cache');
  await Promise.all([mkdir(first), mkdir(second)]);
  let calls = 0, nextReply = null;
  const server = createServer(async (req, res) => {
    for await (const chunk of req) void chunk;
    calls++;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: nextReply ?? workflow } }] }));
    nextReply = null;
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let seq = 0;
  async function generate({ cwd = first, provider = 'compatible', model = 'm', path = '/v1', prompt = 'private requirements', mode = 'on' } = {}) {
    const env = { ...process.env, A8NEXUS_API_KEY: 'private-test-credential', A8N_MODEL_CACHE: mode, XDG_CACHE_HOME: cache };
    await exec(process.execPath, [cli, 'generate', 'output-' + (++seq) + '.json', '--provider', provider, '--base-url', origin + path, '--model', model, '--prompt', prompt], { cwd, env });
  }
  await generate();
  await generate();
  assert.equal(calls, 1);
  const bucket = join(cache, 'a8nexus', 'model-v1', hash(await realpath(first)));
  const [slot] = await readdir(bucket);
  const file = join(bucket, slot);
  const raw = await readFile(file, 'utf8');
  assert.doesNotMatch(raw, /private-test-credential|private requirements/);
  const expired = { ...JSON.parse(raw), at: Date.now() - 25 * 3600000 };
  await writeFile(file, JSON.stringify(expired));
  await generate();
  assert.equal(calls, 2);
  await generate({ mode: 'bypass' });
  await generate();
  assert.equal(calls, 3);
  await generate({ mode: 'clear' });
  assert.deepEqual(await readdir(bucket), []);
  await generate();
  assert.equal(calls, 5);
  for (const change of [{ cwd: second }, { provider: 'ollama' }, { model: 'other' }, { path: '/v2' }, { prompt: 'changed' }]) {
    const before = calls;
    await generate(change);
    assert.equal(calls, before + 1);
  }
  for (const invalid of ['garbled', '{"nodes":[]}']) {
    nextReply = invalid;
    const prompt = 'repair ' + invalid;
    const before = calls;
    await generate({ prompt });
    assert.equal(calls, before + 2);
    // The first, invalid response was never committed under the original request.
    await generate({ prompt });
    assert.equal(calls, before + 3);
    await generate({ prompt });
    assert.equal(calls, before + 3);
  }
});

test('an aborted provider response cannot populate the persistent cache', async t => {
  const root = await mkdtemp(join(tmpdir(), 'a8n-cache-cancel-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const controller = new AbortController();
  let calls = 0;
  const provider = createProvider({ provider: 'ollama', model: 'local', env: { XDG_CACHE_HOME: root, A8N_MODEL_CACHE: 'on' }, workspace: root,
    fetcher: async () => {
      if (++calls === 1) controller.abort();
      return Response.json({ choices: [{ message: { content: '{"ok":true}' } }] });
    } });
  const options = { validate: JSON.parse };
  await assert.rejects(provider.complete('s','u',{ ...options, signal: controller.signal }), { name: 'AbortError' });
  await provider.complete('s', 'u', options);
  await provider.complete('s', 'u', options);
  assert.equal(calls, 2);
  await assert.rejects(provider.complete('s', 'u', { ...options, signal: controller.signal }), { name: 'AbortError' });
});

test('the workspace cache bounds record size and retained slots', async t => {
  const { modelCache } = await import('../src/model-cache.mjs');
  const root = await mkdtemp(join(tmpdir(), 'a8n-cache-bounds-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const cache = modelCache({ A8N_MODEL_CACHE: 'on', XDG_CACHE_HOME: root }, root);
  const bucket = join(root, 'a8nexus', 'model-v1', hash(await realpath(root)));
  const oversized = await cache({ request: 'large' });
  await oversized.write('x'.repeat(128 * 1024));
  assert.equal(await oversized.read(), null);
  for (let i = 0; i < 150; i++) {
    const entry = await cache({ i });
    await entry.write('value-' + i);
  }
  assert.ok((await readdir(bucket)).length <= 64);
  for (let i = 0; i < 150; i++) {
    const entry = await cache({ i });
    const value = await entry.read();
    if (value !== null) assert.equal(value, 'value-' + i);
  }
});

test('shared prompt reuses identical requests and leaves unchanged workflows and backups alone', async t => {
  const root = await mkdtemp(join(tmpdir(), 'a8n-prompt-hit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const env = { ...process.env, XDG_CACHE_HOME: join(root, '.cache') };
  const run = (...args) => exec(process.execPath, [cli, ...args], { cwd: root, env });
  await writeFile(join(root, 'order.json'), workflow);
  await run('workspace', 'select', 'order.json');
  let calls = 0;
  const server = createServer(async (req, res) => {
    for await (const part of req) void part;
    calls++;
    res.end(JSON.stringify({ choices: [{ message: { content: workflow } }] }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const prompt = () => run('prompt', '--prompt', 'Keep the existing rule', '--yes', '--cache', 'on',
    '--team-size', '1', '--model', 'local', '--provider', 'ollama', '--base-url', 'http://127.0.0.1:' + server.address().port);
  await prompt();
  const warm = await prompt();
  assert.equal(calls, 1);
  assert.match(warm.stderr, /Reused a validated/);
  assert.equal(await readFile(join(root, 'order.json'), 'utf8'), workflow);
  await assert.rejects(readdir(join(root, '.a8n', 'backups')), { code: 'ENOENT' });
  await run('workspace', 'cache-clear');
  assert.equal(calls, 1);
  await prompt();
  assert.equal(calls, 2);
});
