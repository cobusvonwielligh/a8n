// Retrieval benchmark over hand-labelled fixture repositories. Compares the
// current ranking with a verbatim copy of the 508d554 ranking, evaluated on the
// same v4 index. Labels live in fixtures/context-repos/queries.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { legacyRank, measure, K, mean, fmt, load } from './retrieval-bench-lib.mjs';
import { rankRepository } from '../src/retrieval.mjs';
const here=fileURLToPath(new URL('..',import.meta.url));
test('retrieval benchmark: recall@5 and MRR on hand-labelled fixture repositories',async t=>{
 const {queries}=JSON.parse(await readFile(join(here,'fixtures/context-repos/queries.json'),'utf8'));
 const indexes=new Map();
 for(const repo of [...new Set(queries.map(q=>q.repo))]){
  const dir=repo==='native-nest'?join(here,'fixtures/native-nest'):join(here,'fixtures/context-repos',repo);
  try{await access(join(dir,'src'));}catch{t.diagnostic('fixture '+repo+' not present; its queries are skipped');continue;}
  indexes.set(repo,await load(t,repo,dir));
 }
 const rows=[];
 for(const q of queries){
  const index=indexes.get(q.repo);if(!index){assert.ok(q.optional,'required fixture missing: '+q.repo);continue;}
  for(const p of q.relevant)assert.ok(index.files.some(f=>f.path===p),'label refers to an indexed file: '+q.repo+' '+p);
  rows.push({q,now:measure(rankRepository(index.files,q.prompt).items,q),old:measure(legacyRank(index.files,q.prompt).items,q)});
 }
 const summary=split=>{const r=rows.filter(x=>!split||x.q.split===split);const sym=r.filter(x=>x.now.symbols!==null);return {n:r.length,now:{recall12:mean(r.map(x=>x.now.recall12)),recall:mean(r.map(x=>x.now.recall)),mrr:mean(r.map(x=>x.now.rr)),symbols:mean(sym.map(x=>x.now.symbols))},old:{recall12:mean(r.map(x=>x.old.recall12)),recall:mean(r.map(x=>x.old.recall)),mrr:mean(r.map(x=>x.old.rr)),symbols:mean(sym.map(x=>x.old.symbols))}};};
 for(const x of rows)t.diagnostic(`${x.q.split} ${x.q.repo} | recall@5 ${fmt(x.old.recall)} -> ${fmt(x.now.recall)} | RR ${fmt(x.old.rr)} -> ${fmt(x.now.rr)} | ${x.q.prompt}`);
 const all=summary(),held=summary('test'),dev=summary('dev');
 for(const [label,s] of [['all',all],['dev',dev],['test',held]])t.diagnostic(`${label} (${s.n} queries): recall@5 ${fmt(s.old.recall)} -> ${fmt(s.now.recall)}; MRR ${fmt(s.old.mrr)} -> ${fmt(s.now.mrr)}; symbol recall@5 ${fmt(s.old.symbols)} -> ${fmt(s.now.symbols)}; context recall (all returned items) ${fmt(s.old.recall12)} -> ${fmt(s.now.recall12)}`);
 // Regression guards set just below the values measured when this benchmark was
 // added (all: recall@5 0.915, MRR 0.961; held-out: recall@5 0.980). The
 // baseline's overall MRR (0.974) is higher; that is reported, not hidden.
 assert.ok(all.now.recall>=0.9,'recall@5 '+all.now.recall);
 assert.ok(all.now.mrr>=0.95,'MRR '+all.now.mrr);
 assert.ok(held.now.recall>=0.95,'held-out recall@5 '+held.now.recall);
 assert.ok(all.now.recall>=all.old.recall-1e-9&&held.now.recall>=held.old.recall-1e-9,'recall not worse than the 508d554 baseline');
});
test('hard held-out benchmark: paraphrase, DI-transitive, distractor and north-star queries',async t=>{
 const {queries}=JSON.parse(await readFile(join(here,'fixtures/context-repos/queries-hard.json'),'utf8'));
 const indexes=new Map();
 for(const repo of [...new Set(queries.map(q=>q.repo))]){
  const dir=repo==='native-nest'?join(here,'fixtures/native-nest'):join(here,'fixtures/context-repos',repo);
  try{await access(join(dir,'src'));}catch{assert.equal(repo,'native-nest','only the external fixture may be absent');t.diagnostic('fixture '+repo+' not present; its queries are skipped');continue;}
  indexes.set(repo,await load(t,repo,dir));
 }
 const rows=[];
 for(const q of queries){const index=indexes.get(q.repo);if(!index)continue;for(const p of q.relevant)assert.ok(index.files.some(f=>f.path===p),'label refers to an indexed file: '+q.repo+' '+p);rows.push({q,now:measure(rankRepository(index.files,q.prompt).items,q),old:measure(legacyRank(index.files,q.prompt).items,q)});}
 for(const x of rows)t.diagnostic(`${x.q.category} ${x.q.repo} | recall@5 ${fmt(x.old.recall)} -> ${fmt(x.now.recall)} | context recall ${fmt(x.old.recall12)} -> ${fmt(x.now.recall12)} | RR ${fmt(x.old.rr)} -> ${fmt(x.now.rr)} | symbols ${fmt(x.old.symbols??0)} -> ${fmt(x.now.symbols??0)} | ${x.q.prompt}`);
 const agg=r=>({n:r.length,old:{recall:mean(r.map(x=>x.old.recall)),recall12:mean(r.map(x=>x.old.recall12)),mrr:mean(r.map(x=>x.old.rr)),symbols:mean(r.map(x=>x.old.symbols??0))},now:{recall:mean(r.map(x=>x.now.recall)),recall12:mean(r.map(x=>x.now.recall12)),mrr:mean(r.map(x=>x.now.rr)),symbols:mean(r.map(x=>x.now.symbols??0))}});
 const report=(label,s)=>t.diagnostic(`${label} (${s.n}): recall@5 ${fmt(s.old.recall)} -> ${fmt(s.now.recall)}; context recall ${fmt(s.old.recall12)} -> ${fmt(s.now.recall12)}; MRR ${fmt(s.old.mrr)} -> ${fmt(s.now.mrr)}; symbol recall@5 ${fmt(s.old.symbols)} -> ${fmt(s.now.symbols)}`);
 const all=agg(rows);report('hard all',all);
 for(const c of [...new Set(rows.map(x=>x.q.category))].sort())report('hard '+c,agg(rows.filter(x=>x.q.category===c)));
 assert.ok(rows.length>=10);
 // Simulated RepoCoder-style second round: labelled symbols missing from the
 // top 5 are fed back as unresolved names (an oracle stand-in for a binder
 // that reports the names a failed plan tried to bind). Measures whether the
 // mechanism can recover, not end-to-end repair success.
 const retry=rows.filter(x=>x.now.symbols!==null&&x.now.symbols<1);let before=0,after=0;
 for(const x of retry){const index=indexes.get(x.q.repo);const first=rankRepository(index.files,x.q.prompt).items.slice(0,K);const missing=x.q.symbols.filter(n=>{const [o,m]=n.split('.');return !first.some(i=>i.symbols.some(s=>s.name===o&&(!m||(s.methods??[]).some(mm=>mm.name===m))));});const second=measure(rankRepository(index.files,x.q.prompt,{feedback:{unresolved:missing}}).items,x.q);before+=x.now.recall;after+=second.recall;t.diagnostic('feedback '+x.q.repo+' ['+missing.join(', ')+'] recall@5 '+fmt(x.now.recall)+' -> '+fmt(second.recall)+' symbols '+fmt(x.now.symbols)+' -> '+fmt(second.symbols));assert.ok(second.symbols>=x.now.symbols);}
 if(retry.length)t.diagnostic('feedback round ('+retry.length+' queries with missing symbols): recall@5 '+fmt(before/retry.length)+' -> '+fmt(after/retry.length));
});
test('paraphrase dev set: literal ranking vs lexicon expansion (tuning split)',async t=>{
 const {queries}=JSON.parse(await readFile(join(here,'fixtures/context-repos/queries-paraphrase-dev.json'),'utf8'));
 const indexes=new Map();for(const repo of [...new Set(queries.map(q=>q.repo))])indexes.set(repo,await load(t,repo,join(here,'fixtures/context-repos',repo)));
 const variants={old:(f,p)=>legacyRank(f,p),noLexicon:(f,p)=>rankRepository(f,p,{lexicon:false}),literal:(f,p)=>rankRepository(f,p)};
 const sums=Object.fromEntries(Object.keys(variants).map(k=>[k,{recall:0,rr:0}]));
 for(const q of queries){const index=indexes.get(q.repo);for(const p of q.relevant)assert.ok(index.files.some(f=>f.path===p),p);
  const line=[];for(const [k,fn] of Object.entries(variants)){const m=measure(fn(index.files,q.prompt).items,q);sums[k].recall+=m.recall;sums[k].rr+=m.rr;line.push(k+' '+fmt(m.recall));}
  t.diagnostic('paraphrase-dev '+q.repo+' | '+line.join(' | ')+' | '+q.prompt);}
 for(const [k,s] of Object.entries(sums))t.diagnostic(`paraphrase-dev ${k}: recall@5 ${fmt(s.recall/queries.length)}; MRR ${fmt(s.rr/queries.length)}`);
 assert.ok(sums.literal.recall/queries.length>=0.8,'paraphrase dev recall@5 with the default lexicon');
});
test('cross-framework held-out set (Fastify)',async t=>{
 const {queries}=JSON.parse(await readFile(join(here,'fixtures/context-repos/queries-frameworks.json'),'utf8'));
 const indexes=new Map();for(const repo of [...new Set(queries.map(q=>q.repo))])indexes.set(repo,await load(t,repo,join(here,'fixtures/context-repos',repo)));
 let o=0,n=0,orr=0,nrr=0;
 for(const q of queries){const index=indexes.get(q.repo);for(const p of q.relevant)assert.ok(index.files.some(f=>f.path===p),p);const a=measure(legacyRank(index.files,q.prompt).items,q),b=measure(rankRepository(index.files,q.prompt).items,q);o+=a.recall;n+=b.recall;orr+=a.rr;nrr+=b.rr;t.diagnostic(`framework ${q.repo} | recall@5 ${fmt(a.recall)} -> ${fmt(b.recall)} | RR ${fmt(a.rr)} -> ${fmt(b.rr)} | ${q.prompt}`);}
 t.diagnostic(`framework (${queries.length}): recall@5 ${fmt(o/queries.length)} -> ${fmt(n/queries.length)}; MRR ${fmt(orr/queries.length)} -> ${fmt(nrr/queries.length)}`);
 assert.equal(queries.length,6);
});
