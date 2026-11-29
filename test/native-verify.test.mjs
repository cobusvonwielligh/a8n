import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { previewNative, applyNative, planNative, retrievalFeedback } from '../src/native-integration.mjs';
import { retrieveProject } from '../src/project-index.mjs';
import { fakeRun, runGeneratedSpec } from '../src/native-verify.mjs';

const here=dirname(fileURLToPath(import.meta.url)),FIXTURE=join(here,'..','fixtures','native-nest');
async function project(t){const root=await mkdtemp(join(tmpdir(),'a8n-verify-'));t.after(()=>rm(root,{recursive:true,force:true}));await cp(FIXTURE,root,{recursive:true});execFileSync('git',['init','-q',root]);return root;}
const svc=[{name:'orders',file:'src/orders/orders.service.ts',symbol:'OrdersService'},{name:'payments',file:'src/payments/payments.service.ts',symbol:'PaymentsService'}];
const core=[{id:'validated',service:'orders',method:'validate',args:[{ref:'input',path:[]}]},{id:'priced',service:'orders',method:'applyDiscount',args:[{ref:'validated',path:[]},{ref:'input',path:['couponCode']}]}];
const charge={id:'payment',service:'payments',method:'charge',args:[{ref:'priced',path:['total']},{ref:'input',path:['currency']},{ref:'input',path:['customerId']}]};
const complete={id:'completed',service:'orders',method:'complete',args:[{ref:'priced',path:[]},{ref:'payment',path:[]}]};
const base=extra=>({version:2,target:'nestjs-provider',name:'OrderWorkflow',file:'src/orders/order.workflow.ts',input:{file:'src/orders/dto/create-order.dto.ts',symbol:'CreateOrderDto'},output:{file:'src/orders/order.entity.ts',symbol:'Order'},services:structuredClone(svc),steps:structuredClone([...core,charge,complete]),returns:{ref:'completed',path:[]},module:{file:'src/orders/orders.module.ts',symbol:'OrdersModule'},...extra});
function fakes(log,{approved=true,priority=false}={}){
 return {orders:{validate:async d=>{log.push(['orders.validate',d]);return {v:'validated'};},applyDiscount:async(o,c)=>{log.push(['orders.applyDiscount',o,c]);return {total:90};},isPriority:o=>{log.push(['orders.isPriority',o]);return priority;},complete:async(o,p)=>{log.push(['orders.complete',o,p]);return {id:'order-1'};}},
  payments:{charge:async(...a)=>{log.push(['payments.charge',...a]);return {id:'pay-1',approved};},refund:async id=>{log.push(['payments.refund',id]);}}};
}
const INPUT={customerId:'cust-7',currency:'EUR',couponCode:'SAVE10',items:[]};

test('fake-run executes the transpiled provider with DI metadata order and planned data flow',async t=>{
 const root=await project(t),p=await previewNative(root,base());assert.equal(p.verification.passed,true);
 const log=[],run=await fakeRun(p,{input:INPUT,fakes:fakes(log)});
 assert.deepEqual(run.injected,['orders','payments']);assert.deepEqual(run.result,{id:'order-1'});
 assert.deepEqual(log,[['orders.validate',INPUT],['orders.applyDiscount',{v:'validated'},'SAVE10'],['payments.charge',90,'EUR','cust-7'],['orders.complete',{total:90},{id:'pay-1',approved:true}]]);
});

test('the generated spec passes under the fake runtime and fails when the workflow is mutated',async t=>{
 const root=await project(t),p=await previewNative(root,base());
 assert.deepEqual(await runGeneratedSpec(p),{total:1,passed:1,results:[{name:'calls services in plan order with planned arguments',passed:true}]});
 const mutate=(from,to)=>{const q=structuredClone(p);const w=q.files.find(f=>f.role==='workflow');assert.ok(w.after.includes(from));w.after=w.after.replace(from,to);return q;};
 for(const bad of [mutate('      input.currency,\n      input.customerId,','      input.customerId,\n      input.currency,'),
  mutate('    const completed = await this.orders.complete(priced, payment);','    const completed = await this.orders.complete(priced, payment);\n    await this.orders.validate(input);'),
  mutate('    return completed;','    return priced as never;'),
  mutate('    private readonly orders: OrdersService,','    private readonly orders: PaymentsService,')]){
  const r=await runGeneratedSpec(bad);assert.equal(r.passed,0,JSON.stringify(r));
 }
});

const conditional=()=>base({spec:true,steps:[...structuredClone(core),{id:'priority',service:'orders',method:'isPriority',args:[{ref:'priced',path:[]}]},structuredClone(charge),
 {id:'declined',when:{left:{ref:'payment',path:['approved']},op:'falsy'},then:[{id:'refunded',service:'payments',method:'refund',args:[{ref:'payment',path:['id']}]}]},
 {id:'routing',when:{left:{ref:'priority',path:[]},op:'truthy'},then:[{id:'flagged',service:'payments',method:'refund',args:[{literal:'priority-review'}]}],else:[{id:'regular',service:'payments',method:'refund',args:[{ref:'input',path:['customerId']}]}]},
 structuredClone(complete)]});
const CONDITIONAL_BODY=`  async execute(input: CreateOrderDto): Promise<Order> {
    const validated = await this.orders.validate(input);
    const priced = await this.orders.applyDiscount(validated, input.couponCode);
    const priority = this.orders.isPriority(priced);
    const payment = await this.payments.charge(
      priced.total,
      input.currency,
      input.customerId,
    );
    if (!payment.approved) {
      await this.payments.refund(payment.id);
    }
    if (priority) {
      await this.payments.refund('priority-review');
    } else {
      await this.payments.refund(input.customerId);
    }
    const completed = await this.orders.complete(priced, payment);
    return completed;
  }
}
`;
test('when guards emit typed if/else, skip await for sync methods, and select branches at runtime',async t=>{
 const root=await project(t),p=await previewNative(root,conditional());
 assert.equal(p.verification.passed,true,JSON.stringify(p.verification));assert.ok(p.code.endsWith(CONDITIONAL_BODY),p.code);
 assert.deepEqual(p.files.map(f=>f.role),['workflow','module']);assert.ok(p.review.some(r=>r.code==='SPEC_CONDITIONAL'));
 for(const [opts,expected] of [[{approved:true,priority:false},[['payments.refund','cust-7']]],[{approved:false,priority:true},[['payments.refund','pay-1'],['payments.refund','priority-review']]]]){
  const log=[];await fakeRun(p,{input:INPUT,fakes:fakes(log,opts)});assert.deepEqual(log.filter(l=>l[0]==='payments.refund'),expected);
 }
});

test('conditions are typechecked and branch results are scoped',async t=>{
 const root=await project(t),cases=[
  [p=>{p.steps[4].when={left:{ref:'input',path:['currency']},op:'truthy'};},{code:'CONDITION_NOT_BOOLEAN',step:'declined',param:'left',expected:'boolean',actual:'string'}],
  [p=>{p.steps[4].when={left:{ref:'input',path:['currency']},op:'<',right:{literal:3}};},{code:'CONDITION_NOT_NUMBER',step:'declined',param:'left',expected:'number',actual:'string'}],
  [p=>{p.steps[4].when={left:{ref:'priced',path:['total']},op:'===',right:{literal:'x'}};},{code:'CONDITION_INCOMPARABLE',step:'declined',expected:'number',actual:'"x"'}],
  [p=>{p.steps[6].args[1]={ref:'refunded',path:[]};},{code:'OUT_OF_SCOPE',step:'completed',param:1,ref:'refunded'}],
 ];
 for(const [mutate,expected] of cases){const p=conditional();mutate(p);const r=await previewNative(root,p);assert.equal(r.verification.passed,false);assert.deepEqual(r.diagnostics[0],expected);}
});

test('function target (v2) fake-runs with literal arguments and real type names',async t=>{
 const root=await project(t),p=base({target:'function',name:'placeOrder',module:undefined});delete p.module;
 const r=await previewNative(root,p);assert.equal(r.verification.passed,true,JSON.stringify(r.verification));
 assert.ok(r.code.startsWith("import type { PaymentsService } from '../payments/payments.service';\nimport type { CreateOrderDto } from './dto/create-order.dto';\nimport type { Order } from './order.entity';\nimport type { OrdersService } from './orders.service';\n"),r.code);
 assert.ok(r.code.includes('export async function placeOrder(\n  input: CreateOrderDto,\n  services: { orders: OrdersService; payments: PaymentsService },\n): Promise<Order> {\n'),r.code);
 const log=[];assert.deepEqual((await fakeRun(r,{input:INPUT,fakes:fakes(log)})).result,{id:'order-1'});assert.equal(log.length,4);
});

test('planNative re-retrieves context from checker feedback before the next attempt',async t=>{
 const root=await project(t),queries=[];let calls=0;
 const retrieve=(index,prompt,options)=>{queries.push(options?.feedback??null);return retrieveProject(index,prompt,options);};
 const provider={complete:async(_s,user)=>{calls++;const d=JSON.parse(user);if(calls===1){const p=base();p.steps[0].method='check';return JSON.stringify(p);}assert.equal(d.diagnostic.code,'TYPECHECK');assert.deepEqual(d.diagnostic.binding,[{code:'UNKNOWN_METHOD',step:'validated',method:'check'}]);return JSON.stringify(base());}};
 const r=await planNative(provider,root,'validate an order, apply a discount, process payment and store the completed order using OrdersModule',{retrieve});
 assert.equal(r.verification.passed,true);assert.equal(calls,2);
 assert.deepEqual(queries,[null,{unresolved:['OrdersService.check'],diagnostics:[{code:'UNKNOWN_METHOD',symbol:'OrdersService.check'}],exclude:[]}]);
});

test('retrieval feedback is bounded, typed and source-free',()=>{
 const p=base(),f=retrievalFeedback(p,[{code:'TYPE_MISMATCH',step:'payment',param:0,expected:'number',actual:'string'},{code:'NOT_EXPORTED',role:'service',service:'payments',symbol:'LegacyGateway',file:'src/payments/legacy-gateway.ts'},{code:'X',symbol:'a b; rm -rf'}],[{code:2322,file:'src/x.ts',line:3},{code:'bad'}]);
 assert.deepEqual(f,{unresolved:['LegacyGateway'],diagnostics:[{code:'TYPE_MISMATCH'},{code:'NOT_EXPORTED',symbol:'LegacyGateway',file:'src/payments/legacy-gateway.ts'},{code:'X'},{code:2322,file:'src/x.ts'}],exclude:[]});
});

test('preview and apply shapes are accepted by the VS Code integration review adapter',async t=>{
 let review;try{review=createRequire(import.meta.url)('../extensions/vscode/integration-review.cjs');}catch{t.skip('integration review adapter not present on this branch');return;}
 const root=await project(t),p=JSON.parse(JSON.stringify(await previewNative(root,base({module:{file:'src/orders/orders.module.ts',symbol:'OrdersModule',exports:true}}))));
 assert.deepEqual(review.integrationFiles(p).map(f=>[f.path,f.status,typeof f.before]),[['src/orders/order.workflow.ts','new','undefined'],['src/orders/orders.module.ts','modified','string'],['src/orders/order.workflow.spec.ts','new','undefined']]);
 assert.deepEqual(review.previewSummary(p),{file:'src/orders/order.workflow.ts',files:[{path:'src/orders/order.workflow.ts',status:'new'},{path:'src/orders/orders.module.ts',status:'modified'},{path:'src/orders/order.workflow.spec.ts',status:'new'}],steps:['orders.validate','orders.applyDiscount','payments.charge','orders.complete'],passed:true,diagnostics:0});
 const text=review.reviewText(p);assert.equal(text.language,'diff');assert.ok(text.content.includes('+    OrderWorkflow,\n'));
 const applied=JSON.parse(JSON.stringify(await applyNative(root,base({module:{file:'src/orders/orders.module.ts',symbol:'OrdersModule',exports:true}}),p.revision)));
 assert.equal(review.applySummary(applied,p),'Integration applied: 3 reviewed files · backup retained');
 const v1=JSON.parse(JSON.stringify(await previewNative(root,{version:1,name:'run',file:'src/orders/run.workflow.ts',input:{file:'src/orders/order.entity.ts',symbol:'ValidatedOrder'},services:[svc[0]],steps:[{id:'v',service:'orders',method:'applyDiscount',args:[{ref:'input',path:[]}]}],returns:{ref:'v',path:[]}})));
 assert.deepEqual(review.reviewText(v1),{language:'typescript',content:v1.code});
 // Rollback after a failed post-apply typecheck is reported as error E2944 whose details carry rolledBack.
 const root2=await project(t),q=await previewNative(root2,base());
 const err=await applyNative(root2,base(),q.revision,{onWritten:()=>writeFile(join(root2,'src/x.ts'),"export const n: number = '';\n")}).catch(e=>e);
 assert.equal(err.code,'E2944');assert.equal(review.applySummary(err.details,q),'Integration rolled back. No successful application reported.');
});
