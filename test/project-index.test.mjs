import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, rename, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { indexProject, suggestPlacement } from '../src/project-index.mjs';
import { sanitizeType } from '../src/context-symbols.mjs';
async function repo(t,files){
 const root=await mkdtemp(join(tmpdir(),'a8n-index-'));t.after(()=>rm(root,{recursive:true,force:true}));execFileSync('git',['init','-q',root]);
 for(const [p,text] of Object.entries(files)){await mkdir(dirname(join(root,p)),{recursive:true});await writeFile(join(root,p),text);}
 return root;
}
const write=async(root,p,text)=>{await mkdir(dirname(join(root,p)),{recursive:true});await writeFile(join(root,p),text);};
const sym=(index,path,name)=>index.files.find(f=>f.path===path)?.symbols.find(s=>s.name===name);
const nest={
 'src/payments/payments.service.ts':`import { Injectable } from '@nestjs/common';
export interface ChargeResult { id: string; status: 'pending' | 'paid'; }
@Injectable()
export class PaymentsService {
  async charge(customerId: string, amountCents: number, currency?: string): Promise<ChargeResult> { return { id: customerId, status: 'paid' }; }
  refund(chargeId: string): boolean { return chargeId.length > 0; }
  private audit(): void {}
}`,
 'src/orders/dto/create-order.dto.ts':`import { IsString, IsInt, Min } from 'class-validator';
export class CreateOrderDto {
  @IsString() customerId!: string;
  @IsInt() @Min(1) amountCents!: number;
  note?: string;
  private internal = 1;
}`,
 'src/orders/orders.service.ts':`import { Injectable, Inject } from '@nestjs/common';
import { PaymentsService } from '../payments/payments.service.js';
import { CreateOrderDto } from './dto/create-order.dto.js';
import { ORDER_CLOCK, Clock } from './clock.js';
@Injectable()
export class OrdersService {
  constructor(private readonly payments: PaymentsService, @Inject(ORDER_CLOCK) public clock: Clock, plain: number) {}
  async create(dto: CreateOrderDto) { return this.payments.charge(dto.customerId, dto.amountCents); }
  list(): CreateOrderDto[] { return []; }
}`,
 'src/orders/clock.ts':`export const ORDER_CLOCK = 'clock';
export interface Clock { now(): number }`,
 'src/orders/orders.module.ts':`import { Module } from '@nestjs/common';
import { OrdersService } from './orders.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { PaymentsModule } from '../payments/payments.module.js';
@Module({ imports: [PaymentsModule.forRoot()], providers: [OrdersService, { provide: PaymentsService, useClass: PaymentsService }], exports: [OrdersService] })
export class OrdersModule {}`,
 'src/payments/payments.module.ts':`import { Module } from '@nestjs/common';
@Module({})
export class PaymentsModule { static forRoot() { return PaymentsModule; } }`,
 'src/index.ts':`export { OrdersService as Orders } from './orders/orders.service.js';
export * from './payments/payments.service.js';`
};
test('checker-backed class declarations: decorators, DI constructor, typed methods, async from Promise',async t=>{
 const index=await indexProject(await repo(t,nest));
 const orders=sym(index,'src/orders/orders.service.ts','OrdersService');
 assert.deepEqual(orders.decorators,['Injectable']);
 assert.deepEqual(orders.constructorParams,[
  {name:'payments',type:'PaymentsService',optional:false,typeText:'PaymentsService',typeFile:'src/payments/payments.service.ts',property:'private',readonly:true},
  {name:'clock',type:'Clock',optional:false,typeText:'Clock',typeFile:'src/orders/clock.ts',property:'public',readonly:false,decorators:['Inject'],inject:'ORDER_CLOCK'},
  {name:'plain',type:'number',optional:false,typeText:'number'}
 ]);
 const create=orders.methods.find(m=>m.name==='create');
 assert.equal(create.async,true,'inferred Promise return is async');
 assert.equal(create.returnsText,'Promise<ChargeResult>');
 assert.equal(create.returnsFile,'src/payments/payments.service.ts');
 assert.deepEqual(create.parameters,[{name:'dto',type:'CreateOrderDto',optional:false,typeText:'CreateOrderDto',typeFile:'src/orders/dto/create-order.dto.ts'}]);
 const list=orders.methods.find(m=>m.name==='list');
 assert.equal(list.async,false);assert.equal(list.returnsText,'CreateOrderDto[]');assert.equal(list.returnsFile,'src/orders/dto/create-order.dto.ts');
 const payments=sym(index,'src/payments/payments.service.ts','PaymentsService');
 assert.deepEqual(payments.methods.map(m=>m.name),['charge','refund'],'private methods are excluded');
 assert.deepEqual(payments.methods[0].parameters.map(p=>[p.name,p.typeText,p.optional]),[['customerId','string',false],['amountCents','number',false],['currency','string | undefined',true]]);
 assert.equal(payments.methods[0].async,true);assert.equal(payments.methods[1].async,false);
});
test('DTO classes expose public fields with validator decorators; interfaces include literal-free types',async t=>{
 const index=await indexProject(await repo(t,nest));
 const dto=sym(index,'src/orders/dto/create-order.dto.ts','CreateOrderDto');
 assert.equal(dto.kind,'class');
 assert.deepEqual(dto.fields,[
  {name:'customerId',type:'string',optional:false,typeText:'string',decorators:['IsString']},
  {name:'amountCents',type:'number',optional:false,typeText:'number',decorators:['IsInt','Min']},
  {name:'note',type:'string',optional:true,typeText:'string | undefined'}
 ]);
 const charge=sym(index,'src/payments/payments.service.ts','ChargeResult');
 assert.deepEqual(charge.fields.map(f=>[f.name,f.typeText]),[['id','string'],['status','string']]);
 assert.doesNotMatch(JSON.stringify(index),/pending|paid/,'string literal contents never reach the index');
});
test('NestJS @Module identifiers and their declaring files',async t=>{
 const index=await indexProject(await repo(t,nest));
 const m=sym(index,'src/orders/orders.module.ts','OrdersModule');
 assert.deepEqual(m.decorators,['Module']);
 assert.deepEqual(m.module,{providers:['OrdersService','PaymentsService'],imports:['PaymentsModule'],controllers:[],exports:['OrdersService'],sources:{PaymentsModule:'src/payments/payments.module.ts',OrdersService:'src/orders/orders.service.ts',PaymentsService:'src/payments/payments.service.ts'}});
});
test('re-exports resolve to the declaring file and do not duplicate declarations',async t=>{
 const index=await indexProject(await repo(t,nest));
 const barrel=index.files.find(f=>f.path==='src/index.ts');
 assert.deepEqual(barrel.symbols,[]);
 assert.deepEqual(barrel.reexports,[
  {name:'ChargeResult',file:'src/payments/payments.service.ts',symbol:'ChargeResult'},
  {name:'Orders',file:'src/orders/orders.service.ts',symbol:'OrdersService'},
  {name:'PaymentsService',file:'src/payments/payments.service.ts',symbol:'PaymentsService'}
 ]);
 assert.deepEqual(barrel.dependencies.sort(),['src/orders/orders.service.ts','src/payments/payments.service.ts']);
});
test('symbol links: injection, this.dep.method() calls, module providers and type references',async t=>{
 const index=await indexProject(await repo(t,nest));
 const links=index.files.find(f=>f.path==='src/orders/orders.service.ts').links.map(l=>[l.from,l.kind,l.file,l.to].join(' '));
 for(const expected of ['OrdersService inject src/payments/payments.service.ts PaymentsService','OrdersService inject src/orders/clock.ts ORDER_CLOCK','OrdersService inject src/orders/clock.ts Clock','OrdersService.create call src/payments/payments.service.ts PaymentsService.charge','OrdersService.create type src/orders/dto/create-order.dto.ts CreateOrderDto'])assert.ok(links.includes(expected),expected+' in '+links.join('; '));
 const module=index.files.find(f=>f.path==='src/orders/orders.module.ts').links.map(l=>[l.kind,l.to].join(' '));
 assert.ok(module.includes('module-provider OrdersService')&&module.includes('module-import PaymentsModule')&&module.includes('module-export OrdersService'));
 assert.equal(index.stats.graph.byKind.call>=1,true);
});
test('tsconfig paths and baseUrl resolve aliased types; traversal mappings are ignored',async t=>{
 const root=await repo(t,{
  'tsconfig.json':JSON.stringify({compilerOptions:{baseUrl:'.',paths:{'@app/*':['src/*'],'@evil/*':['../outside/*'],'@abs/*':['/etc/*']}}}),
  'src/shared/money.ts':'export interface Money { cents: number }',
  'src/billing.ts':`import type { Money } from '@app/shared/money';\nimport type { X } from '@evil/x';\nexport function bill(total: Money, other: X): Money { return total; }`
 });
 const index=await indexProject(root);
 assert.deepEqual(index.options.paths,{'@app/*':['src/*']});
 const bill=sym(index,'src/billing.ts','bill');
 assert.deepEqual(bill.parameters[0],{name:'total',type:'Money',optional:false,typeText:'Money',typeFile:'src/shared/money.ts'});
 assert.equal(bill.parameters[1].typeFile,undefined);
 assert.deepEqual(index.files.find(f=>f.path==='src/billing.ts').dependencies,['src/shared/money.ts']);
});
test('type text is bounded and drops literals, module paths and secret-looking words',()=>{
 assert.equal(sanitizeType('"sk-live-abc" | number'),'string | number');
 assert.equal(sanitizeType('`prefix-${string}`'),'string');
 assert.equal(sanitizeType('import("/workspace/src/a").Order'),'Order');
 assert.equal(sanitizeType('{ apiKey: string }'),undefined);
 assert.equal(sanitizeType('{ password: string }'),undefined);
 assert.equal(sanitizeType('AKIA1234567890ABCDEF12'),undefined);
 assert.equal(sanitizeType('A'.repeat(500)).length,200);
 assert.equal(sanitizeType('Map<string, Order[]>'),'Map<string, Order[]>');
 assert.equal(sanitizeType('a\\b'),undefined);
});
test('secret-looking identifiers and sensitive members never enter the index',async t=>{
 const index=await indexProject(await repo(t,{'src/vault.ts':`export class Vault {\n  apiKey = 'k';\n  token(): string { return 'sk_live_0123456789abcdef'; }\n  read(secretName: string, id: string): string { return id; }\n}\nexport function sk_live_51H8x7Y2eZvKYlo2C0123(){}\nexport const config = { password: 'hunter2' };`}));
 const text=JSON.stringify(index);
 assert.doesNotMatch(text,/apiKey|hunter2|sk_live|secretName/i);
 const vault=sym(index,'src/vault.ts','Vault');
 assert.deepEqual(vault.methods.map(m=>m.name),['read']);
 assert.deepEqual(vault.methods[0].parameters.map(p=>p.name),['destructured','id']);
});
test('parse errors yield no declarations without failing the index',async t=>{
 const index=await indexProject(await repo(t,{'src/broken.ts':'export class { oops','src/ok.ts':'export function fine(n: number): number { return n; }'}));
 assert.deepEqual(index.files.find(f=>f.path==='src/broken.ts').symbols,[]);
 assert.equal(sym(index,'src/ok.ts','fine').returnsText,'number');
});
test('a dependency change refreshes checker data in dependents; unrelated files are reused',async t=>{
 const root=await repo(t,{'src/money.ts':'export interface Money { cents: number }','src/pay.ts':`import type { Money } from './money.js';\nexport function pay(m: Money) { return m.cents; }`,'src/other.ts':'export function other(): string { return ""; }'});
 const a=await indexProject(root);assert.equal(a.stats.parsed,3);
 assert.equal(sym(a,'src/pay.ts','pay').returnsText,'number');
 await write(root,'src/money.ts','export interface Money { cents: string }');
 const b=await indexProject(root);
 assert.equal(sym(b,'src/pay.ts','pay').returnsText,'string','dependent re-extracted');
 assert.equal(b.stats.parsed,2);assert.equal(b.stats.reused,1);
 // Rename: identical content at a new path invalidates the importer.
 await rename(join(root,'src/money.ts'),join(root,'src/cash.ts'));
 const c=await indexProject(root);
 assert.equal(sym(c,'src/pay.ts','pay').parameters[0].typeFile,undefined);
 assert.equal(sym(c,'src/pay.ts','pay').returnsText,'any');
 await write(root,'src/pay.ts',`import type { Money } from './cash.js';\nexport function pay(m: Money) { return m.cents; }`);
 const d=await indexProject(root);assert.equal(sym(d,'src/pay.ts','pay').parameters[0].typeFile,'src/cash.ts');
 // Add a previously unresolved module: the importer is refreshed.
 await write(root,'src/late.ts',`import { Later } from './later.js';\nexport function use(l: Later) { return l; }`);
 const e=await indexProject(root);assert.equal(sym(e,'src/late.ts','use').parameters[0].typeFile,undefined);
 await write(root,'src/later.ts','export interface Later { at: number }');
 const f=await indexProject(root);assert.equal(sym(f,'src/late.ts','use').parameters[0].typeFile,'src/later.ts');
 // Delete: the record disappears and the dependent loses the type.
 await rm(join(root,'src/later.ts'));
 const g=await indexProject(root);assert.ok(!g.files.some(x=>x.path==='src/later.ts'));assert.equal(sym(g,'src/late.ts','use').parameters[0].typeFile,undefined);
});
test('a poisoned cache is revalidated: forged paths, symbols and links are never trusted',async t=>{
 const root=await repo(t,{'src/a.ts':'export function alpha(x: number): number { return x; }'});
 const first=await indexProject(root);
 const cache=join(root,'.a8n/project-index.json');
 const poisoned=JSON.parse(await readFile(cache,'utf8'));
 const rec=poisoned.files[0];
 rec.symbols=[{name:'alpha',kind:'function',parameters:[{name:'x',type:'"leaked-secret"',optional:false}]}];
 poisoned.files.push({...rec,path:'../../etc/passwd'},{...rec,path:'src/ghost.ts'},{...rec,path:'__proto__'});
 rec.links=[{kind:'call',file:'../outside.ts',to:'x'}];
 await writeFile(cache,JSON.stringify(poisoned));
 const second=await indexProject(root);
 assert.deepEqual(second.files.map(f=>f.path),['src/a.ts']);
 assert.deepEqual(second.files[0].symbols,first.files[0].symbols);
 assert.equal(second.stats.reused,0);
 assert.doesNotMatch(JSON.stringify(second),/leaked-secret|passwd|ghost|outside/);
 // A forged but well-formed record with a matching key is still bounded by cacheSafe.
 const forged=JSON.parse(await readFile(cache,'utf8'));forged.files[0].symbols=[{name:'alpha',kind:'function',note:'x'.repeat(5000)}];await writeFile(cache,JSON.stringify(forged));
 assert.deepEqual((await indexProject(root)).files[0].symbols,first.files[0].symbols);
 for(const garbage of ['not json','null','[]','{"version":4,"files":"x"}','{"version":4,"engine":"typescript:5.8.3","scope":"git","files":[null,1,{"path":1}]}']){await writeFile(cache,garbage);assert.deepEqual((await indexProject(root)).files[0].symbols,first.files[0].symbols);}
});
test('symlinks escaping the root, oversized and sensitive files are not indexed',async t=>{
 const outside=await mkdtemp(join(tmpdir(),'a8n-outside-'));t.after(()=>rm(outside,{recursive:true,force:true}));
 await writeFile(join(outside,'leak.ts'),'export function leakedOutside(){}');
 const root=await repo(t,{'src/ok.ts':'export function ok(){}','src/big.ts':'export function big(){}\n//'+'x'.repeat(200*1024),'src/secrets.ts':'export function s(){}','src/aws-credentials.ts':'export function c(){}','src/.env.ts':'export function e(){}'});
 let linked=true;try{await symlink(join(outside,'leak.ts'),join(root,'src/link.ts'));}catch{linked=false;}
 const index=await indexProject(root);
 assert.deepEqual(index.files.map(f=>f.path),['src/ok.ts']);
 assert.doesNotMatch(JSON.stringify(index),/leakedOutside/);
 if(!linked)t.diagnostic('symlink creation not permitted on this host; escape case not exercised');
});
test('indexing is byte-identical across runs and cache states',async t=>{
 const root=await repo(t,nest);
 await indexProject(root);const one=await readFile(join(root,'.a8n/project-index.json'),'utf8');
 await indexProject(root);const two=await readFile(join(root,'.a8n/project-index.json'),'utf8');
 await rm(join(root,'.a8n'),{recursive:true});await indexProject(root);const three=await readFile(join(root,'.a8n/project-index.json'),'utf8');
 assert.equal(one,two);assert.equal(one,three);
});
test('conventions are counted evidence and drive placement suggestions',async t=>{
 const root=await repo(t,{...nest,'src/orders/orders.service.spec.ts':'test','src/payments/payments.service.spec.ts':'test','src/orders/orders.controller.ts':`import { Controller } from '@nestjs/common';\n@Controller('orders') export class OrdersController {}`,'package.json':JSON.stringify({devDependencies:{jest:'29'}})});
 const index=await indexProject(root),c=index.conventions;
 assert.equal(c.imports.relativeExtension.value,'.js');assert.equal(c.imports.relativeExtension.confidence,'high');
 assert.equal(c.layout.value,'feature');assert.deepEqual(c.layout.featureDirs,['src/orders','src/payments']);
 assert.equal(c.specs.suffix.value,'.spec');assert.equal(c.specs.placement.value,'colocated');assert.equal(c.specs.placement.count,2);assert.equal(c.specs.runner,'jest');
 assert.equal(c.dto.value,'feature/dto');
 assert.deepEqual(c.classSuffixes.counts.find(x=>x.suffix==='Service'),{suffix:'Service',count:2});
 assert.deepEqual(c.naming.suffixes.find(s=>s.suffix==='service').count,2);
 const w=suggestPlacement(index,{kind:'workflow',feature:'orders'});
 assert.equal(w.path,'src/orders/orders.workflow.ts');assert.equal(w.exists,false);assert.ok(w.evidence.some(e=>e.includes('src/orders')));
 assert.equal(suggestPlacement(index,{kind:'workflow',feature:'Refunds'}).path,'src/refunds/refunds.workflow.ts');
 assert.equal(suggestPlacement(index,{kind:'spec',feature:'orders',target:'src/orders/orders.workflow.ts'}).path,null,'unindexed target');
 assert.equal(suggestPlacement(index,{kind:'spec',feature:'orders',target:'src/orders/orders.module.ts'}).path,'src/orders/orders.module.spec.ts');
 assert.equal(suggestPlacement(index,{kind:'provider',feature:'payments'}).path,'src/payments/payments.service.ts');
 assert.equal(suggestPlacement(index,{kind:'provider',feature:'payments'}).exists,true);
 assert.equal(suggestPlacement(index,{kind:'workflow',feature:'../etc'}).path,null);
 assert.equal(suggestPlacement(index,{kind:'shell',feature:'orders'}).path,null);
 // Empty repository: no evidence means no confidence, not a guess presented as fact.
 const empty=suggestPlacement({files:[]},{kind:'workflow',feature:'orders'});assert.equal(empty.confidence,'low');assert.ok(empty.evidence.some(e=>/no layout evidence/.test(e)));
});
test('module placement returns the existing feature @Module or a counted suggestion',async t=>{
 const index=await indexProject(await repo(t,nest));
 assert.deepEqual(suggestPlacement(index,{kind:'module',feature:'orders'}),{path:'src/orders/orders.module.ts',symbol:'OrdersModule',evidence:suggestPlacement(index,{kind:'module',feature:'orders'}).evidence,confidence:'high',exists:true});
 assert.equal(suggestPlacement(index,{kind:'module',feature:'payments'}).path,'src/payments/payments.module.ts');
 const fresh=suggestPlacement(index,{kind:'module',feature:'refunds'});assert.equal(fresh.path,'src/refunds/refunds.module.ts');assert.equal(fresh.exists,false);
 assert.equal(suggestPlacement({files:[]},{kind:'module',feature:'orders'}).path,null);
});
test('import cycles: a change anywhere in the cycle refreshes every member and its importers',async t=>{
 const root=await repo(t,{'src/a.ts':`import type { B } from './b.js';\nexport interface A { b?: B; n: number }`,'src/b.ts':`import type { A } from './a.js';\nexport interface B { a?: A; s: string }`,'src/use.ts':`import type { A } from './a.js';\nexport function size(x: A) { return x.n; }`,'src/alone.ts':'export const z = 1;'});
 const first=await indexProject(root);assert.equal(first.stats.parsed,4);
 await write(root,'src/b.ts',`import type { A } from './a.js';\nexport interface B { a?: A; s: number }`);
 const second=await indexProject(root);
 assert.equal(second.stats.parsed,3);assert.equal(second.stats.reused,1);
 assert.equal(sym(second,'src/b.ts','B').fields.find(f=>f.name==='s').typeText,'number');
 const keys=Object.fromEntries(second.files.map(f=>[f.path,f.key]));assert.equal(keys['src/a.ts'],keys['src/b.ts']);assert.notEqual(keys['src/use.ts'],keys['src/a.ts']);
});
test('JSDoc summaries and decorator routes are indexed, bounded and sanitized',async t=>{
 const index=await indexProject(await repo(t,{'src/refunds.controller.ts':`import { Controller, Post, Get } from '@nestjs/common';
/** Handles refund requests from the support desk. Second sentence is dropped. */
@Controller('refunds')
export class RefundsController {
  /** Give the customer their money back, see https://internal.example/x and "quoted-secret-ish". */
  @Post(':orderId/issue') issue(orderId: string) { return orderId; }
  /** Uses the api key sk_live_0123456789abcdefghij to call out. */
  @Get('status') status() { return 1; }
  @Post(\`\${'x'}\`) dynamic() { return 0; }
  @Get('../../etc') escape() { return 0; }
}
/**
 * Lists refund reasons.
 */
export enum RefundReason { Damaged, LateDelivery }`}));
 const c=sym(index,'src/refunds.controller.ts','RefundsController');
 assert.equal(c.doc,'Handles refund requests from the support desk.');
 assert.equal(c.route,'refunds');assert.equal(c.httpMethod,undefined);
 const m=Object.fromEntries(c.methods.map(x=>[x.name,x]));
 assert.equal(m.issue.doc,'Give the customer their money back, see and .');
 assert.equal(m.issue.route,':orderId/issue');assert.equal(m.issue.httpMethod,'POST');
 assert.equal(m.status.doc,undefined,'secret-looking summaries are dropped');assert.equal(m.status.route,'status');
 assert.equal(m.dynamic.route,undefined);assert.equal(m.escape.route,undefined);
 const e=sym(index,'src/refunds.controller.ts','RefundReason');assert.deepEqual(e.members,['Damaged','LateDelivery']);assert.equal(e.doc,'Lists refund reasons.');
 assert.doesNotMatch(JSON.stringify(index),/sk_live|quoted-secret|internal\.example|etc/);
});
test('cache poisoning: redirected cache files, oversized caches, prototype keys and stale versions',async t=>{
 const root=await repo(t,{'src/a.ts':'export function alpha(x: number): number { return x; }'});
 const clean=await indexProject(root),cache=join(root,'.a8n/project-index.json');
 const good=JSON.parse(await readFile(cache,'utf8'));
 // Prototype keys inside an otherwise valid record are rejected, not merged.
 const proto=structuredClone(good);proto.files[0].symbols=JSON.parse('[{"name":"alpha","kind":"function","__proto__":{"polluted":true},"parameters":[]}]');
 await writeFile(cache,JSON.stringify(proto));
 const p=await indexProject(root);assert.equal(p.stats.reused,0);assert.deepEqual(p.files[0].symbols,clean.files[0].symbols);assert.equal({}.polluted,undefined);
 // Older schema versions are ignored.
 await writeFile(cache,JSON.stringify({...good,version:3}));assert.equal((await indexProject(root)).stats.reused,0);
 // Oversized caches are not read.
 await writeFile(cache,JSON.stringify(good).replace('"files"','"pad":"'+'x'.repeat(17*1024*1024)+'","files"'));assert.equal((await indexProject(root)).stats.reused,0);
 // A cache that is a symlink to an outside file is not read, and the outside file is never written.
 const outside=await mkdtemp(join(tmpdir(),'a8n-cache-out-'));t.after(()=>rm(outside,{recursive:true,force:true}));
 const target=join(outside,'victim.json');await writeFile(target,JSON.stringify(good));
 await rm(cache);let linked=true;try{await symlink(target,cache);}catch{linked=false;}
 if(linked){const r=await indexProject(root);assert.equal(r.stats.reused,0);assert.equal(await readFile(target,'utf8'),JSON.stringify(good),'outside file untouched');}
 // A redirected .a8n directory fails closed.
 const other=await repo(t,{'src/b.ts':'export const b = 1;'});await rm(join(other,'.a8n'),{recursive:true,force:true});
 let dirLinked=true;try{await symlink(outside,join(other,'.a8n'),'junction');}catch{dirLinked=false;}
 if(dirLinked)await assert.rejects(indexProject(other),{code:'E2930'});
 if(!linked||!dirLinked)t.diagnostic('symlink creation not permitted on this host; some redirect cases not exercised');
});
test('may-impact invalidation: body-only edits stay local; API edits reach transitive dependents',async t=>{
 const root=await repo(t,{
  'src/base.ts':`export interface Money { cents: number }\nexport const LIMITS = { max: 10 };\nexport function total(m: Money): number { return m.cents; }`,
  'src/mid.ts':`import { total, type Money } from './base.js';\nexport class Billing { sum(m: Money) { return total(m); } }`,
  'src/top.ts':`import { Billing } from './mid.js';\nexport class Invoices { constructor(private readonly b: Billing) {} run() { return this.b.sum({ cents: 1 }); } }`,
  'src/limits.ts':`import { LIMITS } from './base.js';\nexport function limit() { return LIMITS.max; }`
 });
 const first=await indexProject(root);assert.equal(first.stats.parsed,4);
 // Body-only edit: API unchanged, dependents reused.
 await write(root,'src/base.ts',`export interface Money { cents: number }\nexport const LIMITS = { max: 10 };\nexport function total(m: Money): number { return m.cents * 1; }`);
 const body=await indexProject(root);assert.equal(body.stats.parsed,1);assert.equal(body.stats.reused,3);
 // Exported value type change: dependents that can observe it are re-extracted.
 await write(root,'src/base.ts',`export interface Money { cents: number }\nexport const LIMITS = { max: 'ten' };\nexport function total(m: Money): number { return m.cents * 1; }`);
 const value=await indexProject(root);assert.equal(value.stats.parsed,4,'every importer of base, directly or transitively');
 assert.equal(sym(value,'src/limits.ts','limit').returnsText,'string');
 // Signature change in the middle reaches only its dependents.
 await write(root,'src/mid.ts',`import { total, type Money } from './base.js';\nexport class Billing { sum(m: Money): string { return String(total(m)); } }`);
 const mid=await indexProject(root);assert.equal(mid.stats.parsed,2);
 assert.equal(sym(mid,'src/top.ts','Invoices').methods[0].returnsText,'string');
 // A fresh process (no in-memory reuse) reaches the same result from the persisted cache.
 const again=await indexProject(root);assert.equal(again.stats.reused,4);
 assert.deepEqual(again.files.map(f=>[f.path,f.key,f.api]),mid.files.map(f=>[f.path,f.key,f.api]));
});
test('secret filter precision: type-level names may say Token; values, literals and env access never enter',async t=>{
 // Fake secret-shaped values are assembled at runtime so the source holds no scanner-matching literal.
 const FAKE_STRIPE=['sk','live','51Hx'+'Q2eZvKYlo2C8mNpQrStUv'].join('_'),FAKE_AWS='AK'+'IA'+'IOSFODNN7'+'EXAMPLE';
 const root=await repo(t,{'src/billing/card.ts':`export interface CardToken { tokenId: string; last4: string }
export class TokenBucket { capacity = 10; take(n: number): boolean { return n <= this.capacity; } }
export type SecretRotationPolicy = { days: number };
export enum TokenKind { Card, Bank }
export const API_TOKEN = "${FAKE_STRIPE}";
export const STRIPE_SECRET = process.env.STRIPE_SECRET_KEY ?? "fallback-secret-value";
export const ApiKeyHolder = { value: "${FAKE_AWS}" };
export function getToken(): string { return process.env.SESSION_TOKEN ?? ""; }
export class PasswordVault { open(): void {} }
export class Charger { charge(card: CardToken, bucket: TokenBucket): Promise<CardToken> { return Promise.resolve(card); } }`});
 const index=await indexProject(root),text=JSON.stringify(index),names=index.files[0].symbols.map(s=>s.name);
 assert.deepEqual(names,['CardToken','Charger','SecretRotationPolicy','TokenBucket','TokenKind']);
 assert.deepEqual(sym(index,'src/billing/card.ts','CardToken').fields.map(f=>f.name),['last4'],'field names stay strict');
 const charge=sym(index,'src/billing/card.ts','Charger').methods[0];
 assert.deepEqual(charge.parameters.map(p=>[p.name,p.typeText,p.typeFile]),[['card','CardToken','src/billing/card.ts'],['bucket','TokenBucket','src/billing/card.ts']]);
 assert.equal(charge.returnsText,'Promise<CardToken>');
 for(const leaked of ['sk_live','STRIPE_SECRET','SESSION_TOKEN','fallback-secret','AKIA','API_TOKEN','ApiKeyHolder','PasswordVault','getToken','process.env','tokenId'])assert.ok(!text.includes(leaked),leaked);
 assert.ok(index.files[0].links.some(l=>l.from==='Charger.charge'&&l.kind==='type'&&l.to==='CardToken'));
});
test('module-level router registrations and private helpers produce file-level call edges',async t=>{
 const index=await indexProject(await repo(t,{
  'src/services/invoice.service.ts':'export class InvoiceService { markPaid(id: string): void {} create(): void {} }',
  'src/routes/invoices.routes.ts':`import { InvoiceService } from '../services/invoice.service.js';\ndeclare const router: { post(path: string, h: () => void): void };\nconst service = new InvoiceService();\nrouter.post('/:id/paid', () => service.markPaid('x'));\nfunction helper() { service.create(); }\nexport const routes = 1;`
 }));
 const links=index.files.find(f=>f.path==='src/routes/invoices.routes.ts').links.map(l=>[l.from??'(file)',l.kind,l.to].join(' '));
 for(const e of ['(file) construct InvoiceService','(file) call InvoiceService.markPaid','(file) call InvoiceService.create'])assert.ok(links.includes(e),e+' in '+links.join('; '));
});
test('tsconfig extends: in-repo bases supply baseUrl/paths; package and outside-root bases are refused',async t=>{
 const outside=await mkdtemp(join(tmpdir(),'a8n-tsbase-'));t.after(()=>rm(outside,{recursive:true,force:true}));
 await writeFile(join(outside,'evil.json'),JSON.stringify({compilerOptions:{baseUrl:'.',paths:{'@evil/*':['x/*']}}}));
 const root=await repo(t,{
  'config/tsconfig.base.json':JSON.stringify({compilerOptions:{baseUrl:'..',paths:{'@shared/*':['packages/shared/*']}}}),
  'tsconfig.json':JSON.stringify({extends:['./config/tsconfig.base','@tsconfig/node20/tsconfig.json','../'+'x'.repeat(3)+'/evil.json'],compilerOptions:{strict:true}}),
  'packages/shared/money.ts':'export interface Money { cents: number }',
  'apps/api/pay.ts':`import type { Money } from '@shared/money';\nexport function pay(m: Money): number { return m.cents; }`
 });
 const index=await indexProject(root);
 assert.deepEqual(index.options,{baseUrl:'',paths:{'@shared/*':['packages/shared/*']}});
 assert.deepEqual(index.stats.tsconfig.files,['tsconfig.json','config/tsconfig.base.json']);
 assert.equal(index.stats.tsconfig.refused,2,'package-name base and outside-root base');
 assert.equal(sym(index,'apps/api/pay.ts','pay').parameters[0].typeFile,'packages/shared/money.ts');
 assert.doesNotMatch(JSON.stringify(index.options),/evil/);
 // Child options override the base; a cycle terminates.
 await writeFile(join(root,'config/tsconfig.base.json'),JSON.stringify({extends:'../tsconfig.json',compilerOptions:{baseUrl:'..',paths:{'@shared/*':['packages/shared/*']}}}));
 await writeFile(join(root,'tsconfig.json'),JSON.stringify({extends:'./config/tsconfig.base.json',compilerOptions:{paths:{'@lib/*':['packages/shared/*']}}}));
 const cyc=await indexProject(root);
 assert.deepEqual(cyc.options,{baseUrl:'',paths:{'@lib/*':['packages/shared/*']}});
 assert.equal(cyc.stats.tsconfig.refused,1,'the cycle back to tsconfig.json');
});
test('@Module lists expand const arrays and spreads; useClass wins over the token',async t=>{
 const index=await indexProject(await repo(t,{
  'src/users/user.repository.ts':'export class UserRepository {}',
  'src/users/create-user.service.ts':'export class CreateUserService {}',
  'src/users/users.controller.ts':'export class UsersController {}',
  'src/users/user.constants.ts':"export const USER_REPOSITORY = Symbol('USER_REPOSITORY');",
  'src/users/users.module.ts':`import { Module } from '@nestjs/common';
import { UserRepository } from './user.repository.js';
import { CreateUserService } from './create-user.service.js';
import { UsersController } from './users.controller.js';
import { USER_REPOSITORY } from './user.constants.js';
const controllers = [UsersController];
const handlers = [CreateUserService] as const;
const repositories = [{ provide: USER_REPOSITORY, useClass: UserRepository }];
@Module({ controllers: [...controllers], providers: [...repositories, ...handlers], exports: [USER_REPOSITORY] })
export class UsersModule {}`}));
 const m=sym(index,'src/users/users.module.ts','UsersModule').module;
 assert.deepEqual([m.controllers,m.providers,m.exports],[['UsersController'],['UserRepository','CreateUserService'],['USER_REPOSITORY']]);
 assert.deepEqual(m.sources,{UsersController:'src/users/users.controller.ts',UserRepository:'src/users/user.repository.ts',CreateUserService:'src/users/create-user.service.ts',USER_REPOSITORY:'src/users/user.constants.ts'});
});

test('native spec placement matches observed suffix and unique test directory, preserves tracked paths',async t=>{
 const root=await repo(t,{...nest,'tests/orders.test.ts':'export {}','tests/payments.test.ts':'export {}'});
 const index=await indexProject(root);
 const {nativeSpecPlacement,nativeStructureContext}=await import('../src/context-conventions.mjs');
 assert.equal(nativeSpecPlacement(index,'src/orders/checkout.workflow.ts').path,'tests/checkout.workflow.test.ts');
 assert.equal(nativeSpecPlacement(index,'src/orders/checkout.workflow.ts','src/orders/checkout.workflow.spec.ts').path,'src/orders/checkout.workflow.spec.ts');
 const ctx=nativeStructureContext(index,{items:[{path:'src/orders/orders.service.ts'}]});
 assert.deepEqual(ctx.existingDirectories,['src/orders']);
 assert.deepEqual(ctx.modules,[]);
 assert.equal(ctx.testSuffix.value,'.test');
 assert.equal(ctx.testPlacement.value,'separate');
 assert.doesNotMatch(JSON.stringify(ctx),/src\/payments|tests\/payments/);
 const mixed=await indexProject(await repo(t,{...nest,'test/orders.test.ts':'export {}','tests/payments.test.ts':'export {}'}));
 assert.equal(nativeSpecPlacement(mixed,'src/orders/checkout.workflow.ts').path,'src/orders/checkout.workflow.test.ts');
});

test('indexing preserves tracked cache bytes including ignored and deleted tracked paths',async t=>{
 const original='{"version":1,"owner":"keep exactly"}\n';
 const root=await repo(t,{'src/api.ts':'export function first(): number { return 1; }','.gitignore':'.a8n/\n','.a8n/project-index.json':original});
 const cache=join(root,'.a8n/project-index.json');
 execFileSync('git',['-C',root,'add','-f','--','.a8n/project-index.json']);
 const first=await indexProject(root);
 assert.ok(sym(first,'src/api.ts','first'));
 assert.equal(await readFile(cache,'utf8'),original);
 await write(root,'src/api.ts','export function second(): string { return "ok"; }');
 const second=await indexProject(root);
 assert.ok(sym(second,'src/api.ts','second'));
 assert.equal(sym(second,'src/api.ts','first'),undefined);
 assert.equal(await readFile(cache,'utf8'),original);
 // A user deletion must not be silently resurrected by a read/preview.
 await rm(cache);
 assert.ok(sym(await indexProject(root),'src/api.ts','second'));
 await assert.rejects(readFile(cache,'utf8'),{code:'ENOENT'});
 // Once untracked, normal cache persistence resumes.
 execFileSync('git',['-C',root,'rm','--cached','-f','--','.a8n/project-index.json']);
 await indexProject(root);
 assert.equal(JSON.parse(await readFile(cache,'utf8')).version,4);
});
