import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, cp, rm, access, symlink, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildFile } from '../src/project.mjs';
import { hash } from '../src/util.mjs';
const fixture=fileURLToPath(new URL('../examples/discount/workflow.json',import.meta.url));
test('auto formatting without local Prettier leaves deterministic output unchanged',async t=>{
 const root=await mkdtemp(join(tmpdir(),'a8n-format-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const output=join(root,'generated');const {manifest}=await buildFile(fixture,output,{format:'auto',formatRoot:root});assert.equal(manifest.formatter,undefined);
 await assert.rejects(buildFile(fixture,output,{format:'prettier',formatRoot:root}),{code:'E2910'});
});
test('actual local Prettier follows project config, preserves source maps and protects edits',async t=>{
 const packageDir=fileURLToPath(new URL('../node_modules/prettier/',import.meta.url));
 try{await access(packageDir);}catch{assert.ok(!process.env.A8N_REQUIRE_PRETTIER_TEST,'CI must install Prettier');t.skip('Local Prettier not installed');return;}
 const root=await mkdtemp(join(tmpdir(),'a8n-format-'));t.after(()=>rm(root,{recursive:true,force:true}));
 await mkdir(join(root,'node_modules'));await cp(packageDir,join(root,'node_modules','prettier'),{recursive:true});
 await writeFile(join(root,'.prettierrc.json'),JSON.stringify({singleQuote:true,semi:false,tabWidth:4}));
 const output=join(root,'generated'),opts={format:'prettier',formatRoot:root,framework:'express'};
 const {manifest}=await buildFile(fixture,output,opts);assert.equal(manifest.formatter.name,'prettier');
 for(const name of Object.keys(manifest.artifacts)){const code=await readFile(join(output,name),'utf8');assert.equal(hash(code),manifest.artifacts[name]);assert.doesNotMatch(code,/A8N_MAP_/);}
 const js=await readFile(join(output,'workflow.mjs'),'utf8');assert.match(js,/\n {4}if /);
 for(const m of manifest.sourceMap)assert.ok(js.split('\n')[m.jsLine-1]?.trim(),m.nodeName);
 const {runWorkflow}=await import(pathToFileURL(join(output,'workflow.mjs')).href);assert.equal(runWorkflow({body:{amount:1500}}).body.total,1350);
 assert.equal((await buildFile(fixture,output,{...opts,diff:true})).patch,'');
 await writeFile(join(output,'workflow.mjs'),js+'// user edit\n');await assert.rejects(buildFile(fixture,output,opts),{code:'E2300'});
});

test('formatting accepts canonical and aliased project paths but rejects escape junctions',async t=>{
 const parent=await mkdtemp(join(tmpdir(),'a8n-format-alias-'));t.after(()=>rm(parent,{recursive:true,force:true}));
 const project=join(parent,'project'),alias=join(parent,'alias'),outside=join(parent,'outside');
 await mkdir(project);await mkdir(outside);
 await symlink(project,alias,process.platform==='win32'?'junction':'dir');
 await symlink(outside,join(project,'escape'),process.platform==='win32'?'junction':'dir');
 const real=await realpath(project);
 // A diff preview can target a directory that does not exist yet.
 const before=await buildFile(fixture,join(alias,'new','generated'),{format:'auto',formatRoot:alias,diff:true});assert.ok(before.patch.length);
 await assert.rejects(access(join(project,'new')),{code:'ENOENT'});
 const result=await buildFile(fixture,join(real,'generated'),{format:'auto',formatRoot:alias});assert.ok(result.manifest);
 await assert.rejects(buildFile(fixture,join(alias,'escape','generated'),{format:'auto',formatRoot:alias,diff:true}),{code:'E2910'});
 await assert.rejects(buildFile(fixture,join(outside,'generated'),{format:'auto',formatRoot:alias,diff:true}),{code:'E2910'});
});
