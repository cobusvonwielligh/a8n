import test from 'node:test';
import assert from 'node:assert/strict';
import { access, copyFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyEdits, editorSnapshot, undoEdit } from '../src/editor.mjs';
import { readJson } from '../src/util.mjs';

test('undo verifies the workflow, the edit revision and the backup', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'a8n-undo-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'one.json');
  const other = join(dir, 'two.json');
  await copyFile(new URL('../examples/discount/workflow.json', import.meta.url), file);
  const original = await readJson(file);
  const revision = editorSnapshot(original).revision;
  const move = position => [{ kind: 'move', id: original.nodes[0].id, position }];
  const first = await applyEdits(file, { revision, operations: move([12, 34]) });
  await copyFile(file, other);
  await assert.rejects(undoEdit(other, first.undo), { code: 'ENOENT' });
  const second = await applyEdits(file, { revision: first.revision, operations: move([56, 78]) });
  await assert.rejects(undoEdit(file, first.undo), { code: 'E2811' });
  await undoEdit(file, second.undo);
  await undoEdit(file, first.undo);
  assert.deepEqual(await readJson(file), original);
  await assert.rejects(undoEdit(file, first.undo), { code: 'E2811' });
  const repeated = await applyEdits(file, { revision, operations: move([12, 34]) });
  assert.deepEqual(repeated.undo, first.undo);
});

test('rejects graph mutations that exceed the snapshot edge limit without writing', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'a8n-undo-edge-limit-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'workflow.json');
  await copyFile(new URL('../examples/discount/workflow.json', import.meta.url), file);
  const original = await readJson(file);
  const source = original.nodes[0];
  const existingTarget = original.nodes[1];
  const addedTarget = original.nodes[2];
  original.connections = {
    [source.name]: {
      main: [Array.from({ length: 5000 }, () => ({
        node: existingTarget.name, type: 'main', index: 0,
      }))],
    },
  };
  await writeFile(file, JSON.stringify(original));
  const revision = editorSnapshot(original).revision;

  await assert.rejects(applyEdits(file, {
    revision,
    operations: [{ kind: 'connect', source: source.id, target: addedTarget.id }],
  }), { code: 'E2700' });
  assert.deepEqual(await readJson(file), original);
  await assert.rejects(access(join(dir, '.a8n', 'backups')), { code: 'ENOENT' });
});

async function draft(t) {
  const dir = await mkdtemp(join(tmpdir(), 'a8n-editor-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'workflow.json');
  await copyFile(new URL('../examples/discount/workflow.json', import.meta.url), file);
  const original = await readJson(file);
  return { dir, file, original, revision: editorSnapshot(original).revision };
}
const idOf = (w, name) => w.nodes.find(n => n.name === name).id;

test('concurrent edits from one revision: exactly one wins, the loser leaves the file untouched', async t => {
  const { file, original, revision } = await draft(t);
  const move = position => [{ kind: 'move', id: original.nodes[0].id, position }];
  const results = await Promise.allSettled([
    applyEdits(file, { revision, operations: move([1, 2]) }),
    applyEdits(file, { revision, operations: move([3, 4]) }),
  ]);
  assert.deepEqual(results.map(r => r.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(results.find(r => r.status === 'rejected').reason.code, 'E2811');
  const winner = results.find(r => r.status === 'fulfilled').value;
  assert.equal(winner.revision, editorSnapshot(await readJson(file)).revision);
});

test('removing a node also removes inbound/outbound wires and its pin data, and undo restores all of it', async t => {
  const { file, original } = await draft(t);
  original.pinData = { 'No discount': [{ json: { pinned: true } }] };
  await writeFile(file, JSON.stringify(original));
  const revision = editorSnapshot(original).revision;
  const id = idOf(original, 'No discount');
  await assert.rejects(applyEdits(file, { revision, operations: [{ kind: 'remove', id }] }), { code: 'E2810' });
  const edit = await applyEdits(file, { revision, operations: [{ kind: 'remove', id, confirm: true }] });
  const after = await readJson(file);
  assert.equal(after.nodes.some(n => n.name === 'No discount'), false);
  assert.equal('No discount' in after.connections, false);
  assert.equal('No discount' in after.pinData, false);
  assert.equal(JSON.stringify(after.connections).includes('No discount'), false);
  await undoEdit(file, edit.undo);
  assert.deepEqual(await readJson(file), original);
});

test('connect is idempotent, preserves branch indices, and disconnect of a missing wire is a no-op', async t => {
  const { file, original, revision } = await draft(t);
  const branch = idOf(original, 'Eligible for discount'), falseTarget = idOf(original, 'No discount');
  const before = JSON.stringify(original);
  const same = await applyEdits(file, { revision, operations: [{ kind: 'connect', source: branch, target: falseTarget, output: 1 }] });
  assert.equal(same.backup, null);
  assert.equal(JSON.stringify(await readJson(file)), before);
  const none = await applyEdits(file, { revision, operations: [{ kind: 'disconnect', source: idOf(original, 'Return No discount'), target: falseTarget }] });
  assert.equal(none.backup, null);
  const cut = await applyEdits(file, { revision, operations: [{ kind: 'disconnect', source: branch, target: falseTarget, output: 1 }] });
  const main = (await readJson(file)).connections['Eligible for discount'].main;
  assert.deepEqual(main[0], original.connections['Eligible for discount'].main[0]);
  assert.deepEqual(main[1], []);
  assert.ok(cut.undo);
});

test('malicious or malformed operations are rejected without touching the workflow', async t => {
  const { file, original, revision } = await draft(t);
  const id = original.nodes[0].id, snapshot = JSON.stringify(original);
  const node = extra => ({ id: 'x1', name: 'Extra', type: 'n8n-nodes-base.set', typeVersion: 1, parameters: {}, position: [0, 0], ...extra });
  const bad = [
    [{ kind: 'parameters', id, parameters: JSON.parse('{"__proto__":{"polluted":true}}') }],
    [{ kind: 'parameters', id, parameters: { a: Infinity } }],
    [{ kind: 'move', id, position: [1e9, 0] }],
    [{ kind: 'move', id: 'missing', position: [0, 0] }],
    [{ kind: 'add', node: node({ name: '__proto__' }) }],
    [{ kind: 'add', node: node({ type: 'custom.node' }) }],
    [{ kind: 'add', node: node({ credentials: { x: 1 } }) }],
    [{ kind: 'add', node: node({ name: original.nodes[0].name }) }],
    [{ kind: 'connect', source: id, target: id }],
    [{ kind: 'connect', source: id, target: original.nodes[1].id, output: 99 }],
    [{ kind: 'nope' }],
    [],
  ];
  for (const operations of bad) await assert.rejects(applyEdits(file, { revision, operations }), { code: 'E2810' }, JSON.stringify(operations).slice(0, 80));
  await assert.rejects(applyEdits(file, { revision: 'stale', operations: [{ kind: 'move', id, position: [0, 0] }] }), { code: 'E2811' });
  assert.equal(JSON.stringify(await readJson(file)), snapshot);
  assert.equal(Object.prototype.polluted, undefined);
});

test('rename preserves stable IDs, branch wires and pin data; undo is exact',async t=>{
 const {file,original}=await draft(t),n=original.nodes[1];
 original.pinData={[n.name]:[{json:{amount:42}}]};
 await writeFile(file,JSON.stringify(original));
 const revision=editorSnapshot(original).revision;
 const change=await applyEdits(file,{revision,operations:[{kind:'rename',id:n.id,name:'Discount decision'}]});
 const next=await readJson(file);
 assert.equal(next.nodes[1].id,n.id);assert.equal(next.nodes[1].name,'Discount decision');
 assert.deepEqual(next.connections['Discount decision'],original.connections[n.name]);
 assert.equal(next.connections[original.nodes[0].name].main[0][0].node,'Discount decision');
 assert.deepEqual(next.pinData['Discount decision'],original.pinData[n.name]);
 await undoEdit(file,change.undo);assert.deepEqual(await readJson(file),original);
 original.nodes[2].parameters.assignments.assignments[0].value='={{ $("Eligible for discount").item.json }}';
 await writeFile(file,JSON.stringify(original));
 await assert.rejects(applyEdits(file,{revision:editorSnapshot(original).revision,operations:[{kind:'rename',id:n.id,name:'Unsafe rename'}]}),{code:'E2810'});
 assert.deepEqual(await readJson(file),original);
});
