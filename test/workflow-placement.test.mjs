import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,access,symlink,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {workflowPlacement} from '../src/workflow-placement.mjs';

async function fixture(t){
 const root=await realpath(await mkdtemp(join(tmpdir(),'a8n-placement-')));
 t.after(()=>rm(root,{recursive:true,force:true}));
 return root;
}
async function source(root,path){
 const parts=path.split('/');
 await mkdir(join(root,...parts.slice(0,-1)),{recursive:true});
 await writeFile(join(root,...parts),'export const service = 1;');
}
test('default is a read-only root workflows recommendation',async t=>{
 const root=await fixture(t),p=await workflowPlacement(root);
 assert.equal(p.requiresSelection,false);
 assert.deepEqual(p.candidates.map(x=>x.directory),['workflows']);
 assert.equal(p.recommended,'w1');
 assert.equal(p.candidates[0].exists,false);
 await assert.rejects(access(join(root,'workflows')),{code:'ENOENT'});
});
test('existing source workflows preferred over creating a duplicate root directory',async t=>{
 const root=await fixture(t);
 await source(root,'src/bmi.ts');
 await mkdir(join(root,'src','workflows'));
 const p=await workflowPlacement(root,{items:[{path:'src/bmi.ts'}]});
 assert.equal(p.candidates.find(c=>c.id===p.recommended).directory,'src/workflows');
});
test('monorepo uses evidenced package and requires choice when requirements span packages',async t=>{
 const root=await fixture(t);
 for(const pkg of ['web','api']){
  await source(root,'apps/'+pkg+'/src/service.ts');
  await writeFile(join(root,'apps',pkg,'package.json'),'{}');
 }
 const single=await workflowPlacement(root,{items:[{path:'apps/web/src/service.ts'}]});
 assert.deepEqual(single.candidates.map(c=>c.directory),['apps/web/workflows','apps/web/src/workflows']);
 assert.equal(single.candidates.find(c=>c.id===single.recommended).directory,'apps/web/workflows');
 const multiple=await workflowPlacement(root,{items:[{path:'apps/web/src/service.ts'},{path:'apps/api/src/service.ts'}]});
 assert.equal(multiple.requiresSelection,true);
 assert.equal(multiple.recommended,null);
 assert.deepEqual(multiple.candidates.map(c=>c.directory),['apps/api/workflows','apps/api/src/workflows','apps/web/workflows','apps/web/src/workflows']);
});
test('paths outside workspace and occupied workflow destinations are excluded',async t=>{
 const root=await fixture(t);
 await writeFile(join(root,'workflows'),'existing file');
 const p=await workflowPlacement(root,{items:[{path:'../outside.ts'},{path:'.a8n/private.ts'},{path:'node_modules/dependency.ts'}]});
 assert.deepEqual(p.candidates,[]);
 assert.equal(p.requiresSelection,true);
});
test('symlinked workflow destination is not proposed',async t=>{
 const root=await fixture(t);
 await mkdir(join(root,'redirect'));
 try{await symlink(join(root,'redirect'),join(root,'workflows'),process.platform==='win32'?'junction':'dir');}
 catch(error){if(['EPERM','EACCES','ENOSYS'].includes(error.code)){t.skip('Symlinks unavailable on this host');return;}throw error;}
 const p=await workflowPlacement(root);
 assert.equal(p.requiresSelection,true);
 assert.deepEqual(p.candidates,[]);
});

test('feature candidates are verified, read-only and leave package default intact',async t=>{
 const root=await fixture(t);
 await source(root,'src/bmi/App.tsx');await source(root,'src/bmi/other.ts');await source(root,'docs/notes.md');await source(root,'workflows/example.ts');
 const p=await workflowPlacement(root,{items:[{path:'src/bmi/App.tsx'},{path:'src/bmi/other.ts'},{path:'docs/notes.md'},{path:'workflows/example.ts'},{path:'src/missing.ts'}]});
 assert.deepEqual(p.candidates.map(c=>c.directory),['workflows','src/bmi/workflows']);
 assert.equal(p.candidates.find(c=>c.id===p.recommended).directory,'workflows');
 assert.equal(p.candidates[1].exists,false);assert.equal(p.candidates[1].evidence.length,2);
 await assert.rejects(access(join(root,'src','bmi','workflows')),{code:'ENOENT'});
});
test('occupied feature child is excluded',async t=>{
 const root=await fixture(t);await source(root,'src/bmi/App.tsx');await writeFile(join(root,'src','bmi','workflows'),'occupied');
 assert.deepEqual((await workflowPlacement(root,{items:[{path:'src/bmi/App.tsx'}]})).candidates.map(c=>c.directory),['workflows']);
});
test('redirected feature child is excluded',async t=>{
 const root=await fixture(t);await source(root,'src/bmi/App.tsx');await mkdir(join(root,'redirect'));
 try{await symlink(join(root,'redirect'),join(root,'src','bmi','workflows'),process.platform==='win32'?'junction':'dir');}
 catch(error){if(['EPERM','EACCES','ENOSYS'].includes(error.code)){t.skip('Symlinks unavailable on this host');return;}throw error;}
 assert.deepEqual((await workflowPlacement(root,{items:[{path:'src/bmi/App.tsx'}]})).candidates.map(c=>c.directory),['workflows']);
});
