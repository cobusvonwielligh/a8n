import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'node:http';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('shared prompt endpoint produces an editable workflow and compilable project adapter', async t => {
  const project = await mkdtemp(join(tmpdir(), 'a8n-prompt-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL('../bin/a8nexus.mjs', import.meta.url));
  const run = async (...args) => JSON.parse((await promisify(execFile)(process.execPath,
    [cli, ...args], { cwd: project })).stdout);
  const example = new URL('../examples/discount/workflow.json', import.meta.url);
  const fixtures = fileURLToPath(new URL('../examples/discount/fixtures.json', import.meta.url));
  const source = 'order.json';
  await cp(example, join(project, source));
  await cp(new URL('../examples/contextual/', import.meta.url), project, { recursive: true,
    filter: path => !String(path).includes('/generated') });
  const draft = JSON.parse(await readFile(example));
  draft.name = 'Generated order';
  let submitted;
  const provider = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    submitted = { path: req.url, body: JSON.parse(body) };
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(draft) } }] }));
  });
  await new Promise(resolve => provider.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => provider.close(resolve)));
  await run('workspace', 'select', source);
  await run('workspace', 'profile', '--provider', 'ollama', '--model', 'test-model', '--team-size', '1');
  await run('prompt', '--prompt', 'Generate an order', '--yes', '--base-url',
    'http://127.0.0.1:' + provider.address().port + '/v1');
  assert.equal(submitted.path, '/v1/chat/completions');
  assert.equal(submitted.body.model, 'test-model');
  assert.equal(JSON.parse(submitted.body.messages[1].content).requirements, 'Generate an order');
  assert.equal((await run('workspace', 'history'))[0].prompt, 'Generate an order');
  const snapshot = await run('editor', 'snapshot', source);
  assert.equal(snapshot.name, draft.name);
  assert.equal(snapshot.compilable, true);
  await run('build', source, '--contract', 'contract.json');
  assert.match(await readFile(join(project, 'generated/context.ts'), 'utf8'), /export/);
  assert.equal((await run('verify', source, '--fixtures', fixtures)).passed, true);
});
