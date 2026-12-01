import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,access,rm,realpath,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Workspace} from '../src/workspace.mjs';
import {previewWorkflowCreation as preview,applyWorkflowCreation as apply} from '../src/workflow-create.mjs';
const sample=JSON.parse(await readFile(new URL('../examples/discount/workflow.json',import.meta.url),'utf8'));
const request=()=>({prompt:'Create a new discount workflow',workflow:{...structuredClone(sample),name:'New Discount'}});
const context={items:[]};
async function fixture(t){
 const root=await realpath(await mkdtemp(join(tmpdir(),'a8n-create-')));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const ws=new Workspace(root);
 await writeFile(join(root,'workflow.json'),JSON.stringify(sample));
 await ws.select('workflow.json');
 return {root,ws};
}
test('preview is read-only; apply creates and selects new file without altering original',async t=>{
 const {root,ws}=await fixture(t),req=request(),before=await readFile(join(root,'workflow.json'));
 const p=await preview(ws,req,context);
 assert.equal(p.path,'workflows/new-discount.json');assert.equal(p.createsDirectory,true);
 await assert.rejects(access(join(root,'workflows')),{code:'ENOENT'});
 assert.equal((await ws.status()).selected,'workflow.json');
 const result=await apply(ws,{...req,revision:p.revision},context);
 assert.equal(result.created,p.path);assert.equal((await ws.status()).selected,p.path);
 assert.deepEqual(JSON.parse(await readFile(join(root,p.path),'utf8')),req.workflow);
 assert.deepEqual(await readFile(join(root,'workflow.json')),before);
 await assert.rejects(apply(ws,{...req,revision:p.revision},context),{code:'E2811'});
});
test('existing workflow names use a unique suffix without overwrites',async t=>{
 const {root,ws}=await fixture(t);await mkdir(join(root,'workflows'));
 await writeFile(join(root,'workflows','new-discount.json'),'original');
 await writeFile(join(root,'workflows','new-discount-2.json'),'second');
 const req=request(),p=await preview(ws,req,context);
 assert.equal(p.path,'workflows/new-discount-3.json');
 await apply(ws,{...req,revision:p.revision},context);
 assert.equal(await readFile(join(root,'workflows','new-discount.json'),'utf8'),'original');
 assert.equal(await readFile(join(root,'workflows','new-discount-2.json'),'utf8'),'second');
});
test('stale collisions, changed selection and altered payload reject without writes',async t=>{
 const {root,ws}=await fixture(t),req=request();await mkdir(join(root,'workflows'));
 const p=await preview(ws,req,context);
 await writeFile(join(root,p.path),'external');
 await assert.rejects(apply(ws,{...req,revision:p.revision},context),{code:'E2811'});
 assert.equal(await readFile(join(root,p.path),'utf8'),'external');
 const p2=await preview(ws,req,context);
 await ws.select(p.path);
 await assert.rejects(apply(ws,{...req,revision:p2.revision},context),{code:'E2811'});
 await ws.select('workflow.json');
 await assert.rejects(apply(ws,{...req,workflow:{...req.workflow,name:'Other'},revision:p2.revision},context),{code:'E2811'});
 await assert.rejects(access(join(root,'workflows','other.json')),{code:'ENOENT'});
});
test('monorepo choices require candidate IDs and reject raw path injection',async t=>{
 const {root,ws}=await fixture(t);
 for(const name of ['web','api']){
  await mkdir(join(root,name,'src'),{recursive:true});
  await writeFile(join(root,name,'package.json'),'{}');await writeFile(join(root,name,'src','index.ts'),'export const x=1;');
 }
 const ctx={items:[{path:'web/src/index.ts'},{path:'api/src/index.ts'}]},req=request();
 const p=await preview(ws,req,ctx);assert.equal(p.requiresSelection,true);
 const id=p.placement.candidates.find(c=>c.package==='web').id;
 await assert.rejects(preview(ws,{...req,candidateId:'../escape'},ctx),{code:'E2800'});
 await assert.rejects(preview(ws,{...req,path:'../escape'},ctx),{code:'E2400'});
 const chosen=await preview(ws,{...req,candidateId:id},ctx);assert.equal(chosen.path,'web/workflows/new-discount.json');
 await apply(ws,{...req,candidateId:id,revision:chosen.revision},ctx);
 await assert.rejects(access(join(root,'api','workflows')),{code:'ENOENT'});
});
test('invalid workflow, unsafe name, missing confirmation, cancellation preserve selection',async t=>{
 const {root,ws}=await fixture(t),req=request();
 await assert.rejects(preview(ws,{...req,workflow:{name:'Invalid',nodes:[],connections:{}}},context),{code:'E1400'});
 await assert.rejects(preview(ws,{...req,workflow:{...req.workflow,name:'CON'}},context),{code:'E2400'});
 await assert.rejects(apply(ws,req,context),{code:'E2403'});
 const p=await preview(ws,req,context);
 const ctrl=new AbortController();ctrl.abort();
 await assert.rejects(apply(ws,{...req,revision:p.revision},context,{signal:ctrl.signal}),{name:'AbortError'});
 await assert.rejects(access(join(root,'workflows')),{code:'ENOENT'});
 assert.equal((await ws.status()).selected,'workflow.json');
});
test('concurrent apply of one revision succeeds once and never overwrites',async t=>{
 const {root,ws}=await fixture(t),req=request(),p=await preview(ws,req,context);
 const results=await Promise.allSettled([apply(ws,{...req,revision:p.revision},context),apply(ws,{...req,revision:p.revision},context)]);
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
 assert.ok(['E2802','E2811'].includes(results.find(x=>x.status==='rejected').reason.code));
 assert.deepEqual(JSON.parse(await readFile(join(root,p.path),'utf8')),req.workflow);
});
test('redirected destination is rejected after preview',async t=>{
 const {root,ws}=await fixture(t),req=request(),p=await preview(ws,req,context);
 await mkdir(join(root,'target'));
 try{await symlink(join(root,'target'),join(root,'workflows'),process.platform==='win32'?'junction':'dir');}
 catch(e){if(['EPERM','EACCES','ENOSYS'].includes(e.code)){t.skip('Symlinks unavailable');return;}throw e;}
 await assert.rejects(apply(ws,{...req,revision:p.revision},context),{code:'E2811'});
 await assert.rejects(access(join(root,'target','new-discount.json')),{code:'ENOENT'});
 assert.equal((await ws.status()).selected,'workflow.json');
});

test('portable workflow naming reserves existing case variants across platforms',async t=>{
 const {root,ws}=await fixture(t);await mkdir(join(root,'workflows'));
 await writeFile(join(root,'workflows','New-Discount.JSON'),'original');
 await mkdir(join(root,'workflows','NEW-DISCOUNT-2.json'));
 const req=request(),p=await preview(ws,req,context);
 assert.equal(p.path,'workflows/new-discount-3.json');
 await writeFile(join(root,'workflows','New-Discount-3.JSON'),'external');
 await assert.rejects(apply(ws,{...req,revision:p.revision},context),{code:'E2811'});
 assert.equal(await readFile(join(root,'workflows','New-Discount-3.JSON'),'utf8'),'external');
 assert.equal((await ws.status()).selected,'workflow.json');
 const refreshed=await preview(ws,req,context);
 assert.equal(refreshed.path,'workflows/new-discount-4.json');
 await apply(ws,{...req,revision:refreshed.revision},context);
 assert.equal(await readFile(join(root,'workflows','New-Discount.JSON'),'utf8'),'original');
 assert.equal((await ws.status()).selected,refreshed.path);
});

test('explicit feature placement creates only the reviewed workflows child',async t=>{
 const {root,ws}=await fixture(t),req=request();
 await mkdir(join(root,'src','bmi'),{recursive:true});
 await writeFile(join(root,'src','bmi','App.tsx'),'export const app = 1;');
 const ctx={items:[{path:'src/bmi/App.tsx'}]};
 const initial=await preview(ws,req,ctx);
 const feature=initial.placement.candidates.find(c=>c.directory==='src/bmi/workflows');
 assert.ok(feature);assert.equal(feature.exists,false);
 const chosen={...req,candidateId:feature.id};
 const p=await preview(ws,chosen,ctx);
 assert.equal(p.path,'src/bmi/workflows/new-discount.json');
 await assert.rejects(access(join(root,'src','bmi','workflows')),{code:'ENOENT'});
 assert.equal((await ws.status()).selected,'workflow.json');
 await apply(ws,{...chosen,revision:p.revision},ctx);
 assert.equal((await ws.status()).selected,p.path);
 assert.deepEqual(JSON.parse(await readFile(join(root,p.path),'utf8')),req.workflow);
 assert.equal(await readFile(join(root,'src','bmi','App.tsx'),'utf8'),'export const app = 1;');
 await assert.rejects(access(join(root,'workflows')),{code:'ENOENT'});
});
