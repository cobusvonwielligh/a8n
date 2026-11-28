import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Workspace } from '../src/workspace.mjs';

const cli = fileURLToPath(new URL('../bin/a8nexus.mjs', import.meta.url));

test('shell handles queued commands and shares selection, profile and history with workspace clients', async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'a8n-shell-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const file = 'sample workflow.json';
  await writeFile(join(cwd, file), '{}');
  const run = (args, input) => {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd, input, encoding: 'utf8', timeout: 10000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    return result.stdout;
  };

  const input = [
    'workspace profile --provider ollama --model demo --team-size 1',
    '> Skip this prompt',
    'n',
    'workspace select "sample workflow.json"',
    'workspace status',
  ].join('\n');
  const output = run(['shell'], input);
  assert.match(output, /"historyCount": 0/);
  const ws = new Workspace(cwd);
  const profile = { provider: 'ollama', model: 'demo', teamSize: 1, rounds: 1 };
  assert.deepEqual(await ws.status(), { version: 1, selected: file, profile, historyCount: 0 });
  await ws.record(file, { prompt: 'Explain the workflow', workflowHash: 'abc', ...profile });
  const history = JSON.parse(run(['workspace', 'history']));
  assert.equal(history.length, 1);
  assert.equal(history[0].prompt, 'Explain the workflow');
  assert.equal(JSON.parse(run(['workspace', 'status'])).historyCount, 1);
});
