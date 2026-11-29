import test from 'node:test';
import assert from 'node:assert/strict';
import { expandQuery, validTerms, lexiconTerms, clearExpansionCache, MAX_TERMS } from '../src/context-expansion.mjs';
import { rankRepository } from '../src/retrieval.mjs';
const files=[{path:'src/billing/payments.service.ts',symbols:[{name:'PaymentsService',kind:'class',methods:[{name:'authorize',parameters:[{name:'amountMinor',type:'number'}]}]}]},{path:'src/shipping.ts',symbols:[{name:'dispatchParcel',kind:'function',parameters:[]}]},{path:'src/notes.ts',symbols:[{name:'charge',kind:'function',parameters:[]}]}];
test('frozen provider double: validated, bounded, cached by prompt hash and provider identity',async()=>{
 clearExpansionCache();let calls=0;
 const provider={provider:'double',model:'frozen',complete:async(system,user)=>{calls++;assert.match(system,/JSON array/);assert.deepEqual(JSON.parse(user),{request:'take the money'});return '```json\n["authorize","capturePayment","has space","sk_live_0123456789abcdef1234","apiKey",42,"authorize",'+Array.from({length:20},(_,i)=>'"term'+i+'"').join(',')+']\n```';}};
 const a=await expandQuery(provider,'take the money');
 assert.equal(a.source,'provider');assert.equal(a.terms.length,MAX_TERMS);
 assert.deepEqual(a.terms.slice(0,3),['authorize','capturePayment','term0']);
 assert.ok(!a.terms.some(t=>/sk_live|apiKey|space/.test(t)));
 const b=await expandQuery(provider,'take the money');assert.equal(b.source,'cache');assert.deepEqual(b.terms,a.terms);assert.equal(calls,1);
 await expandQuery({...provider,model:'other'},'take the money');assert.equal(calls,2,'cache key includes the model');
});
test('invalid model output and provider errors yield no terms; aborts propagate',async()=>{
 clearExpansionCache();
 for(const out of ['not json','{"terms":["x"]}','null','"authorize"'])assert.deepEqual(await expandQuery({complete:async()=>out},'q '+out),{terms:[],source:'invalid'});
 assert.deepEqual(await expandQuery({complete:async()=>{throw new Error('HTTP 500');}},'boom'),{terms:[],source:'invalid'});
 const ac=new AbortController();ac.abort();await assert.rejects(expandQuery({complete:async()=>'[]'},'abort me',{signal:ac.signal}),{name:'AbortError'});
 const late=new AbortController();await assert.rejects(expandQuery({complete:async()=>{late.abort();throw new Error('cancelled');}},'abort later',{signal:late.signal}));
});
test('no provider: deterministic lexicon fallback, or none when disabled',async()=>{
 const a=await expandQuery(null,'charge the card');assert.equal(a.source,'fallback');assert.ok(a.terms.includes('authorize'));
 assert.deepEqual(await expandQuery(null,'charge the card'),a);
 assert.deepEqual(await expandQuery(undefined,'charge the card',{fallback:null}),{terms:[],source:'fallback'});
 assert.deepEqual(lexiconTerms('zzz qqq'),[]);
 assert.deepEqual(validTerms('authorize'),[]);assert.deepEqual(validTerms(['ok_term','9bad','__proto__']),['ok_term']);
});
test('expansion terms rank below literal matches and are optional',()=>{
 const literal=rankRepository(files,'charge the card',{lexicon:false});
 assert.equal(literal.items[0].path,'src/notes.ts');assert.ok(!literal.items.some(i=>i.path==='src/billing/payments.service.ts'));
 const expanded=rankRepository(files,'charge the card',{lexicon:false,expansion:['authorize']});
 assert.equal(expanded.items[0].path,'src/notes.ts','a literal match still wins');assert.ok(expanded.items.some(i=>i.path==='src/billing/payments.service.ts'));
 assert.deepEqual(rankRepository(files,'charge the card',{lexicon:false,expansion:['bad term','x'.repeat(80)]}),literal);
 assert.ok(rankRepository(files,'ship the package').items.some(i=>i.path==='src/shipping.ts'),'default lexicon bridges ship/package to dispatchParcel');
 assert.deepEqual(rankRepository([...files].reverse(),'charge the card'),rankRepository(files,'charge the card'));
});
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { indexProject, retrieveProjectExpanded } from '../src/project-index.mjs';
test('retrieveProjectExpanded: provider terms first, lexicon fallback, invalid output falls back',async t=>{
 const root=await mkdtemp(join(tmpdir(),'a8n-expand-'));t.after(()=>rm(root,{recursive:true,force:true}));execFileSync('git',['init','-q',root]);
 for(const [p,s] of Object.entries({'src/fraud/risk.service.ts':'export class RiskService { scoreCardRisk(last4: string, amountMinor: number): number { return 0; } }','src/jobs/reminders.ts':'export function sendOverdueReminders(): number { return 0; }','src/other.ts':'export function unrelated(): void {}'})){await mkdir(dirname(join(root,p)),{recursive:true});await writeFile(join(root,p),s);}
 const index=await indexProject(root);clearExpansionCache();
 const prompt='Block suspicious transactions before we take the money';
 const plain=await retrieveProjectExpanded(index,prompt);
 assert.deepEqual(plain.expansion,{source:'lexicon',terms:[]});assert.ok(!plain.items.some(i=>i.path==='src/fraud/risk.service.ts'));
 const provider={provider:'double',model:'frozen',complete:async()=>'["scoreRisk","fraudCheck"]'};
 const model=await retrieveProjectExpanded(index,prompt,{provider});
 assert.deepEqual(model.expansion,{source:'provider',terms:['scoreRisk','fraudCheck']});
 assert.equal(model.items[0].path,'src/fraud/risk.service.ts');
 const broken=await retrieveProjectExpanded(index,'remind about late bills',{provider:{complete:async()=>'nope'}});
 assert.equal(broken.expansion.source,'lexicon');
});
