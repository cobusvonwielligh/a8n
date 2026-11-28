import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { promptHistory } from '../src/prompt-history.mjs';
import { synthesize } from '../src/providers.mjs';

test('history budgets serialized UTF-8 bytes and preserves whole distinct instructions', () => {
  const entries = ['retain 🐈', 'ignore'.repeat(200), 'retain 🐈', 'new request'].map((prompt, i) => ({prompt, workflowHash: String(i)}));
  const expected = [{ requirements: 'retain 🐈', workflowHash: '2' }];
  const exact = Buffer.byteLength(JSON.stringify(expected));
  assert.deepEqual(promptHistory(entries, 'new request', exact), {history: expected, omitted: 3});
  assert.deepEqual(promptHistory(entries, 'new request', exact - 1).history, []);
  assert.equal(promptHistory(entries, 'new request', 0).omitted, 4);
  assert.throws(() => promptHistory([], '', 'NaN'), /nonnegative/);
});

test('an edit sends the entire current workflow once and a new workflow still gets its schema example', async () => {
  const example = JSON.parse(await readFile(new URL('../examples/discount/workflow.json', import.meta.url)));
  const captured = [];
  const provider = { complete: async (system, user) => {
    captured.push({system, user: JSON.parse(user)});
    return JSON.stringify(example);
  } };
  await synthesize(provider, { prompt: 'create', example });
  await synthesize(provider, { prompt: 'edit', example, existing: example });
  assert.ok(captured[0].system.includes(JSON.stringify(example)));
  assert.ok(!captured[1].system.includes(example.nodes[0].id));
  assert.deepEqual(captured[1].user.existingWorkflow, example);
  assert.equal(captured[1].user.requirements, 'edit');
});
