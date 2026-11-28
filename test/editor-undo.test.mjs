import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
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
