// Crash recovery: a child process applies a patch and is killed (process.exit) at a
// chosen stage, so no in-process undo runs. Recovery must then restore exactly
// the original tree, or report conflicts without touching user edits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, rm, readFile, writeFile, readdir, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { previewNative, applyNative, rollbackNative, statusNative } from '../src/native-integration.mjs';

const here=dirname(fileURLToPath(import.meta.url)),FIXTURE=join(here,'..','fixtures','native-nest'),MOD=pathToFileURL(join(here,'..','src','native-integration.mjs')).href;
async function project(t){const root=await mkdtemp(join(tmpdir(),'a8n-crash-'));t.after(()=>rm(root,{recursive:true,force:true}));await cp(FIXTURE,root,{recursive:true});execFileSync('git',['init','-q',root]);return root;}
async function tree(root,dir=root,out={}){for(const e of await readdir(dir,{withFileTypes:true})){if(['.a8n','.git'].includes(e.name))continue;const p=join(dir,e.name);if(e.isDirectory())await tree(root,p,out);else out[relative(root,p).split(sep).join('/')]=createHash('sha256').update(await readFile(p)).digest('hex');}return out;}
const plan={version:2,target:'nestjs-provider',name:'OrderWorkflow',file:'src/orders/order.workflow.ts',input:{file:'src/orders/dto/create-order.dto.ts',symbol:'CreateOrderDto'},output:{file:'src/orders/order.entity.ts',symbol:'Order'},
 services:[{name:'orders',file:'src/orders/orders.service.ts',symbol:'OrdersService'},{name:'payments',file:'src/payments/payments.service.ts',symbol:'PaymentsService'}],
 steps:[{id:'validated',service:'orders',method:'validate',args:[{ref:'input',path:[]}]},{id:'priced',service:'orders',method:'applyDiscount',args:[{ref:'validated',path:[]},{ref:'input',path:['couponCode']}]},
  {id:'payment',service:'payments',method:'charge',args:[{ref:'priced',path:['total']},{ref:'input',path:['currency']},{ref:'input',path:['customerId']}]},{id:'completed',service:'orders',method:'complete',args:[{ref:'priced',path:[]},{ref:'payment',path:[]}]}],
 returns:{ref:'completed',path:[]},module:{file:'src/orders/orders.module.ts',symbol:'OrdersModule'}};
const WF='src/orders/order.workflow.ts',MODULE='src/orders/orders.module.ts',SPEC='src/orders/order.workflow.spec.ts';
// Files are written in preview order: workflow (new), module (modified), spec (new).
const CHILD=`const {applyNative}=await import(process.env.A8N_MOD),c=JSON.parse(process.env.A8N_CASE),fs=await import('node:fs/promises');
await applyNative(c.root,c.plan,c.revision,{onStage:s=>{if(s===c.stage)process.exit(77);},onWritten:c.broken?()=>fs.writeFile(c.broken,"export const n: number = 'x';\\n"):undefined});`;
function crash(root,revision,stage,broken){
 const r=spawnSync(process.execPath,['--input-type=module','-e',CHILD],{env:{...process.env,A8N_MOD:MOD,A8N_CASE:JSON.stringify({root,plan,revision,stage,broken})},encoding:'utf8',timeout:120000});
 assert.equal(r.status,77,'child must die at '+stage+': '+r.stderr);
}
const exists=async p=>readFile(p,'utf8').then(()=>true,()=>false);

const CASES=[
 {stage:'manifest',disk:{[WF]:false,[MODULE]:'before',[SPEC]:false},result:{restored:[],removed:[],skipped:[WF,MODULE,SPEC]}},
 {stage:'file:0',disk:{[WF]:true,[MODULE]:'before',[SPEC]:false},result:{restored:[],removed:[WF],skipped:[MODULE,SPEC]}},
 {stage:'written',disk:{[WF]:true,[MODULE]:'after',[SPEC]:true},result:{restored:[MODULE],removed:[WF,SPEC],skipped:[]}},
 {stage:'undo:1',broken:true,disk:{[WF]:true,[MODULE]:'after',[SPEC]:false},result:{restored:[MODULE],removed:[WF],skipped:[SPEC]}},
];
for(const c of CASES)test('crash at '+c.stage+': status reports the interrupted apply and rollback recovers the exact tree',async t=>{
 const root=await project(t),original=await tree(root),moduleBefore=await readFile(join(root,MODULE),'utf8'),p=await previewNative(root,plan);
 const broken=c.broken?join(root,'src/concurrent-edit.ts'):undefined;
 crash(root,p.revision,c.stage,broken);if(broken)await rm(broken);
 for(const [file,expected] of Object.entries(c.disk)){
  if(file===MODULE)assert.equal(await readFile(join(root,file),'utf8'),expected==='before'?moduleBefore:p.files[1].after,file);
  else assert.equal(await exists(join(root,file)),expected,file);
 }
 const s=await statusNative(root);assert.deepEqual(s.integrations,[]);
 assert.deepEqual(s.recovery,[{revision:p.revision,state:'pending',files:[{path:WF,status:'new'},{path:MODULE,status:'modified'},{path:SPEC,status:'new'}]}]);
 await assert.rejects(applyNative(root,plan,p.revision),e=>e.code==='E2943'&&e.details.state==='pending','re-apply is refused until recovered');
 const r=await rollbackNative(root,p.revision);
 assert.deepEqual(r,{revision:p.revision,state:'rolled-back',...c.result,conflicts:[],backup:'.a8n/backups/'+p.revision});
 assert.deepEqual(await tree(root),original);assert.deepEqual((await statusNative(root)).recovery,[]);
 const again=await applyNative(root,plan,p.revision);assert.equal(again.verification.passed,true,'the same revision applies after recovery');
});

test('recovery leaves user-edited files untouched, reports conflicts, and completes once resolved',async t=>{
 const root=await project(t),original=await tree(root),p=await previewNative(root,plan);
 crash(root,p.revision,'written');
 const edited=p.files[1].after+'// user fix after crash\n';await writeFile(join(root,MODULE),edited);
 const err=await rollbackNative(root,p.revision).catch(e=>e);
 assert.equal(err.code,'E2947');
 assert.deepEqual(err.details,{revision:p.revision,state:'rollback-incomplete',restored:[],removed:[WF,SPEC],skipped:[],conflicts:[MODULE],backup:'.a8n/backups/'+p.revision});
 assert.equal(await readFile(join(root,MODULE),'utf8'),edited);
 assert.deepEqual((await statusNative(root)).recovery.map(x=>x.state),['rollback-incomplete']);
 await writeFile(join(root,MODULE),p.files[1].after);
 const done=await rollbackNative(root,p.revision);
 assert.deepEqual(done,{revision:p.revision,state:'rolled-back',restored:[MODULE],removed:[],skipped:[WF,SPEC],conflicts:[],backup:'.a8n/backups/'+p.revision});
 assert.deepEqual(await tree(root),original);
});

test('a lock left by a dead process is cleared; a live holder is respected',async t=>{
 const root=await project(t),p=await previewNative(root,plan),lock=join(root,'.a8n','native-integration.a8n-edit.lock');
 crash(root,p.revision,'written');
 const dead=spawnSync(process.execPath,['-e','process.stdout.write(String(process.pid))'],{encoding:'utf8'});
 await writeFile(lock,JSON.stringify({pid:Number(dead.stdout),host:(await import('node:os')).hostname()}));
 assert.equal((await rollbackNative(root,p.revision)).state,'rolled-back');
 await writeFile(lock,JSON.stringify({pid:process.ppid||1,host:(await import('node:os')).hostname()}));
 await assert.rejects(applyNative(root,plan,p.revision),{code:'E2811'});
 await writeFile(lock,'not json');await assert.rejects(applyNative(root,plan,p.revision),{code:'E2811'});
 await rm(lock);
});

test('rollback of an applied revision keeps the unsafe-target reason (E2945), not E2947',async t=>{
 const root=await project(t),p=await previewNative(root,plan);await applyNative(root,plan,p.revision);
 const file=join(root,MODULE);await chmod(file,0o444);t.after(()=>chmod(file,0o644).catch(()=>{}));
 await assert.rejects(rollbackNative(root,p.revision),e=>e.code==='E2945'&&/read-only/.test(e.message)&&e.details.file===MODULE);
 await chmod(file,0o644);assert.equal((await rollbackNative(root,p.revision)).state,'rolled-back');
});
