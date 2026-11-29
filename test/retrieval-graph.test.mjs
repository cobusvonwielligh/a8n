import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { indexProject, retrieveProject } from '../src/project-index.mjs';
import { rankRepository } from '../src/retrieval.mjs';
import { buildSymbolGraph, dependencyClosure } from '../src/symbol-graph.mjs';
async function repo(t,files){
 const root=await mkdtemp(join(tmpdir(),'a8n-graph-'));t.after(()=>rm(root,{recursive:true,force:true}));execFileSync('git',['init','-q',root]);
 for(const [p,text] of Object.entries(files)){await mkdir(dirname(join(root,p)),{recursive:true});await writeFile(join(root,p),text);}
 return root;
}
const app={
 'src/payments/payments.service.ts':`import { Injectable } from '@nestjs/common';
export interface ChargeReceipt { id: string }
@Injectable() export class PaymentsService { async charge(customerId: string, cents: number): Promise<ChargeReceipt> { return { id: customerId }; } }`,
 'src/orders/dto/create-order.dto.ts':`export class CreateOrderDto { customerId!: string; cents!: number; }`,
 'src/database/prisma.service.ts':`import { Injectable } from '@nestjs/common';
@Injectable() export class PrismaService { async save(table: string, row: object): Promise<void> {} }`,
 'src/orders/orders.service.ts':`import { Injectable } from '@nestjs/common';
import { PaymentsService } from '../payments/payments.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { CreateOrderDto } from './dto/create-order.dto.js';
@Injectable() export class OrdersService {
  constructor(private readonly payments: PaymentsService, private readonly db: PrismaService) {}
  async placeOrder(dto: CreateOrderDto) { const r = await this.payments.charge(dto.customerId, dto.cents); await this.db.save('orders', r); return r; }
}`,
 'src/orders/orders.module.ts':`import { Module } from '@nestjs/common';
import { OrdersService } from './orders.service.js';
@Module({ providers: [OrdersService] }) export class OrdersModule {}`,
 'src/reports/report.service.ts':`export class ReportService { orderTotals(): number { return 0; } }`,
 'src/marketing/newsletter.ts':`export function sendNewsletter(subject: string): void {}`
};
test('symbol graph contains the hand-derived DI, call, type and module edges',async t=>{
 const index=await indexProject(await repo(t,app));
 const g=buildSymbolGraph(index.files),has=(from,to,kind)=>g.edges.some(e=>e.from===from&&e.to===to&&e.kind===kind);
 const O='src/orders/orders.service.ts#OrdersService',P='src/payments/payments.service.ts#PaymentsService',D='src/database/prisma.service.ts#PrismaService';
 assert.ok(has(O,P,'inject'));assert.ok(has(O,D,'inject'));
 assert.ok(has(O+'.placeOrder',P+'.charge','call'));
 assert.ok(has(O+'.placeOrder',D+'.save','call'));
 assert.ok(has(O+'.placeOrder','src/orders/dto/create-order.dto.ts#CreateOrderDto','type'));
 assert.ok(has('src/orders/orders.module.ts#OrdersModule',O,'module-provider'));
 assert.ok(has('src/orders/orders.service.ts','src/payments/payments.service.ts','import'));
 assert.ok(has('src/orders/orders.service.ts',O,'contains')&&has(O,O+'.placeOrder','contains'));
 assert.ok(!g.edges.some(e=>(e.from.startsWith('src/reports')||e.to.startsWith('src/reports'))&&e.kind!=='contains'));
 const ids=g.nodes.map(n=>n.id);assert.deepEqual(ids,[...ids].sort());
 assert.deepEqual(dependencyClosure(g,['src/orders/orders.service.ts']).map(c=>[c.file,c.via]),[['src/database/prisma.service.ts','inject'],['src/orders/dto/create-order.dto.ts','type'],['src/payments/payments.service.ts','inject']]);
});
test('graph is bounded and independent of input order',()=>{
 const files=Array.from({length:30},(_,i)=>({path:'src/f'+String(i).padStart(2,'0')+'.ts',dependencies:i?['src/f00.ts']:[],symbols:[{name:'S'+i,kind:'class',methods:[{name:'m'}]}],links:i?[{from:'S'+i,kind:'inject',file:'src/f00.ts',to:'S0'}]:[]}));
 const a=buildSymbolGraph(files),b=buildSymbolGraph([...files].reverse());
 assert.deepEqual(a,b);
 const small=buildSymbolGraph(files,{maxNodes:10,maxEdges:5});
 assert.equal(small.stats.nodes,10);assert.ok(small.stats.edges<=5);assert.equal(small.stats.limited,true);
 // Links to unknown files or kinds are ignored, never invented.
 const odd=buildSymbolGraph([{path:'a.ts',symbols:[],links:[{kind:'call',file:'../x.ts',to:'X'},{kind:'eval',file:'a.ts',to:'Y'}]}]);
 assert.equal(odd.stats.edges,0);
});
test('DI closure: an order prompt retrieves the injected services and DTO with explanations',async t=>{
 const index=await indexProject(await repo(t,app));
 const r=retrieveProject(index,'place an order for a customer',{limit:6});
 const paths=r.items.map(i=>i.path);
 assert.equal(paths[0],'src/orders/orders.service.ts');
 for(const p of ['src/payments/payments.service.ts','src/database/prisma.service.ts','src/orders/dto/create-order.dto.ts'])assert.ok(paths.includes(p),p+' in '+paths.join(', '));
 assert.ok(!paths.includes('src/marketing/newsletter.ts'));
 const pay=r.items.find(i=>i.path==='src/payments/payments.service.ts');
 assert.deepEqual(pay.explain.closure,{via:'inject',from:'src/orders/orders.service.ts',depth:1});
 const top=r.items[0].explain;assert.equal(top.reason,'intent-match');assert.ok(top.matched.includes('order'));assert.ok(top.symbols.includes('OrdersService.placeOrder'));
 assert.ok(r.bytes<=16000);
});
test('ranking is identical for shuffled file order and repeated calls',async t=>{
 const index=await indexProject(await repo(t,app));
 const base=rankRepository(index.files,'charge the customer payment',{limit:8});
 for(let k=0;k<5;k++){const shuffled=[...index.files].sort((a,b)=>((a.hash.charCodeAt(k)*31)%17)-((b.hash.charCodeAt(k)*31)%17));assert.deepEqual(rankRepository(shuffled,'charge the customer payment',{limit:8}),base);}
 assert.equal(base.items[0].path,'src/payments/payments.service.ts');
});
test('byte budget is respected and never exceeded by closure items',async t=>{
 const index=await indexProject(await repo(t,app));
 for(const max of [300,900,2000]){const r=rankRepository(index.files,'place order',{maxBytes:max});assert.ok(r.bytes<=max,r.bytes+'<='+max);assert.equal(r.bytes,r.items.reduce((n,i)=>n+Buffer.byteLength(JSON.stringify(i))+1,0));}
});
test('planner context for the WhatsApp prompt includes the service file (smoke-test contract)',async t=>{
 const index=await indexProject(await repo(t,{'tsconfig.json':'{}','src/input.ts':'export interface SendInput { phoneNumber: string; text: string; }','src/whatsapp.service.ts':'export class WhatsAppService { async sendMessage(phoneNumber:string,text:string):Promise<{id:string}>{return {id:phoneNumber+text};} }'}));
 const paths=retrieveProject(index,'Send a WhatsApp message using SendInput').items.map(i=>i.path);
 assert.ok(paths.includes('src/whatsapp.service.ts'));assert.ok(paths.includes('src/input.ts'));
});
test('feedback re-retrieval: unresolved names, diagnostics, exclusions and boosts',async t=>{
 const index=await indexProject(await repo(t,app));
 const prompt='send the newsletter';
 const first=rankRepository(index.files,prompt,{limit:3}).items.map(i=>i.path);
 assert.equal(first[0],'src/marketing/newsletter.ts');assert.ok(!first.includes('src/reports/report.service.ts'));
 const again=rankRepository(index.files,prompt,{limit:3,feedback:{unresolved:['ReportService'],exclude:['src/marketing/newsletter.ts']}});
 assert.equal(again.items[0].path,'src/reports/report.service.ts');
 assert.ok(!again.items.some(i=>i.path==='src/marketing/newsletter.ts'));
 assert.equal(again.items[0].explain.reason,'intent-match');
 // A diagnostic naming a method pulls its class's members in.
 const method=rankRepository(index.files,prompt,{limit:3,feedback:{diagnostics:[{code:'UNKNOWN_METHOD',symbol:'PaymentsService.charge'}]}});
 assert.ok(method.items.some(i=>i.path==='src/payments/payments.service.ts'));
 // Field/type diagnostics emphasise type declarations among matches.
 const typed=rankRepository(index.files,'receipt',{limit:4,feedback:{diagnostics:[{code:'TYPE_MISMATCH',symbol:'ChargeReceipt'}]}});
 assert.equal(typed.items[0].path,'src/payments/payments.service.ts');assert.equal(typed.items[0].explain.symbols[0],'ChargeReceipt');
 // Provider diagnostics surface @Module classes.
 assert.ok(rankRepository(index.files,'orders',{limit:3,feedback:{diagnostics:[{code:'PROVIDER_UNAVAILABLE'}]}}).items.some(i=>i.path==='src/orders/orders.module.ts'));
 assert.equal(rankRepository(index.files,prompt,{limit:3,exclude:['src/marketing/newsletter.ts']}).items.some(i=>i.path==='src/marketing/newsletter.ts'),false);
 assert.equal(rankRepository(index.files,'report',{boost:['src/database/prisma.service.ts'],limit:2}).items.some(i=>i.path==='src/database/prisma.service.ts'),true);
 // Hostile feedback is ignored, not executed or echoed.
 const hostile=rankRepository(index.files,prompt,{limit:3,feedback:{unresolved:[{toString(){throw Error('x');}},'x'.repeat(10000)],diagnostics:[null,7,{code:'__proto__'}],exclude:'all'}});
 assert.deepEqual(hostile.items.map(i=>i.path),first);
});
