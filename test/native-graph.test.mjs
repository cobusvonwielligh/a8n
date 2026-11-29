import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { planGraph, graphToPlan } from '../src/native-graph.mjs';
import { normalizePlan } from '../src/native-plan.mjs';

const FIXTURE=join(dirname(fileURLToPath(import.meta.url)),'..','fixtures','native-nest');
const svc=[{name:'orders',file:'src/orders/orders.service.ts',symbol:'OrdersService'},{name:'payments',file:'src/payments/payments.service.ts',symbol:'PaymentsService'}];
const small=()=>({version:2,target:'nestjs-provider',name:'OrderWorkflow',file:'src/orders/order.workflow.ts',input:{file:'src/orders/dto/create-order.dto.ts',symbol:'CreateOrderDto'},services:structuredClone(svc),
 steps:[{id:'validated',service:'orders',method:'validate',args:[{ref:'input',path:[]}]},
  {id:'check',when:{left:{ref:'validated',path:['subtotal']},op:'>',right:{literal:0}},then:[{id:'paid',service:'payments',method:'charge',args:[{ref:'validated',path:['subtotal']},{literal:'EUR'},{ref:'input',path:['customerId']}]}]}],
 returns:{ref:'validated',path:[]}});

test('planGraph produces the documented deterministic shape',()=>{
 assert.deepEqual(planGraph(small()),{version:1,
  meta:{version:2,target:'nestjs-provider',name:'OrderWorkflow',file:'src/orders/order.workflow.ts',input:{file:'src/orders/dto/create-order.dto.ts',symbol:'CreateOrderDto'},services:svc.map(s=>({...s})),spec:true},
  nodes:[{id:'input',kind:'input',label:'CreateOrderDto'},
   {id:'validated',kind:'call',label:'orders.validate',service:'orders',method:'validate',arity:1,literals:[]},
   {id:'check',kind:'guard',label:'validated.subtotal > 0',op:'>',literals:[{port:'right',value:0}]},
   {id:'paid',kind:'call',label:'payments.charge',service:'payments',method:'charge',arity:3,literals:[{port:'arg:1',value:'EUR'}]},
   {id:'return',kind:'return',label:'return',literals:[]}],
  edges:[{from:'input',to:'validated',port:'next'},{from:'input',to:'validated',port:'arg:0',path:[]},{from:'validated',to:'check',port:'next'},{from:'validated',to:'check',port:'left',path:['subtotal']},
   {from:'check',to:'paid',port:'then'},{from:'validated',to:'paid',port:'arg:0',path:['subtotal']},{from:'input',to:'paid',port:'arg:2',path:['customerId']},
   {from:'validated',to:'return',port:'value',path:[]},{from:'check',to:'return',port:'next'}]});
});

// Seeded generator of structurally valid plans (not necessarily well-typed).
function rng(seed){return ()=>{seed=(seed*1103515245+12345)%2147483648;return seed/2147483648;};}
function randomPlan(r){
 const pick=a=>a[Math.floor(r()*a.length)],services=svc.slice(0,1+Math.floor(r()*2)),ids=[],steps=[];let n=0;
 const arg=visible=>r()<0.25?{literal:pick(['x`${y}',7,-1.5,true,false,' '])}:{ref:pick(['input',...visible]),path:Array.from({length:Math.floor(r()*3)},()=>pick(['a','total','id']))};
 const callStep=visible=>{const id='s'+(n++);return {id,service:pick(services).name,method:pick(['run','charge','save']),args:Array.from({length:Math.floor(r()*4)},()=>arg(visible))};};
 for(let i=0,len=1+Math.floor(r()*6);i<len;i++){
  if(r()<0.25&&ids.length){const id='g'+(n++),unary=r()<0.5,local=[...ids],then=[],els=[];
   for(let k=0,m=1+Math.floor(r()*2);k<m;k++){const c=callStep(local);then.push(c);local.push(c.id);}
   if(r()<0.5){const l2=[...ids];for(let k=0,m=1+Math.floor(r()*2);k<m;k++){const c=callStep(l2);els.push(c);l2.push(c.id);}}
   steps.push({id,when:{left:arg(ids),op:unary?pick(['truthy','falsy']):pick(['===','!==','<','<=','>','>=']),...(unary?{}:{right:arg(ids)})},then,...(els.length?{else:els}:{})});
  }else{const c=callStep(ids);steps.push(c);ids.push(c.id);}
 }
 return {version:2,target:pick(['nestjs-provider','function','express-handler','fastify-handler']),name:'Flow',file:'src/flow.ts',input:{file:'src/in.ts',symbol:'In'},...(r()<0.5?{output:{file:'src/out.ts',symbol:'Out'}}:{}),services:structuredClone(services),steps,returns:arg(ids),...(r()<0.3?{spec:false}:{})};
}
test('property: plan -> graph -> plan is the identity on 300 seeded plans, and graphs are deterministic',async()=>{
 const r=rng(20261129);
 for(let i=0;i<300;i++){
  const p=randomPlan(r),expected=normalizePlan(p),g=planGraph(p);
  assert.deepEqual(planGraph(structuredClone(p)),g);
  const back=await graphToPlan(JSON.parse(JSON.stringify(g)));
  assert.deepEqual(back.diagnostics,[],JSON.stringify(p));assert.deepEqual(back.plan,expected);
 }
});

test('reordering next edges on the canvas reorders the plan; invalid edits are structured diagnostics',async()=>{
 const p={...small(),steps:[...small().steps.slice(0,1),{id:'other',service:'orders',method:'validate',args:[{ref:'input',path:[]}]},small().steps[1]]},g=planGraph(p);
 const swap=structuredClone(g);swap.edges=swap.edges.map(e=>e.port!=='next'?e:e.from==='input'?{...e,to:'other'}:e.from==='other'?{...e,to:'validated'}:e.from==='validated'?{...e,to:'check'}:e);
 const moved=await graphToPlan(swap);assert.deepEqual(moved.diagnostics,[]);assert.deepEqual(moved.plan.steps.map(s=>s.id),['other','validated','check']);
 const cases=[
  [g=>{g.edges.push({from:'check',to:'validated',port:'next'});g.edges=g.edges.filter(e=>!(e.port==='next'&&e.from==='check'&&e.to==='return'));},{code:'CYCLE',node:'validated',port:'next'}],
  [g=>{g.edges.push({from:'ghost',to:'validated',port:'arg:1'});},{code:'DANGLING_REF',from:'ghost',to:'validated',port:'arg:1'}],
  [g=>{g.edges.find(e=>e.to==='validated'&&e.port==='arg:0').from='other';},{code:'CYCLE',node:'validated',port:'arg:0',from:'other'}],
  [g=>{g.edges.find(e=>e.to==='validated'&&e.port==='arg:0').from='validated';},{code:'CYCLE',node:'validated',port:'arg:0',from:'validated'}],
  [g=>{g.edges.find(e=>e.to==='return'&&e.port==='value').from='paid';},{code:'OUT_OF_SCOPE',node:'return',port:'value',from:'paid'}],
  [g=>{g.edges=g.edges.filter(e=>!(e.to==='paid'&&e.port==='arg:2'));},{code:'INVALID_PORT',node:'paid',port:'arg:2'}],
  [g=>{g.nodes.find(n=>n.id==='other').method='__proto__';},{code:'INVALID_PLAN',step:'other'}],
  [g=>{g.edges=g.edges.filter(e=>!(e.port==='next'&&e.from==='other'));},{code:'INVALID_ORDER',reason:'every top-level node must be on the next path ending at return'}],
 ];
 for(const [mutate,expected] of cases){const m=structuredClone(g);mutate(m);const r=await graphToPlan(m);assert.equal(r.plan,null);assert.deepEqual(r.diagnostics[0],expected);}
 assert.deepEqual(await graphToPlan({version:2}),{plan:null,diagnostics:[{code:'INVALID_GRAPH'}]});
});

test('graph edits are validated by the TypeScript checker against the project',async t=>{
 const root=await mkdtemp(join(tmpdir(),'a8n-graph-'));t.after(()=>rm(root,{recursive:true,force:true}));await cp(FIXTURE,root,{recursive:true});execFileSync('git',['init','-q',root]);
 const g=planGraph(small()),ok=await graphToPlan(g,root);assert.deepEqual(ok.diagnostics,[]);
 const unknown=structuredClone(g);Object.assign(unknown.nodes.find(n=>n.id==='validated'),{method:'approve',label:'orders.approve'});
 assert.deepEqual((await graphToPlan(unknown,root)).diagnostics,[{code:'UNKNOWN_METHOD',step:'validated',method:'approve'}]);
 const typed=structuredClone(g);typed.nodes.find(n=>n.id==='paid').literals=[{port:'arg:1',value:42}];
 assert.deepEqual((await graphToPlan(typed,root)).diagnostics,[{code:'TYPE_MISMATCH',step:'paid',param:1,expected:'string',actual:'42'}]);
});

test('v2 previews carry the checker-annotated graph for the canvas',async t=>{
 const root=await mkdtemp(join(tmpdir(),'a8n-graph-'));t.after(()=>rm(root,{recursive:true,force:true}));await cp(FIXTURE,root,{recursive:true});execFileSync('git',['init','-q',root]);
 const { previewNative }=await import('../src/native-integration.mjs'),p=await previewNative(root,{...small(),spec:false});
 assert.equal(p.verification.passed,true,JSON.stringify(p.verification));
 assert.deepEqual(p.graph.nodes.map(n=>[n.id,n.typeText]),[['input',undefined],['validated','ValidatedOrder'],['check',undefined],['paid','PaymentReceipt'],['return','ValidatedOrder']]);
 assert.deepEqual((await graphToPlan(p.graph,root)).plan,normalizePlan({...small(),spec:false}));
});

// Canvas edits with independently written expected plans (not derived from planGraph output).
const META={version:2,target:'nestjs-provider',name:'OrderWorkflow',file:'src/orders/order.workflow.ts',input:{file:'src/orders/dto/create-order.dto.ts',symbol:'CreateOrderDto'},services:svc,spec:true};
test('graph mutation: adding a call node between steps yields the expected plan',async()=>{
 const g=planGraph(small());
 g.nodes.splice(2,0,{id:'audit',kind:'call',label:'payments.refund',service:'payments',method:'refund',arity:1,literals:[{port:'arg:0',value:'audit-trail'}]});
 g.edges=g.edges.map(e=>e.port==='next'&&e.from==='validated'?{...e,to:'audit'}:e);g.edges.push({from:'audit',to:'check',port:'next'});
 const r=await graphToPlan(g);assert.deepEqual(r.diagnostics,[]);
 assert.deepEqual(r.plan,{...META,steps:[
  {id:'validated',service:'orders',method:'validate',args:[{ref:'input',path:[]}]},
  {id:'audit',service:'payments',method:'refund',args:[{literal:'audit-trail'}]},
  {id:'check',when:{left:{ref:'validated',path:['subtotal']},op:'>',right:{literal:0}},then:[{id:'paid',service:'payments',method:'charge',args:[{ref:'validated',path:['subtotal']},{literal:'EUR'},{ref:'input',path:['customerId']}]}]}],
  returns:{ref:'validated',path:[]}});
});
test('graph mutation: removing a guard and its branch, and replacing a data edge with a literal',async()=>{
 const g=planGraph(small());
 g.nodes=g.nodes.filter(n=>!['check','paid'].includes(n.id));g.edges=g.edges.filter(e=>![e.from,e.to].some(x=>['check','paid'].includes(x)));g.edges.push({from:'validated',to:'return',port:'next'});
 const removed=await graphToPlan(g);assert.deepEqual(removed.diagnostics,[]);
 assert.deepEqual(removed.plan,{...META,steps:[{id:'validated',service:'orders',method:'validate',args:[{ref:'input',path:[]}]}],returns:{ref:'validated',path:[]}});
 const lit=planGraph(small());lit.edges=lit.edges.filter(e=>!(e.to==='paid'&&e.port==='arg:2'));lit.nodes.find(n=>n.id==='paid').literals.push({port:'arg:2',value:'walk-in'});
 const r=await graphToPlan(lit);assert.deepEqual(r.diagnostics,[]);
 assert.deepEqual(r.plan.steps[1].then[0],{id:'paid',service:'payments',method:'charge',args:[{ref:'validated',path:['subtotal']},{literal:'EUR'},{literal:'walk-in'}]});
});
test('graph mutation: reordering top-level steps and moving a call between branches',async()=>{
 const base={...small(),steps:[small().steps[0],{id:'other',service:'orders',method:'validate',args:[{ref:'input',path:[]}]},small().steps[1]]};
 const g=planGraph(base);
 g.edges=g.edges.map(e=>e.port!=='next'?e:e.from==='input'?{...e,to:'other'}:e.from==='other'?{...e,to:'validated'}:e.from==='validated'?{...e,to:'check'}:e);
 g.edges=g.edges.map(e=>e.port==='then'&&e.to==='paid'?{...e,port:'else'}:e);
 const r=await graphToPlan(g);assert.deepEqual(r.diagnostics,[]);
 assert.deepEqual(r.plan,{...META,steps:[
  {id:'other',service:'orders',method:'validate',args:[{ref:'input',path:[]}]},
  {id:'validated',service:'orders',method:'validate',args:[{ref:'input',path:[]}]},
  {id:'check',when:{left:{ref:'validated',path:['subtotal']},op:'>',right:{literal:0}},then:[],else:[{id:'paid',service:'payments',method:'charge',args:[{ref:'validated',path:['subtotal']},{literal:'EUR'},{ref:'input',path:['customerId']}]}]}],
  returns:{ref:'validated',path:[]}});
 const back=structuredClone(g);back.edges=back.edges.map(e=>e.to==='other'&&e.port==='arg:0'?{...e,from:'validated'}:e);
 assert.deepEqual((await graphToPlan(back)).diagnostics[0],{code:'CYCLE',node:'other',port:'arg:0',from:'validated'},'reordering below a dependency is a cycle');
});
