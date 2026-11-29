import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, rm, readFile, writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { previewNative, applyNative, updateNative, statusNative, rollbackNative, sourceGraphNative } from '../src/native-integration.mjs';
import { merge3 } from '../src/native-sync.mjs';
import { runGeneratedSpec } from '../src/native-verify.mjs';

const FIXTURE=join(dirname(fileURLToPath(import.meta.url)),'..','fixtures','native-nest');
async function project(t){const root=await mkdtemp(join(tmpdir(),'a8n-sync-'));t.after(()=>rm(root,{recursive:true,force:true}));await cp(FIXTURE,root,{recursive:true});execFileSync('git',['init','-q',root]);return root;}
const plan=(coupon={ref:'input',path:['couponCode']})=>({version:2,target:'nestjs-provider',name:'OrderWorkflow',file:'src/orders/order.workflow.ts',input:{file:'src/orders/dto/create-order.dto.ts',symbol:'CreateOrderDto'},output:{file:'src/orders/order.entity.ts',symbol:'Order'},
 services:[{name:'orders',file:'src/orders/orders.service.ts',symbol:'OrdersService'},{name:'payments',file:'src/payments/payments.service.ts',symbol:'PaymentsService'}],
 steps:[{id:'validated',service:'orders',method:'validate',args:[{ref:'input',path:[]}]},{id:'priced',service:'orders',method:'applyDiscount',args:[{ref:'validated',path:[]},coupon]},
  {id:'payment',service:'payments',method:'charge',args:[{ref:'priced',path:['total']},{ref:'input',path:['currency']},{ref:'input',path:['customerId']}]},{id:'completed',service:'orders',method:'complete',args:[{ref:'priced',path:[]},{ref:'payment',path:[]}]}],
 returns:{ref:'completed',path:[]},module:{file:'src/orders/orders.module.ts',symbol:'OrdersModule'}});
const WF='src/orders/order.workflow.ts',SPEC='src/orders/order.workflow.spec.ts';
async function applied(t){const root=await project(t),p=await previewNative(root,plan());await applyNative(root,plan(),p.revision);return {root,p};}
const OLD_LINE='    const priced = await this.orders.applyDiscount(validated, input.couponCode);';
const NEW_LINE="    const priced = await this.orders.applyDiscount(validated, 'SPRING');";

test('three-way merge: disjoint edits merge, identical edits collapse, overlapping edits conflict',()=>{
 const base='a\nb\nc\nd\ne\n';
 assert.deepEqual(merge3(base,'top\na\nb\nc\nd\ne\n','a\nb\nc\nd\nE\n'),{text:'top\na\nb\nc\nd\nE\n',conflicts:[]});
 assert.deepEqual(merge3(base,'a\nB\nc\nd\ne\n','a\nB\nc\nd\ne\n'),{text:'a\nB\nc\nd\ne\n',conflicts:[]});
 assert.deepEqual(merge3(base,'a\nX\nc\nd\ne\n','a\nY\nc\nd\ne\n'),{conflicts:[{base:[2,2],ours:1,theirs:1}]});
 assert.deepEqual(merge3(base,'a\nb\nours\nc\nd\ne\n','a\nb\ntheirs\nc\nd\ne\n'),{conflicts:[{base:[3,2],ours:1,theirs:1}]});
 assert.deepEqual(merge3(base,base,'a\nb\nc\nd\ne'),{text:'a\nb\nc\nd\ne',conflicts:[]},'missing final newline is preserved');
 assert.deepEqual(merge3('x\n','x\n','x\n'),{text:'x\n',conflicts:[]});
});

test('status reports in-sync, user-edited, missing and stale-plan with precise diagnostics',async t=>{
 const {root,p}=await applied(t);
 const record=JSON.parse(await readFile(join(root,'.a8n/integrations',(await import('node:crypto')).createHash('sha256').update(WF).digest('hex')+'.json'),'utf8'));
 assert.equal(record.revision,p.revision);assert.deepEqual(record.files.map(f=>[f.path,f.role]),[[WF,'workflow'],['src/orders/orders.module.ts','module'],[SPEC,'spec']]);assert.equal(record.files[0].content,p.files[0].after);assert.equal('appliedAt' in record,false);
 assert.deepEqual(await statusNative(root),{integrations:[{file:WF,revision:p.revision,state:'in-sync',files:[{path:WF,role:'workflow',state:'in-sync'},{path:'src/orders/orders.module.ts',role:'module',state:'tracked'},{path:SPEC,role:'spec',state:'in-sync'}],diagnostics:[],changes:[],stale:false}],recovery:[]});
 const svc=join(root,'src/payments/payments.service.ts'),original=await readFile(svc,'utf8');
 await writeFile(svc,original.replace('async charge(amount: number,','async charge(amount: string,').replace("id: customerId + ':' + amount, amount,","id: customerId + ':' + amount, amount: Number(amount),"));
 const stale=(await statusNative(root)).integrations[0];
 assert.equal(stale.state,'stale-plan');assert.deepEqual(stale.diagnostics,[{code:'TYPE_MISMATCH',step:'payment',param:0,expected:'string',actual:'number'}]);
 await writeFile(svc,original);
 await writeFile(join(root,WF),p.files[0].after.replace(OLD_LINE,OLD_LINE+' // reviewed'));
 assert.equal((await statusNative(root)).integrations[0].state,'user-edited');
 await unlink(join(root,WF));assert.equal((await statusNative(root)).integrations[0].state,'missing');
});

test('re-applying over a user-edited generated file is refused with the exact diff',async t=>{
 const {root,p}=await applied(t);await writeFile(join(root,WF),p.files[0].after.replace(OLD_LINE,OLD_LINE+' // reviewed'));
 const err=await previewNative(root,plan()).catch(e=>e);
 assert.equal(err.code,'E2943');assert.equal(err.details.state,'user-edited');
 assert.equal(err.details.diff,`--- a/${WF}
+++ b/${WF}
@@ -13,7 +13,7 @@
${' '}
   async execute(input: CreateOrderDto): Promise<Order> {
     const validated = await this.orders.validate(input);
-${OLD_LINE}
+${OLD_LINE} // reviewed
     const payment = await this.payments.charge(
       priced.total,
       input.currency,
`);
 assert.equal(await readFile(join(root,WF),'utf8'),p.files[0].after.replace(OLD_LINE,OLD_LINE+' // reviewed'));
});

test('update merges user edits with a re-planned workflow, applies, and rolls back to the user version',async t=>{
 const {root,p}=await applied(t),userText='// Reviewed by the payments team.\n'+p.files[0].after;
 await writeFile(join(root,WF),userText);
 const next=plan({literal:'SPRING'}),u=await updateNative(root,next);
 assert.equal(u.verification.passed,true,JSON.stringify(u.verification));assert.deepEqual(u.conflicts,[]);
 assert.deepEqual(u.files.map(f=>[f.path,f.status,!!f.merged]),[[WF,'modified',true],[SPEC,'modified',false]]);
 const expected='// Reviewed by the payments team.\n'+p.files[0].after.replace(OLD_LINE,NEW_LINE);
 assert.equal(u.files[0].before,userText);assert.equal(u.files[0].after,expected);
 assert.equal(u.files[0].diff,`--- a/${WF}
+++ b/${WF}
@@ -14,7 +14,7 @@
${' '}
   async execute(input: CreateOrderDto): Promise<Order> {
     const validated = await this.orders.validate(input);
-${OLD_LINE}
+${NEW_LINE}
     const payment = await this.payments.charge(
       priced.total,
       input.currency,
`);
 const done=await updateNative(root,next,u.revision);assert.equal(done.verification.passed,true);
 assert.equal(await readFile(join(root,WF),'utf8'),expected);
 const disk={plan:next,files:[{path:WF,role:'workflow',after:expected},{path:SPEC,role:'spec',after:await readFile(join(root,SPEC),'utf8')}]};
 assert.equal((await runGeneratedSpec(disk)).passed,1,'updated spec passes against the updated workflow');
 const st=(await statusNative(root)).integrations[0];assert.equal(st.revision,u.revision);assert.equal(st.state,'user-edited');assert.deepEqual(st.changes,[]);
 await assert.rejects(updateNative(root,next,u.revision),{code:'E2943'});
 await rollbackNative(root,u.revision);
 assert.equal(await readFile(join(root,WF),'utf8'),userText);assert.equal((await statusNative(root)).integrations[0].revision,p.revision);
 // The original revision cannot be rolled back over the user's edit until the user reverts it.
 await assert.rejects(rollbackNative(root,p.revision),{code:'E2947'});
 await writeFile(join(root,WF),p.files[0].after);await rollbackNative(root,p.revision);assert.deepEqual(await statusNative(root),{integrations:[],recovery:[]});
});

test('overlapping user and plan edits conflict and are never written',async t=>{
 const {root,p}=await applied(t),userText=p.files[0].after.replace(OLD_LINE,'    const priced = await this.orders.applyDiscount(validated, input.couponCode ?? \'VIP\');');
 await writeFile(join(root,WF),userText);
 const u=await updateNative(root,plan({literal:'SPRING'}));
 assert.equal(u.verification.passed,false);assert.deepEqual(u.conflicts,[{path:WF,base:[16,16],ours:1,theirs:1}]);
 assert.ok(u.diagnostics.some(d=>d.code==='MERGE_CONFLICT'&&d.file===WF));assert.ok(!u.files.some(f=>f.path===WF));
 await assert.rejects(updateNative(root,plan({literal:'SPRING'}),u.revision),{code:'E2946'});
 assert.equal(await readFile(join(root,WF),'utf8'),userText);
 await assert.rejects(updateNative(root,{...plan(),file:'src/orders/other.workflow.ts'}),{code:'E2943'});
});

test('source-to-graph adopts supported literal edits, updates spec and rolls back without losing hand edits',async t=>{
 const {root,p}=await applied(t),file=join(root,WF),source=p.files[0].after.replace(OLD_LINE,NEW_LINE);
 await writeFile(file,source);const imported=await sourceGraphNative(root,WF);
 assert.deepEqual(imported.diagnostics,[]);assert.equal(imported.preview.verification.passed,true);
 assert.deepEqual(imported.preview.plan.steps[1].args[1],{literal:'SPRING'});
 assert.equal(imported.preview.files.find(f=>f.path===WF).adopted,true);
 assert.equal(await readFile(file,'utf8'),source);
 const u=await updateNative(root,imported.preview.plan,imported.preview.revision);
 assert.equal((await statusNative(root)).integrations[0].state,'in-sync');
 assert.equal(await readFile(file,'utf8'),source);await rollbackNative(root,u.revision);
 assert.equal(await readFile(file,'utf8'),source);assert.equal((await statusNative(root)).integrations[0].revision,p.revision);
});
test('source-to-graph rejects unrepresentable wrapper or executable edits without writes',async t=>{
 const {root,p}=await applied(t),file=join(root,WF);
 for(const source of [p.files[0].after.replace(OLD_LINE,OLD_LINE.replace('input.couponCode',"input.couponCode ?? 'VIP'")),p.files[0].after.replace('export class OrderWorkflow','export class OrderWorkflow extends Object')]){
  await writeFile(file,source);const result=await sourceGraphNative(root,WF);assert.equal(result.preview,null);assert.ok(result.diagnostics.length);assert.equal(await readFile(file,'utf8'),source);
 }
});
