import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const cli=fileURLToPath(new URL('../bin/a8nexus.mjs',import.meta.url));
const example=JSON.parse(await readFile(new URL('../examples/discount/workflow.json',import.meta.url)));
async function workspace(t){
  const cwd=await mkdtemp(join(tmpdir(),'a8n-start-'));
  t.after(()=>rm(cwd,{recursive:true,force:true}));
  return {cwd,run:(...args)=>spawnSync(process.execPath,[cli,...args],{cwd,encoding:'utf8'})};
}
test('start creates and selects a compiler-compatible offline starter without credentials',async t=>{
  const {cwd,run}=await workspace(t);
  const result=run('start');
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(JSON.parse(result.stdout),{selected:'workflow.json'});
  assert.deepEqual(JSON.parse(await readFile(join(cwd,'workflow.json'))),example);
  assert.equal(JSON.parse(run('workspace','status').stdout).selected,'workflow.json');
  assert.equal(JSON.parse(run('check','workflow.json').stdout).compilable,true);
});
test('start refuses to overwrite existing workflow or change selection',async t=>{
  const {cwd,run}=await workspace(t);
  await writeFile(join(cwd,'workflow.json'),'original');
  const result=run('start');
  assert.equal(result.status,1);
  assert.equal(JSON.parse(result.stderr).error,'E2401');
  assert.equal(await readFile(join(cwd,'workflow.json'),'utf8'),'original');
  assert.equal(JSON.parse(run('workspace','status').stdout).selected,null);
});
test('start refuses to overwrite a symlink target',{skip:process.platform==='win32'},async t=>{
  const {cwd,run}=await workspace(t);
  await writeFile(join(cwd,'private.json'),'original');
  await symlink('private.json',join(cwd,'workflow.json'));
  assert.equal(JSON.parse(run('start').stderr).error,'E2401');
  assert.equal(await readFile(join(cwd,'private.json'),'utf8'),'original');
});
