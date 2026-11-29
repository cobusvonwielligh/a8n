// Opt-in real-runtime proofs: real npm installs (network), real Jest + ts-jest,
// real Nest DI container, real Express server over TCP and real Fastify inject.
// Skipped unless A8N_REAL_RUNTIME=1. Never part of the default offline suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync, execSync } from 'node:child_process';
import { previewNative, applyNative } from '../src/native-integration.mjs';

const REAL=process.env.A8N_REAL_RUNTIME==='1';
const opts={skip:REAL?false:'set A8N_REAL_RUNTIME=1 to run real-runtime proofs (network npm install)',timeout:15*60*1000};
const FIXTURES=join(dirname(fileURLToPath(import.meta.url)),'..','fixtures');
async function install(t,name){
 const src=join(FIXTURES,name),root=await mkdtemp(join(tmpdir(),'a8n-real-'));t.after(()=>rm(root,{recursive:true,force:true,maxRetries:5}));
 await cp(src,root,{recursive:true,filter:p=>!/(^|[\\/])(node_modules|dist|\.a8n)([\\/]|$)/.test(relative(src,p))});
 execFileSync('git',['init','-q',root]);
 // Fixed command, no user input; shell is needed to locate npm on Windows.
 execSync('npm ci --ignore-scripts --no-audit --no-fund',{cwd:root,stdio:'pipe',timeout:10*60*1000});
 return root;
}
const node=(root,args)=>execFileSync(process.execPath,args,{cwd:root,stdio:'pipe',timeout:5*60*1000,encoding:'utf8'});
function jest(root,args=[]){
 const out=join(root,'jest-result.json');let stderr='';
 try{execFileSync(process.execPath,[join(root,'node_modules/jest/bin/jest.js'),'--ci','--json','--outputFile='+out,...args],{cwd:root,stdio:'pipe',timeout:5*60*1000,encoding:'utf8'});}
 catch(e){stderr=String(e.stderr??'');}
 return readFile(out,'utf8').then(JSON.parse).then(r=>({...r,stderr}));
}
const summary=r=>'Tests: '+r.numPassedTests+' passed, '+r.numFailedTests+' failed, '+r.numTotalTests+' total; suites: '+r.numPassedTestSuites+'/'+r.numTotalTestSuites;

const nestPlan={version:2,target:'nestjs-provider',name:'OrderWorkflow',file:'src/orders/order.workflow.ts',input:{file:'src/orders/dto/create-order.dto.ts',symbol:'CreateOrderDto'},output:{file:'src/orders/order.entity.ts',symbol:'Order'},
 services:[{name:'orders',file:'src/orders/orders.service.ts',symbol:'OrdersService'},{name:'payments',file:'src/payments/payments.service.ts',symbol:'PaymentsService'}],
 steps:[{id:'validated',service:'orders',method:'validate',args:[{ref:'input',path:[]}]},{id:'priced',service:'orders',method:'applyDiscount',args:[{ref:'validated',path:[]},{ref:'input',path:['couponCode']}]},
  {id:'payment',service:'payments',method:'charge',args:[{ref:'priced',path:['total']},{ref:'input',path:['currency']},{ref:'input',path:['customerId']}]},{id:'completed',service:'orders',method:'complete',args:[{ref:'priced',path:[]},{ref:'payment',path:[]}]}],
 returns:{ref:'completed',path:[]},module:{file:'src/orders/orders.module.ts',symbol:'OrdersModule'}};
// Hand-written harness (not generated): real Nest DI from the MODIFIED module,
// real OrdersService business logic, fakes only for the database and payment gateway.
const DI_PROOF=`import { Test } from '@nestjs/testing';
import { OrdersModule } from './orders/orders.module';
import { OrderWorkflow } from './orders/order.workflow';
import { OrdersService } from './orders/orders.service';
import { PrismaService } from './prisma/prisma.service';
import { PaymentsService } from './payments/payments.service';

describe('real Nest DI container', () => {
  it('resolves OrderWorkflow from the modified OrdersModule and executes it', async () => {
    const created: unknown[] = [];
    const prisma = { order: { create: async ({ data }: { data: Record<string, unknown> }) => { created.push(data); return { id: 'ord-1', ...data }; } } };
    const payments = { charge: async (amount: number, currency: string, customerId: string) => ({ id: 'pay-' + customerId, amount, currency, approved: true }) };
    const moduleRef = await Test.createTestingModule({ imports: [OrdersModule] })
      .overrideProvider(PrismaService).useValue(prisma)
      .overrideProvider(PaymentsService).useValue(payments)
      .compile();
    const order = await moduleRef.get(OrderWorkflow).execute({ customerId: 'c-1', currency: 'EUR', couponCode: 'SAVE10', items: [{ sku: 'A', quantity: 2, unitPrice: 50 }] });
    expect(order).toEqual({ id: 'ord-1', customerId: 'c-1', total: 90, status: 'completed', paymentId: 'pay-c-1' });
    expect(created).toEqual([{ customerId: 'c-1', total: 90, status: 'completed', paymentId: 'pay-c-1' }]);
  });
  it('cannot resolve OrderWorkflow when PaymentsService is not provided', async () => {
    await expect(Test.createTestingModule({ providers: [OrderWorkflow, OrdersService, { provide: PrismaService, useValue: {} }] }).compile()).rejects.toThrow(/PaymentsService/);
  });
});
`;
test('real NestJS: generated spec under real Jest and the modified module in the real DI container',opts,async t=>{
 const root=await install(t,'native-nest-real');
 const p=await previewNative(root,nestPlan);assert.equal(p.verification.passed,true,JSON.stringify(p.verification));
 assert.deepEqual(p.files.map(f=>f.path),['src/orders/order.workflow.ts','src/orders/orders.module.ts','src/orders/order.workflow.spec.ts']);
 await applyNative(root,nestPlan,p.revision);
 await writeFile(join(root,'src/di-proof.spec.ts'),DI_PROOF);
 const r=await jest(root);t.diagnostic(summary(r));
 for(const s of r.testResults)for(const a of s.assertionResults)t.diagnostic(relative(root,s.name).split('\\').join('/')+' > '+a.fullName+': '+a.status);
 assert.equal(r.numFailedTests,0,r.stderr+JSON.stringify(r.testResults.map(s=>s.message)));assert.equal(r.numPassedTests,3);assert.equal(r.numTotalTestSuites,2);
 // The generated spec must fail under real Jest when the workflow's data flow is wrong.
 const wf=join(root,'src/orders/order.workflow.ts'),good=await readFile(wf,'utf8');
 await writeFile(wf,good.replace('      input.currency,\n      input.customerId,','      input.customerId,\n      input.currency,'));
 const bad=await jest(root,['src/orders/order.workflow.spec.ts']);t.diagnostic('mutated workflow: '+summary(bad));
 assert.equal(bad.numFailedTests,1);await writeFile(wf,good);
});

const httpPlan=target=>({version:2,target,name:'createOrderHandler',file:'src/orders/create-order.handler.ts',input:{file:'src/orders/order.types.ts',symbol:'CreateOrder'},output:{file:'src/orders/order.types.ts',symbol:'SavedOrder'},
 services:[{name:'pricing',file:'src/pricing/pricing.service.ts',symbol:'PricingService'},{name:'orders',file:'src/orders/orders.repository.ts',symbol:'OrdersRepository'}],
 steps:[{id:'total',service:'pricing',method:'quote',args:[{ref:'input',path:['amount']},{ref:'input',path:['couponCode']}]},{id:'saved',service:'orders',method:'save',args:[{ref:'input',path:['customerId']},{ref:'total',path:[]}]}],
 returns:{ref:'saved',path:[]}});
// Hand-written request validator supplied to the generated factory.
const parse=body=>{if(!body||typeof body.customerId!=='string'||typeof body.amount!=='number'||typeof body.currency!=='string'||(body.couponCode!==undefined&&typeof body.couponCode!=='string'))throw Object.assign(new Error('invalid order body'),{statusCode:400});return body;};
async function compiled(t,name,target){
 const root=await install(t,name),plan=httpPlan(target),p=await previewNative(root,plan);
 assert.equal(p.verification.passed,true,JSON.stringify(p.verification));await applyNative(root,plan,p.revision);
 node(root,[join(root,'node_modules/typescript/bin/tsc'),'-p','.']);
 const load=f=>import(pathToFileURL(join(root,'dist',f)).href);
 const [{createOrderHandler},{PricingService},{OrdersRepository}]=await Promise.all([load('orders/create-order.handler.js'),load('pricing/pricing.service.js'),load('orders/orders.repository.js')]);
 return {root,require:createRequire(join(root,'package.json')),handler:createOrderHandler({pricing:new PricingService(),orders:new OrdersRepository()},parse)};
}
test('real Express: compiled generated handler serves a real HTTP request over TCP',opts,async t=>{
 const {require,handler}=await compiled(t,'native-express-real','express-handler'),express=require('express'),app=express();
 app.post('/orders',express.json(),handler);
 app.use((err,_req,res,_next)=>res.status(err.statusCode??500).json({error:err.message}));
 const server=await new Promise(r=>{const s=app.listen(0,'127.0.0.1',()=>r(s));});t.after(()=>new Promise(r=>server.close(r)));
 const url='http://127.0.0.1:'+server.address().port+'/orders',post=body=>fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
 const ok=await post({customerId:'c-1',currency:'EUR',amount:100,couponCode:'SAVE10'});
 assert.equal(ok.status,200);assert.deepEqual(await ok.json(),{id:'c-1:90',total:90});
 const plain=await post({customerId:'c-2',currency:'EUR',amount:40});assert.deepEqual(await plain.json(),{id:'c-2:40',total:40});
 const bad=await post({customerId:7});assert.equal(bad.status,400);assert.deepEqual(await bad.json(),{error:'invalid order body'});
 t.diagnostic('express: 200 {id:"c-1:90",total:90}; 200 {id:"c-2:40",total:40}; invalid body 400 via next(error)');
});
test('real Fastify: compiled generated handler answers app.inject requests',opts,async t=>{
 const {require,handler}=await compiled(t,'native-fastify-real','fastify-handler'),Fastify=require('fastify'),app=Fastify();
 app.post('/orders',handler);t.after(()=>app.close());
 const ok=await app.inject({method:'POST',url:'/orders',payload:{customerId:'c-1',currency:'EUR',amount:100,couponCode:'SAVE10'}});
 assert.equal(ok.statusCode,200);assert.deepEqual(ok.json(),{id:'c-1:90',total:90});
 const bad=await app.inject({method:'POST',url:'/orders',payload:{customerId:7}});assert.equal(bad.statusCode,400);assert.equal(bad.json().message,'invalid order body');
 t.diagnostic('fastify: 200 {id:"c-1:90",total:90}; invalid body 400 via Fastify error handler');
});
