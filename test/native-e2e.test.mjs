import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, rm, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { previewNative, applyNative, rollbackNative, planNative } from '../src/native-integration.mjs';
import { createProject, projectDiagnostics } from '../src/native-check.mjs';
import { retrieveProject } from '../src/project-index.mjs';
import { fakeRun, runGeneratedSpec } from '../src/native-verify.mjs';

const here=dirname(fileURLToPath(import.meta.url));
async function project(t,name){const root=await mkdtemp(join(tmpdir(),'a8n-e2e-'));t.after(()=>rm(root,{recursive:true,force:true}));await cp(join(here,'..','fixtures',name),root,{recursive:true});execFileSync('git',['init','-q',root]);return root;}
async function tree(root,dir=root,out={}){for(const e of await readdir(dir,{withFileTypes:true})){if(['.a8n','.git'].includes(e.name))continue;const p=join(dir,e.name);if(e.isDirectory())await tree(root,p,out);else out[relative(root,p).split(sep).join('/')]=createHash('sha256').update(await readFile(p)).digest('hex');}return out;}

const expressPlan=()=>({version:2,target:'express-handler',name:'createOrderHandler',file:'src/orders/create-order.handler.ts',
 input:{file:'src/orders/order.types.ts',symbol:'CreateOrder'},output:{file:'src/orders/order.types.ts',symbol:'SavedOrder'},
 services:[{name:'pricing',file:'src/pricing/pricing.service.ts',symbol:'PricingService'},{name:'orders',file:'src/orders/orders.repository.ts',symbol:'OrdersRepository'}],
 steps:[{id:'total',service:'pricing',method:'quote',args:[{ref:'input',path:['amount']},{ref:'input',path:['couponCode']}]},{id:'saved',service:'orders',method:'save',args:[{ref:'input',path:['customerId']},{ref:'total',path:[]}]}],
 returns:{ref:'saved',path:[]}});
const EXPRESS=`import type { NextFunction, Request, Response } from 'express';
import type { PricingService } from '../pricing/pricing.service.js';
import type { CreateOrder } from './order.types.js';
import type { OrdersRepository } from './orders.repository.js';

export function createOrderHandler(
  services: { pricing: PricingService; orders: OrdersRepository },
  parse: (body: unknown) => CreateOrder,
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = parse(req.body);
      const total = services.pricing.quote(input.amount, input.couponCode);
      const saved = await services.orders.save(input.customerId, total);
      res.json(saved);
    } catch (error) {
      next(error);
    }
  };
}
`;
test('express-handler target: NodeNext .js imports, explicit parser, typechecked, apply and fake-run',async t=>{
 const root=await project(t,'native-express'),p=await previewNative(root,expressPlan());
 assert.equal(p.verification.passed,true,JSON.stringify(p.verification));assert.equal(p.code,EXPRESS);assert.deepEqual(p.files.map(f=>[f.path,f.status]),[['src/orders/create-order.handler.ts','new']]);
 const log=[],fakes={pricing:{quote:(a,c)=>{log.push(['quote',a,c]);return 90;}},orders:{save:async(c,tot)=>{log.push(['save',c,tot]);return {id:'o-1',total:tot};}}};
 const ok=await fakeRun(p,{input:{customerId:'c-1',currency:'EUR',amount:100,couponCode:'X'},fakes,parse:b=>{log.push(['parse']);return b;}});
 assert.deepEqual(ok,{result:{id:'o-1',total:90}});assert.deepEqual(log,[['parse'],['quote',100,'X'],['save','c-1',90]]);
 const boom=new Error('db down'),failed=await fakeRun(p,{input:{customerId:'c',amount:1},fakes:{...fakes,orders:{save:async()=>{throw boom;}}}});
 assert.equal(failed.error,boom);assert.equal('result' in failed,false);
 const rejected=await fakeRun(p,{input:'not an order',fakes,parse:()=>{throw new TypeError('invalid body');}});assert.equal(rejected.error.message,'invalid body');
 const wrong=expressPlan();wrong.steps[1].args.reverse();
 assert.deepEqual((await previewNative(root,wrong)).diagnostics,[{code:'TYPE_MISMATCH',step:'saved',param:0,expected:'string',actual:'number'},{code:'TYPE_MISMATCH',step:'saved',param:1,expected:'number',actual:'string'}]);
 const applied=await applyNative(root,expressPlan(),p.revision);assert.equal(await readFile(join(root,applied.file),'utf8'),EXPRESS);assert.equal(projectDiagnostics(createProject(root),root).passed,true);
});

const nestPlan=()=>({version:2,target:'nestjs-provider',name:'OrderWorkflow',file:'src/orders/order.workflow.ts',input:{file:'src/orders/dto/create-order.dto.ts',symbol:'CreateOrderDto'},output:{file:'src/orders/order.entity.ts',symbol:'Order'},
 services:[{name:'orders',file:'src/orders/orders.service.ts',symbol:'OrdersService'},{name:'payments',file:'src/payments/payments.service.ts',symbol:'PaymentsService'}],
 steps:[{id:'validated',service:'orders',method:'validate',args:[{ref:'input',path:[]}]},{id:'priced',service:'orders',method:'applyDiscount',args:[{ref:'validated',path:[]},{ref:'input',path:['couponCode']}]},
  {id:'payment',service:'payments',method:'charge',args:[{ref:'priced',path:['total']},{ref:'input',path:['currency']},{ref:'input',path:['customerId']}]},{id:'completed',service:'orders',method:'complete',args:[{ref:'priced',path:[]},{ref:'payment',path:[]}]}],
 returns:{ref:'completed',path:[]},module:{file:'src/orders/orders.module.ts',symbol:'OrdersModule'}});
test('end to end with a frozen provider: prompt, retrieve, plan v2, repair, patch, apply, typecheck, fake-run, spec, rollback',async t=>{
 const root=await project(t,'native-nest'),original=await tree(root),requests=[];
 const frozen=[(()=>{const p=nestPlan();p.steps[2].args[1]={ref:'input',path:['couponCode']};return p;})(),nestPlan()];
 const provider={complete:async(system,user)=>{requests.push({system,user:JSON.parse(user)});return '```json\n'+JSON.stringify(frozen[requests.length-1])+'\n```';}};
 const preview=await planNative(provider,root,'validate an order, apply a discount, process payment and store the completed order');
 assert.equal(requests.length,2);assert.match(requests[0].system,/Bind only exact indexed/);
 assert.ok(requests[0].user.context.items.some(i=>i.path==='src/payments/payments.service.ts'));
 assert.deepEqual(requests[1].user.diagnostic.binding,[{code:'OPTIONAL_MISMATCH',step:'payment',param:1,expected:'string',actual:'string | undefined'}]);
 assert.doesNotMatch(JSON.stringify(requests.map(r=>r.user)),/Math\.round|prisma\.order\.create|SAVE10/,'no source bodies reach the provider');
 assert.equal(preview.verification.passed,true);assert.deepEqual(preview.files.map(f=>f.path),['src/orders/order.workflow.ts','src/orders/orders.module.ts','src/orders/order.workflow.spec.ts']);
 const broken=join(root,'src/concurrent-edit.ts');
 const forced=await applyNative(root,preview.plan,preview.revision,{onWritten:()=>writeFile(broken,"export const n: number = 'x';\n")}).catch(e=>e);
 assert.equal(forced.code,'E2944');assert.equal(forced.details.rolledBack,true);await rm(broken);
 assert.deepEqual(await tree(root),original,'forced post-apply failure restores the exact original tree');
 const applied=await applyNative(root,preview.plan,preview.revision);assert.equal(applied.verification.passed,true);
 const disk={...preview,files:await Promise.all(preview.files.map(async f=>({...f,after:await readFile(join(root,f.path),'utf8')})))};
 assert.deepEqual(disk.files.map(f=>f.after),preview.files.map(f=>f.after));
 const log=[],fakes={orders:{validate:async d=>(log.push('validate'),{d}),applyDiscount:async()=>(log.push('applyDiscount'),{total:5}),complete:async()=>(log.push('complete'),{id:'done'})},payments:{charge:async(amount)=>(log.push('charge:'+amount),{id:'p'})}};
 assert.deepEqual((await fakeRun(disk,{input:{customerId:'c',currency:'USD'},fakes})).result,{id:'done'});assert.deepEqual(log,['validate','applyDiscount','charge:5','complete']);
 assert.equal((await runGeneratedSpec(disk)).passed,1);
 await rollbackNative(root,preview.revision);assert.deepEqual(await tree(root),original,'rollback restores the exact original tree');
});

test('hardening: name conflicts, injected module names, prototype keys and non-retrieved symbols',async t=>{
 const root=await project(t,'native-nest');
 const conflict=nestPlan();conflict.name='OrdersService';await assert.rejects(previewNative(root,conflict),e=>e.code==='E2941'&&e.details.code==='NAME_CONFLICT');
 const mod=nestPlan();mod.module.symbol='OrdersModule;process';await assert.rejects(previewNative(root,mod),{code:'E2941'});
 await assert.rejects(previewNative(root,JSON.parse('{"__proto__":{"polluted":true},'+JSON.stringify(nestPlan()).slice(1))),{code:'E1101'});assert.equal({}.polluted,undefined);
 const sep2028=nestPlan();sep2028.steps[0].id='a b';await assert.rejects(previewNative(root,sep2028),{code:'E2941'});
 const retrieve=(index,prompt,options)=>{const r=retrieveProject(index,prompt,options);return {...r,items:r.items.filter(i=>i.path!=='src/payments/payments.service.ts')};};
 const seen=[],provider={complete:async(_s,user)=>{seen.push(JSON.parse(user).diagnostic);return JSON.stringify(nestPlan());}};
 await assert.rejects(planNative(provider,root,'validate an order, apply a discount, process payment and store the completed order',{retrieve}),{code:'E2940',message:/No verified integration plan/});
 assert.equal(seen.length,3);assert.deepEqual(seen.slice(1).map(d=>d.code),['E2940','E2940']);
 await assert.rejects(readFile(join(root,'src/orders/order.workflow.ts')),{code:'ENOENT'});
});

test('Prettier keeps the express handler byte-identical when available',async t=>{
 let dir;try{dir=dirname((await import('node:module')).createRequire(import.meta.url).resolve('prettier/package.json'));}catch{if(process.env.A8N_REQUIRE_PRETTIER_TEST)throw new Error('Prettier required');t.skip('prettier not installed');return;}
 const root=await project(t,'native-express');await cp(dir,join(root,'node_modules/prettier'),{recursive:true});await writeFile(join(root,'.prettierrc'),JSON.stringify({singleQuote:true,trailingComma:'all'}));
 const p=await previewNative(root,expressPlan());assert.equal(p.formatter?.name,'prettier');assert.equal(p.code,EXPRESS);
});

const FASTIFY=`import type { FastifyRequest } from 'fastify';
import type { PricingService } from '../pricing/pricing.service.js';
import type { CreateOrder, SavedOrder } from './order.types.js';
import type { OrdersRepository } from './orders.repository.js';

export function createOrderHandler(
  services: { pricing: PricingService; orders: OrdersRepository },
  parse: (body: unknown) => CreateOrder,
) {
  return async (request: FastifyRequest): Promise<SavedOrder> => {
    const input = parse(request.body);
    const total = services.pricing.quote(input.amount, input.couponCode);
    const saved = await services.orders.save(input.customerId, total);
    return saved;
  };
}
`;
test('fastify-handler target: typed async route handler, typechecked, fake-run and errors propagate',async t=>{
 const root=await project(t,'native-fastify'),plan={...expressPlan(),target:'fastify-handler'},p=await previewNative(root,plan);
 assert.equal(p.verification.passed,true,JSON.stringify(p.verification));assert.equal(p.code,FASTIFY);
 const fakes={pricing:{quote:a=>a-10},orders:{save:async(c,tot)=>({id:c,total:tot})}};
 assert.deepEqual(await fakeRun(p,{input:{customerId:'c-2',amount:50},fakes}),{result:{id:'c-2',total:40}});
 const boom=new Error('down');assert.equal((await fakeRun(p,{input:{customerId:'c',amount:1},fakes:{...fakes,orders:{save:async()=>{throw boom;}}}})).error,boom);
 const bad={...plan,returns:{ref:'total',path:[]}};assert.deepEqual((await previewNative(root,bad)).diagnostics,[{code:'RETURN_MISMATCH',step:'returns',expected:'SavedOrder',actual:'number'}]);
 const applied=await applyNative(root,plan,p.revision);assert.equal(await readFile(join(root,applied.file),'utf8'),FASTIFY);
 await rollbackNative(root,p.revision);await assert.rejects(readFile(join(root,applied.file)),{code:'ENOENT'});
});
test('Prettier keeps the fastify handler byte-identical when available',async t=>{
 let dir;try{dir=dirname((await import('node:module')).createRequire(import.meta.url).resolve('prettier/package.json'));}catch{if(process.env.A8N_REQUIRE_PRETTIER_TEST)throw new Error('Prettier required');t.skip('prettier not installed');return;}
 const root=await project(t,'native-fastify');await cp(dir,join(root,'node_modules/prettier'),{recursive:true});await writeFile(join(root,'.prettierrc'),JSON.stringify({singleQuote:true,trailingComma:'all'}));
 const p=await previewNative(root,{...expressPlan(),target:'fastify-handler'});assert.equal(p.formatter?.name,'prettier');assert.equal(p.code,FASTIFY);
});

for(const target of ['next-handler','hono-handler'])test(target+': typechecked request factory, parser, source round trip and rollback',async t=>{
 const root=await project(t,'native-fastify'),config=JSON.parse(await readFile(join(root,'tsconfig.json'),'utf8'));
 if(target==='hono-handler'){
  const {mkdir}=await import('node:fs/promises');
  await mkdir(join(root,'types/hono'),{recursive:true});
  await writeFile(join(root,'types/hono/index.d.ts'),'export interface Context { req: { json(): Promise<unknown> }; json(value: unknown): Response; }');
  config.compilerOptions.paths.hono=['types/hono/index.d.ts'];await writeFile(join(root,'tsconfig.json'),JSON.stringify(config));
 }
 const plan={...expressPlan(),target},p=await previewNative(root,plan);
 assert.equal(p.verification.passed,true,JSON.stringify(p.verification));assert.match(p.code,/parse\(await .*\.json\(\)\)/);
 const fakes={pricing:{quote:a=>a-10},orders:{save:async(c,tot)=>({id:c,total:tot})}};
 assert.deepEqual(await fakeRun(p,{input:{customerId:'c',amount:50},fakes}),{result:{id:'c',total:40}});
 const invalid=await fakeRun(p,{input:{},fakes,parse:()=>{throw new Error('invalid body');}});assert.equal(invalid.error.message,'invalid body');
 await applyNative(root,plan,p.revision);
 const {sourceGraphNative}=await import('../src/native-integration.mjs');
 const imported=await sourceGraphNative(root,plan.file);assert.deepEqual(imported.diagnostics,[]);assert.equal(imported.preview.verification.passed,true);
 assert.equal(imported.preview.files.length,0);
 await rollbackNative(root,p.revision);await assert.rejects(readFile(join(root,plan.file)),{code:'ENOENT'});
});
