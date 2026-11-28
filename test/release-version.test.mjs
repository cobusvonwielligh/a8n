import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { buildFile } from '../src/project.mjs';
import pkg from '../package.json' with { type: 'json' };
import extension from '../extensions/vscode/package.json' with { type: 'json' };

test('release manifests upgrade supported compiler versions and protect unknown versions', async t => {
  assert.equal(extension.version, pkg.version);
  const output = await mkdtemp(join(tmpdir(), 'a8n-upgrade-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  const workflow = fileURLToPath(new URL('../examples/discount/workflow.json', import.meta.url));
  const path = join(output, 'manifest.json');
  const { manifest } = await buildFile(workflow, output);
  assert.equal(manifest.compiler, pkg.version);
  for (const compiler of ['0.0.1', '0.0.2', '0.0.3', '0.0.4', '0.1.0', '0.1.1', '0.1.2']) {
    await writeFile(path, JSON.stringify({ ...manifest, compiler }));
    await buildFile(workflow, output);
    assert.equal(JSON.parse(await readFile(path)).compiler, pkg.version);
  }
  const unknown = JSON.stringify({ ...manifest, compiler: 'unknown' });
  await writeFile(path, unknown);
  await assert.rejects(buildFile(workflow, output), /Refusing to replace/);
  assert.equal(await readFile(path, 'utf8'), unknown);
});
