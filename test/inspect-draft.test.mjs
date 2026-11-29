import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectDraft } from '../src/inspect.mjs';
import { exportDraft, diffDrafts } from '../src/sync.mjs';

const node = (i, extra = {}) => ({ id: `n${i}`, name: `Node ${i}`, type: 'n8n-nodes-base.noOp', typeVersion: 1, position: [i, i], parameters: {}, ...extra });
const wf = (nodes, connections = {}) => ({ name: 'W', nodes, connections, settings: {} });

test('rejects more than 1000 nodes with E2700 and accepts exactly 1000', () => {
  const many = Array.from({ length: 1001 }, (_, i) => node(i));
  assert.throws(() => inspectDraft(wf(many)), e => e.code === 'E2700');
  assert.equal(inspectDraft(wf(many.slice(0, 1000))).nodes.length, 1000);
});

test('rejects more than 5000 edges with E2700 and accepts exactly 5000', () => {
  const nodes = [node(0), node(1)];
  const edges = n => [Array.from({ length: n }, () => ({ node: 'Node 1', type: 'main', index: 0 }))];
  assert.throws(() => inspectDraft(wf(nodes, { 'Node 0': { main: edges(5001) } })), e => e.code === 'E2700');
  assert.equal(inspectDraft(wf(nodes, { 'Node 0': { main: edges(5000) } })).edges.length, 5000);
});

test('omits parameters, credentials and pinData', () => {
  const secret = 'SECRET-TOKEN-xyz';
  const out = inspectDraft({
    ...wf([node(1, { parameters: { url: secret }, credentials: { httpBasicAuth: { id: '1', name: secret } } })]),
    pinData: { 'Node 1': [{ json: { k: secret } }] },
  });
  const text = JSON.stringify(out);
  assert.ok(!text.includes(secret));
  assert.ok(!('pinData' in out));
  assert.deepEqual(Object.keys(out.nodes[0]).sort(), ['disabled', 'id', 'name', 'position', 'type', 'version']);
});

test('invalid positions fall back to a 4-column grid', () => {
  const bad = [undefined, 'x', [1], [1, 2, 3], [NaN, 0], [Infinity, 0], ['1', '2'], null, [0, 0]];
  const out = inspectDraft(wf(bad.map((p, i) => node(i, { position: p }))));
  const expected = bad.map((_, i) => [(i % 4) * 240, Math.floor(i / 4) * 160]);
  expected[8] = [0, 0];
  assert.deepEqual(out.nodes.map(n => n.position), expected);
  assert.deepEqual(out.nodes[5].position, [240, 160]);
  assert.deepEqual(out.nodes[8].position, [0, 0]);
});

test('valid positions are clamped to +/-100000', () => {
  const out = inspectDraft(wf([node(0, { position: [1e9, -1e9] }), node(1, { position: [-100000, 100000] }), node(2, { position: [12.5, -7] })]));
  assert.deepEqual(out.nodes.map(n => n.position), [[100000, -100000], [-100000, 100000], [12.5, -7]]);
});

test('non-main connection types and indices are preserved', () => {
  const nodes = [node(0), node(1), node(2)];
  const out = inspectDraft(wf(nodes, {
    'Node 0': {
      ai_tool: [[{ node: 'Node 1', type: 'ai_tool', index: 2 }]],
      main: [[], [{ node: 'Node 2', type: 'main' }]],
    },
  }));
  assert.deepEqual(out.edges, [
    { source: 'Node 0', target: 'Node 1', type: 'ai_tool', output: 0, input: 2 },
    { source: 'Node 0', target: 'Node 2', type: 'main', output: 1, input: 0 },
  ]);
});

test('malformed connections are ignored', () => {
  const out = inspectDraft(wf([node(0), node(1)], {
    'Node 0': { main: 'nope', ai_tool: [null, 'x', [null, {}, { node: 5 }, 'str', { node: 'Node 1' }]] },
    'Node 1': null,
    ghost: 'bad',
  }));
  assert.deepEqual(out.edges, [{ source: 'Node 0', target: 'Node 1', type: 'ai_tool', output: 2, input: 0 }]);
});

test('output is deterministic and does not mutate input', () => {
  const input = wf([node(0, { position: 'bad', disabled: true }), node(1)], { 'Node 0': { main: [[{ node: 'Node 1', type: 'main', index: 0 }]] } });
  const before = JSON.stringify(input);
  const a = inspectDraft(input), b = inspectDraft(JSON.parse(before));
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(JSON.stringify(input), before);
  assert.equal(a.nodes[0].disabled, true);
  assert.equal(a.nodes[1].disabled, false);
  assert.equal(a.name, 'W');
  assert.equal(typeof a.compilable, 'boolean');
});

test('invalid workflow shape is rejected with E2104', () => {
  const badWorkflows = [
    null,
    {},
    { name: 'x', nodes: {}, connections: {} },
    { name: 1, nodes: [], connections: {} },
    { name: 'x', nodes: [], connections: [] },
  ];
  for (const bad of badWorkflows) assert.throws(() => inspectDraft(bad), e => e.code === 'E2104');
});

test('exportDraft keeps pinData and diffDrafts reports independent changes', () => {
  const a = { ...wf([node(0)]), pinData: { p: 1 } };
  assert.deepEqual(exportDraft(a).pinData, { p: 1 });
  const b = wf([node(0, { name: 'Renamed' }), node(1)]);
  const d = diffDrafts(a, b);
  assert.deepEqual(d.added.map(x => x.id), ['n1']);
  assert.deepEqual(d.removed, []);
  assert.deepEqual(d.modified, [{ id: 'n0', name: 'Renamed', fields: ['name'] }]);
  assert.deepEqual(d.workflowFields, ['pinData']);
});
