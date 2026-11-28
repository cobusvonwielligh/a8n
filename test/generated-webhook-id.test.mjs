import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { acceptGeneratedWorkflow, synthesize } from '../src/index.mjs';

const original = JSON.parse(await readFile(new URL('../examples/discount/workflow.json', import.meta.url)));
const webhook = workflow => workflow.nodes.find(node => node.type === 'n8n-nodes-base.webhook');

test('generation installs a deterministic webhook UUID on fresh, retried and replayed model output', async () => {
    const raw = structuredClone(original);
    delete webhook(raw).webhookId;
    const text = JSON.stringify(raw);
    let calls = 0;
    const provider = { complete: async () => ++calls === 1 ? '{}' : text };
    const generated = await synthesize(provider, { prompt: 'discount' });
    assert.equal(calls, 2);
    const id = webhook(generated).webhookId;
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.deepEqual(await synthesize(provider, { prompt: 'discount' }), generated);
    assert.deepEqual(acceptGeneratedWorkflow(raw), generated);
    assert.equal(JSON.stringify(raw), text);
});

test('edits preserve the previous webhook identity unless the model supplies an explicit one', async () => {
    const raw = structuredClone(original);
    const previous = JSON.stringify(original);
    const node = webhook(raw);
    delete node.webhookId;
    node.parameters.path = 'edited-route';
    node.id = 'new-node-id';
    const candidate = JSON.stringify(raw);
    const provider = { complete: async () => candidate };
    const generated = await synthesize(provider, { prompt: 'change route', existing: original });
    assert.equal(webhook(generated).webhookId, webhook(original).webhookId);
    node.webhookId = '417f1c21-5c5f-41fc-a42c-60a3c4501488';
    assert.deepEqual(acceptGeneratedWorkflow(raw, original), raw);
    assert.equal(JSON.stringify(original), previous);
});
