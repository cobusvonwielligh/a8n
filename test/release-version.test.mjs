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
  for (const compiler of ['0.0.1', '0.0.2', '0.0.3', '0.0.4', '0.1.0', '0.1.1', '0.1.2', '0.1.3', '0.1.4', '0.1.5', '0.1.6', '0.1.7', '0.1.8', '0.1.9', '0.1.10', '0.2.0', '0.3.0', '0.4.0', '0.4.1', '0.4.2']) {
    await writeFile(path, JSON.stringify({ ...manifest, compiler }));
    await buildFile(workflow, output);
    assert.equal(JSON.parse(await readFile(path)).compiler, pkg.version);
  }
  const unknown = JSON.stringify({ ...manifest, compiler: 'unknown' });
  await writeFile(path, unknown);
  await assert.rejects(buildFile(workflow, output), /Refusing to replace/);
  assert.equal(await readFile(path, 'utf8'), unknown);
});

test('Marketplace identity matches release configuration and versioned package manifests', async () => {
  const lock = JSON.parse(await readFile(new URL('../package-lock.json', import.meta.url)));
  assert.equal(lock.version,pkg.version);
  assert.equal(lock.packages[''].version,pkg.version);
  assert.equal(extension.name,'a8nexus-workflow-studio');
  assert.equal(extension.publisher,'a8nexus-dev');
  assert.equal(extension.displayName,'A8N | Contextual JS/TS Workflow Studio');
  const release=await readFile(new URL('../.github/workflows/release.yml',import.meta.url),'utf8');
  assert.ok(release.includes('assert p["name"] == "'+extension.name+'"'));
  const guide=await readFile(new URL('../docs/INSTALL.md',import.meta.url),'utf8');
  assert.ok(guide.includes(extension.publisher+'.'+extension.name));
});

test('Marketplace release is explicitly opted in and uses job-scoped OIDC',async()=>{const release=await readFile(new URL('../.github/workflows/release.yml',import.meta.url),'utf8');assert.match(release,/id-token: write/);assert.match(release,/vsce publish --oidc --packagePath release\/a8n\.vsix/);assert.match(release,/vars\.A8N_AUTO_PUBLISH_MARKETPLACE == 'true'/);assert.doesNotMatch(release,/secrets\.VSCE_PAT/);});

test('packaged Marketplace artwork is a PNG of at least 128px and matches documented logo',async()=>{const png=await readFile(new URL('../extensions/vscode/marketplace-icon.png',import.meta.url));assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.ok(png.readUInt32BE(16)>=128);assert.equal(png.readUInt32BE(16),png.readUInt32BE(20));const readme=await readFile(new URL('../README.md',import.meta.url),'utf8');assert.match(readme,/extensions\/vscode\/marketplace-icon.png/);});
