import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { previewNative, applyNative, sourceGraphNative } from '../src/native-integration.mjs';
import { fakeRun } from '../src/native-verify.mjs';

const here=dirname(fileURLToPath(import.meta.url));
async function project(t,name){
 const root=await mkdtemp(join(tmpdir(),'a8n-readable-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 await cp(join(here,'..','fixtures',name),root,{recursive:true});
 execFileSync('git',['init','-q',root]);
 return root;
}

const pricingPlan=()=>({version:2,target:'function',name:'quoteOrder',file:'src/orders/quote-order.ts',
 input:{file:'src/orders/order.types.ts',symbol:'CreateOrder'},services:[{name:'pricing',file:'src/pricing/pricing.service.ts',symbol:'PricingService'}],
 steps:[{id:'total',service:'pricing',method:'quote',args:[{ref:'input',path:['amount']},{ref:'input',path:['couponCode']}]}],returns:{ref:'total',path:[]}});
const savePlan=()=>({version:2,target:'express-handler',name:'createOrderHandler',file:'src/orders/create-order.handler.ts',
 input:{file:'src/orders/order.types.ts',symbol:'CreateOrder'},output:{file:'src/orders/order.types.ts',symbol:'SavedOrder'},
 services:[{name:'pricing',file:'src/pricing/pricing.service.ts',symbol:'PricingService'},{name:'orders',file:'src/orders/orders.repository.ts',symbol:'OrdersRepository'}],
 steps:[{id:'total',service:'pricing',method:'quote',args:[{ref:'input',path:['amount']},{ref:'input',path:['couponCode']}]},
  {id:'saved',service:'orders',method:'save',args:[{ref:'input',path:['customerId']},{ref:'total',path:[]}]}],returns:{ref:'saved',path:[]}});

test('terminal synchronous service results return directly and preserve errors',async t=>{
 const root=await project(t,'native-fastify'),plan=pricingPlan(),preview=await previewNative(root,plan);
 assert.equal(preview.verification.passed,true,JSON.stringify(preview.verification));
 assert.match(preview.code,/return services\.pricing\.quote\(input\.amount, input\.couponCode\);/);
 assert.doesNotMatch(preview.code,/const total\s*=/);
 assert.deepEqual(await fakeRun(preview,{input:{amount:50},fakes:{pricing:{quote:amount=>amount-10}}}),{result:40});
 const failure=new Error('pricing unavailable');
 await assert.rejects(fakeRun(preview,{input:{amount:50},fakes:{pricing:{quote:()=>{throw failure;}}}}),error=>error===failure);
});

test('terminal async results preserve handling, typecheck, and round-trip legacy tracked output',async t=>{
 const root=await project(t,'native-express'),plan=savePlan(),preview=await previewNative(root,plan);
 assert.equal(preview.verification.passed,true,JSON.stringify(preview.verification));
 assert.match(preview.code,/res\.json\(await services\.orders\.save\(input\.customerId, total\)\);/);
 assert.doesNotMatch(preview.code,/const saved\s*=/);
 const fakes={pricing:{quote:amount=>amount-10},orders:{save:async(customerId,total)=>({id:customerId,total})}};
 assert.deepEqual(await fakeRun(preview,{input:{customerId:'c-1',amount:50},fakes}),{result:{id:'c-1',total:40}});
 const failure=new Error('storage unavailable'),failed=await fakeRun(preview,{input:{customerId:'c-1',amount:50},fakes:{...fakes,orders:{save:async()=>{throw failure;}}}});
 assert.equal(failed.error,failure);

 await applyNative(root,plan,preview.revision);
 const legacy=preview.code.replace(
  '      res.json(await services.orders.save(input.customerId, total));',
  '      const saved = await services.orders.save(input.customerId, total);\n      res.json(saved);',
 );
 assert.notEqual(legacy,preview.code,'the fixture exercises pre-direct-return tracked syntax');
 await writeFile(join(root,plan.file),legacy);
 const imported=await sourceGraphNative(root,plan.file);
 assert.deepEqual(imported.diagnostics,[]);
 assert.equal(imported.preview.verification.passed,true);
 assert.equal(await readFile(join(root,plan.file),'utf8'),legacy);
});
