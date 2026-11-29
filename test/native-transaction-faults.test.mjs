import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, rm, readFile, writeFile, readdir, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { applyNative, previewNative, rollbackNative, statusNative, updateNative } from '../src/native-integration.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = join(here, '..', 'fixtures', 'native-transaction-faults');
const modulePath = pathToFileURL(join(here, '..', 'src', 'native-integration.mjs')).href;
const workflowFile = 'src/orders/order.workflow.ts';
const moduleFile = 'src/orders/orders.module.ts';

function plan(target = 'nestjs-provider', coupon = { ref: 'input', path: ['couponCode'] }) {
  const value = {
    version: 2,
    target,
    name: 'OrderWorkflow',
    file: workflowFile,
    input: { file: 'src/orders/dto/create-order.dto.ts', symbol: 'CreateOrderDto' },
    output: { file: 'src/orders/order.entity.ts', symbol: 'Order' },
    services: [
      { name: 'orders', file: 'src/orders/orders.service.ts', symbol: 'OrdersService' },
      { name: 'payments', file: 'src/payments/payments.service.ts', symbol: 'PaymentsService' },
    ],
    steps: [
      {
        id: 'priced',
        service: 'orders',
        method: 'applyDiscount',
        args: [{ ref: 'input', path: ['amount'] }, coupon],
      },
      {
        id: 'payment',
        service: 'payments',
        method: 'charge',
        args: [{ ref: 'priced', path: [] }],
      },
      {
        id: 'completed',
        service: 'orders',
        method: 'complete',
        args: [{ ref: 'input', path: [] }, { ref: 'priced', path: [] }],
      },
    ],
    returns: { ref: 'completed', path: [] },
    module: { file: moduleFile, symbol: 'OrdersModule' },
  };
  if (target === 'function') delete value.module;
  return value;
}

async function project(t) {
  const root = await mkdtemp(join(tmpdir(), 'a8n-native-transaction-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(fixture, root, { recursive: true });
  execFileSync('git', ['init', '-q', root]);
  return root;
}

async function tree(root, dir = root, out = {}) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (['.a8n', '.git'].includes(entry.name)) continue;
    if (entry.isSymbolicLink()) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await tree(root, path, out);
    else {
      out[relative(root, path).split(sep).join('/')] =
        createHash('sha256').update(await readFile(path)).digest('hex');
    }
  }
  return out;
}

const crashScript = `
  const { applyNative } = await import(process.env.A8N_MODULE);
  const { root, plan, revision, stage } = JSON.parse(process.env.A8N_CASE);
  await applyNative(root, plan, revision, {
    onStage(current) {
      if (current === stage) process.exit(77);
    },
  });
`;

function crash(root, integrationPlan, revision, stage) {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', crashScript], {
    env: {
      ...process.env,
      A8N_MODULE: modulePath,
      A8N_CASE: JSON.stringify({ root, plan: integrationPlan, revision, stage }),
    },
    encoding: 'utf8',
    timeout: 120000,
  });
  assert.equal(result.status, 77, `child must stop at ${stage}: ${result.stderr}`);
}

for (const [target, stage] of [['nestjs-provider', 'file:0'], ['function', 'written']]) {
  test(`${target} crash recovery restores the tree and allows the same revision to apply`, async t => {
    const root = await project(t);
    const integrationPlan = plan(target);
    const original = await tree(root);
    const preview = await previewNative(root, integrationPlan);
    assert.equal(preview.verification.passed, true, JSON.stringify(preview.verification));

    crash(root, integrationPlan, preview.revision, stage);
    assert.deepEqual((await statusNative(root)).recovery, [{
      revision: preview.revision,
      state: 'pending',
      files: preview.files.map(file => ({ path: file.path, status: file.status })),
    }]);
    await assert.rejects(applyNative(root, integrationPlan, preview.revision), { code: 'E2943' });

    const recovered = await rollbackNative(root, preview.revision);
    assert.equal(recovered.state, 'rolled-back');
    assert.deepEqual(recovered.conflicts, []);
    assert.deepEqual(await tree(root), original);
    assert.deepEqual((await statusNative(root)).recovery, []);

    const applied = await applyNative(root, integrationPlan, preview.revision);
    assert.equal(applied.verification.passed, true);
    await rollbackNative(root, preview.revision);
    assert.deepEqual(await tree(root), original);
  });
}

for (const [target, watchedFile] of [
  ['nestjs-provider', moduleFile],
  ['function', 'src/orders/orders.service.ts'],
]) {
  test(`${target} apply rejects a stale preview after a user edit without writing generated files`, async t => {
    const root = await project(t);
    const integrationPlan = plan(target);
    const preview = await previewNative(root, integrationPlan);
    const userEdit = (await readFile(join(root, watchedFile), 'utf8')) + '\n// user edit during review\n';
    await writeFile(join(root, watchedFile), userEdit);
    const changedTree = await tree(root);

    await assert.rejects(applyNative(root, integrationPlan, preview.revision), { code: 'E2943' });
    assert.deepEqual(await tree(root), changedTree);
    assert.equal(await readFile(join(root, watchedFile), 'utf8'), userEdit);
    await assert.rejects(readFile(join(root, workflowFile)), { code: 'ENOENT' });
    assert.deepEqual((await statusNative(root)).integrations, []);
  });

  test(`${target} write failure rolls back atomically and preserves unrelated files`, async t => {
    const root = await project(t);
    const unrelated = join(root, 'notes.txt');
    await writeFile(unrelated, 'keep this file\n');
    const original = await tree(root);
    const integrationPlan = plan(target);
    const preview = await previewNative(root, integrationPlan);

    await assert.rejects(
      applyNative(root, integrationPlan, preview.revision, {
        onStage(stage) {
          if (stage === 'file:0') throw new Error('injected write failure');
        },
      }),
      /injected write failure/,
    );
    assert.deepEqual(await tree(root), original);
    assert.deepEqual((await statusNative(root)).recovery, []);
    const backupDir = join(root, '.a8n', 'backups', preview.revision);
    const manifest = JSON.parse(await readFile(join(backupDir, 'manifest.json'), 'utf8'));
    assert.equal(manifest.state, 'rolled-back');
    assert.deepEqual(manifest.files.map(file => file.path), preview.files.map(file => file.path));
    if (target === 'nestjs-provider') {
      const savedModule = join(backupDir, 'files', moduleFile);
      assert.equal(await readFile(savedModule, 'utf8'), await readFile(join(fixture, moduleFile), 'utf8'));
    }

    await applyNative(root, integrationPlan, preview.revision);
    assert.equal(await readFile(unrelated, 'utf8'), 'keep this file\n');
    await rollbackNative(root, preview.revision);
    assert.deepEqual(await tree(root), original);
  });

  test(`${target} sync preserves reviewed source and rollback restores its exact bytes`, async t => {
    const root = await project(t);
    const integrationPlan = plan(target);
    const first = await previewNative(root, integrationPlan);
    await applyNative(root, integrationPlan, first.revision);
    assert.equal((await statusNative(root)).integrations[0].state, 'in-sync');

    const workflow = join(root, workflowFile);
    const reviewed = (await readFile(workflow, 'utf8')) + '\n// reviewed by the team\n';
    await writeFile(workflow, reviewed);
    assert.equal((await statusNative(root)).integrations[0].state, 'user-edited');

    const nextPlan = plan(target, { literal: 'SAVE10' });
    const update = await updateNative(root, nextPlan);
    assert.equal(update.verification.passed, true, JSON.stringify(update.verification));
    assert.match(update.files.find(file => file.path === workflowFile).after, /reviewed by the team/);
    await updateNative(root, nextPlan, update.revision);
    assert.match(await readFile(workflow, 'utf8'), /reviewed by the team/);
    assert.match(await readFile(workflow, 'utf8'), /SAVE10/);

    const updateBackup = join(root, '.a8n', 'backups', update.revision, 'files', workflowFile);
    assert.equal(await readFile(updateBackup, 'utf8'), reviewed);
    await rollbackNative(root, update.revision);
    assert.equal(await readFile(workflow, 'utf8'), reviewed);
    await assert.rejects(rollbackNative(root, first.revision), { code: 'E2947' });
    assert.equal(await readFile(workflow, 'utf8'), reviewed);
    await writeFile(workflow, first.files.find(file => file.path === workflowFile).after);
    await rollbackNative(root, first.revision);
    assert.deepEqual((await statusNative(root)).integrations, []);
  });
}

test('path traversal and symlinked target directories cannot escape the project', async t => {
  const root = await project(t);
  const original = await tree(root);
  const traversal = plan();
  traversal.file = '../outside.ts';
  await assert.rejects(previewNative(root, traversal), { code: 'E2941' });
  assert.deepEqual(await tree(root), original);

  const outside = await mkdtemp(join(tmpdir(), 'a8n-native-outside-'));
  t.after(() => rm(outside, { recursive: true, force: true }));
  try {
    await symlink(outside, join(root, 'src', 'redirect'));
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) {
      t.skip(`directory symlinks are unavailable: ${error.code}`);
      return;
    }
    throw error;
  }
  const redirected = plan();
  redirected.file = 'src/redirect/outside.ts';
  await assert.rejects(previewNative(root, redirected), { code: 'E2945' });
  assert.deepEqual(await tree(root), original);
  await assert.rejects(readFile(join(outside, 'outside.ts')), { code: 'ENOENT' });
});
