import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildFile } from '../src/project.mjs';
import { hash } from '../src/util.mjs';

const example = fileURLToPath(new URL('../examples/discount/workflow.json', import.meta.url));
const cli = fileURLToPath(new URL('../bin/a8nexus.mjs', import.meta.url));
const exec = promisify(execFile);

test('concurrent builds via directory aliases leave a complete matching manifest', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'a8n-output-lock-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const output = join(dir, 'out'), alias = join(dir, 'alias');
  await buildFile(example, output);
  await symlink(output, alias, 'junction');
  const results = await Promise.allSettled(Array.from({length:12}, (_,i) =>
    buildFile(example, i % 2 ? alias : output, { functionName:'run' + i })));
  assert.ok(results.some(result => result.status === 'fulfilled'));
  assert.ok(results.some(result => result.status === 'rejected'));
  for (const result of results) if (result.status === 'rejected') assert.equal(result.reason.code, 'E2811');
  const manifest = JSON.parse(await readFile(join(output,'manifest.json')));
  for (const [name, checksum] of Object.entries(manifest.artifacts)) assert.equal(hash(await readFile(join(output,name),'utf8')),checksum);
});

test('build rechecks output after staging and restores previous artifacts if a later target was edited', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'a8n-output-recheck-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  await buildFile(example, dir);
  const oldTs = await readFile(join(dir,'workflow.ts'),'utf8');
  const oldManifest = await readFile(join(dir,'manifest.json'),'utf8');
  // Insert a deterministic external edit immediately after the first successful replacement.
  const hook = join(dir,'edit.mjs');
  await writeFile(hook,`
    import fs from 'node:fs/promises';
    import {syncBuiltinESMExports} from 'node:module';
    import {basename,dirname,join} from 'node:path';
    const rename = fs.rename;
    fs.rename = async function(source, target) {
      await rename(source, target);
      if (basename(source) === 'workflow.ts') await fs.writeFile(join(dirname(target),'workflow.mjs'),'user edit');
    };
    syncBuiltinESMExports();
  `);
  await assert.rejects(exec(process.execPath,['--import',pathToFileURL(hook).href,cli,'build',example,'--out',dir,'--function-name','changed']), /Output changed during build/);
  assert.equal(await readFile(join(dir,'workflow.mjs'),'utf8'),'user edit');
  assert.equal(await readFile(join(dir,'workflow.ts'),'utf8'),oldTs);
  assert.equal(await readFile(join(dir,'manifest.json'),'utf8'),oldManifest);
  assert.deepEqual((await readdir(dir)).sort(), ['edit.mjs','manifest.json','workflow.mjs','workflow.ts']);
});
