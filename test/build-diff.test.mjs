import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { access, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const example = fileURLToPath(new URL('../examples/discount/workflow.json',import.meta.url));
const cli = fileURLToPath(new URL('../bin/a8nexus.mjs',import.meta.url));
const contract = fileURLToPath(new URL('../examples/contextual/contract.json',import.meta.url));

test('build diff produces applicable patches without changing the output', async t => {
  const cwd = await mkdtemp(join(tmpdir(),'a8n-build-preview-'));
  t.after(() => rm(cwd,{recursive:true,force:true}));
  const input = join(cwd,'workflow.json'), output = join(cwd,'native');
  const workflow = JSON.parse(await readFile(example,'utf8'));
  await writeFile(input,JSON.stringify(workflow));
  const build = (...flags) => execFileSync(process.execPath,[cli,'build',input,'--out',output,
    '--preset','http','--contract',contract,...flags], {cwd,encoding:'utf8',stdio:['pipe','pipe','pipe']});
  const first = build('--diff');
  await assert.rejects(access(output),{code:'ENOENT'});
  const names = ['workflow.ts','workflow.mjs','manifest.json','server.mjs','context.ts'];
  for (const name of names) assert.ok(first.includes('+++ b/'+name+'\n'));
  await mkdir(output);
  const apply = patch => execFileSync('git',['apply','--whitespace=nowarn','-'],{cwd:output,input:patch});
  apply(first);
  const state = async () => Promise.all(names.map(async name => {
    const file = join(output,name);
    return [await readFile(file,'utf8'),(await stat(file,{bigint:true})).mtimeNs];
  }));
  const before = await state();
  assert.equal(build('--diff'),'');
  workflow.nodes[1].parameters.conditions.conditions[0].rightValue = 1973;
  await writeFile(input,JSON.stringify(workflow));
  const changed = build('--diff');
  assert.ok(changed.includes('--- a/workflow.ts'));
  assert.ok(changed.includes('+++ b/manifest.json'));
  assert.ok(!changed.includes('+++ b/context.ts'));
  assert.ok(!changed.includes('+++ b/server.mjs'));
  assert.deepEqual(await state(),before);
  apply(changed);
  assert.equal(build('--diff'),'');
  const applied = (await state()).map(([text])=>text);
  build();
  assert.deepEqual((await state()).map(([text])=>text),applied);
  const handEdited = join(output,'workflow.ts');
  await writeFile(handEdited,'// user change\n');
  const edited = await state();
  assert.throws(()=>build('--diff'),error=>error.stdout === '' && error.stderr.includes('Refusing to overwrite modified'));
  assert.deepEqual(await state(),edited);
});
