// EVALUATION ONLY. Labels in fixtures/independent-labels were written by the
// coordinator without seeing this ranker, its lexicon or its output. Nothing in
// src/ may be tuned against this set; floors below are loose sanity checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rankRepository } from '../src/retrieval.mjs';
import { legacyRank, measure, mean, fmt, load } from './retrieval-bench-lib.mjs';
const here=fileURLToPath(new URL('..',import.meta.url));
test('independent held-out labels: old vs new vs new without lexicon',async t=>{
 const {queries}=JSON.parse(await readFile(join(here,'fixtures/independent-labels/queries-independent.json'),'utf8'));
 const indexes=new Map();
 for(const repo of [...new Set(queries.map(q=>q.repo))]){
  const dir=repo==='native-nest'?join(here,'fixtures/native-nest'):join(here,'fixtures/context-repos',repo);
  try{await access(join(dir,'src'));}catch{assert.equal(repo,'native-nest','only the external fixture may be absent');t.diagnostic('fixture '+repo+' not present; its queries are skipped');continue;}
  indexes.set(repo,await load(t,repo,dir));
 }
 const variants={old:(f,p)=>legacyRank(f,p),new:(f,p)=>rankRepository(f,p),noLexicon:(f,p)=>rankRepository(f,p,{lexicon:false})};
 const rows=[];
 for(const q of queries){const index=indexes.get(q.repo);if(!index)continue;
  for(const p of q.relevant)assert.ok(index.files.some(f=>f.path===p),'label refers to an indexed file: '+q.repo+' '+p);
  const m=Object.fromEntries(Object.entries(variants).map(([k,fn])=>[k,measure(fn(index.files,q.prompt).items,q)]));rows.push({q,m});
  t.diagnostic(`independent ${q.category??''} ${q.repo} | recall@5 old ${fmt(m.old.recall)} new ${fmt(m.new.recall)} noLex ${fmt(m.noLexicon.recall)} | RR old ${fmt(m.old.rr)} new ${fmt(m.new.rr)} noLex ${fmt(m.noLexicon.rr)} | ${q.prompt}`);}
 const agg=(r,k)=>({recall:mean(r.map(x=>x.m[k].recall)),mrr:mean(r.map(x=>x.m[k].rr)),symbols:mean(r.filter(x=>x.m[k].symbols!==null).map(x=>x.m[k].symbols))});
 const groups=[['all',rows],...[...new Set(rows.map(x=>x.q.category))].sort().map(c=>[c,rows.filter(x=>x.q.category===c)])];
 for(const [label,r] of groups){const s=Object.fromEntries(Object.keys(variants).map(k=>[k,agg(r,k)]));t.diagnostic(`independent ${label} (${r.length}): recall@5 old ${fmt(s.old.recall)} / new ${fmt(s.new.recall)} / noLex ${fmt(s.noLexicon.recall)}; MRR ${fmt(s.old.mrr)} / ${fmt(s.new.mrr)} / ${fmt(s.noLexicon.mrr)}; symbol recall@5 ${fmt(s.old.symbols)} / ${fmt(s.new.symbols)} / ${fmt(s.noLexicon.symbols)}`);}
 // Loose sanity floors only.
 assert.ok(rows.length>=10);
 assert.ok(agg(rows,'new').recall>=0.3,'new ranker recall@5 sanity floor');
});
