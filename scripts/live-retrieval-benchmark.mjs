// Live, grammar-constrained local model evaluation on fixed, independent labels.
// No label or expected symbol is sent to the model. No quality improvement is assumed.
import { readFile, mkdtemp, cp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createProvider } from '../src/providers.mjs';
import { indexProject,retrieveProject,retrieveProjectExpanded } from '../src/project-index.mjs';
import { measure,mean } from '../test/retrieval-bench-lib.mjs';
const root=fileURLToPath(new URL('..',import.meta.url));
const {queries}=JSON.parse(await readFile(join(root,'fixtures/independent-labels/queries-independent.json'),'utf8'));
const temp=await mkdtemp(join(tmpdir(),'a8n-live-retrieval-'));
const model=process.env.A8N_BENCH_MODEL??'qwen-expand';
const provider=createProvider({provider:'ollama',model,baseUrl:process.env.A8N_BENCH_URL??'http://127.0.0.1:18084/v1',workspace:temp});
const indexes=new Map(),rows=[];
try{
 for(const name of new Set(queries.map(q=>q.repo))){
  const target=join(temp,name);await cp(name==='native-nest'?join(root,'fixtures/native-nest'):join(root,'fixtures/context-repos',name),target,{recursive:true});
  execFileSync('git',['init','-q',target]);indexes.set(name,await indexProject(target));
 }
 for(const q of queries){
  const index=indexes.get(q.repo);
  if(q.relevant.some(path=>!index.files.some(f=>f.path===path)))throw Error('Missing benchmark label: '+q.repo);
  const baseline=measure(retrieveProject(index,q.prompt).items,q),start=performance.now();
  const result=await retrieveProjectExpanded(index,q.prompt,{provider});
  rows.push({repo:q.repo,prompt:q.prompt,baseline,expanded:measure(result.items,q),source:result.expansion.source,terms:result.expansion.terms,elapsedMs:Math.round(performance.now()-start)});
 }
 const agg=key=>({recallAt5:mean(rows.map(r=>r[key].recall)),mrr:mean(rows.map(r=>r[key].rr)),symbolRecallAt5:mean(rows.filter(r=>r[key].symbols!==null).map(r=>r[key].symbols))});
 const real=rows.filter(r=>r.source==='provider').length;
 console.log(JSON.stringify({model,scope:'held-out retrieval; grammar constrained; no hosted model or live multi-role comparison',queries:rows.length,liveResponses:real,baseline:agg('baseline'),expanded:agg('expanded'),rows},null,2));
 if(real===0||rows.length!==queries.length)process.exitCode=1;
}finally{await rm(temp,{recursive:true,force:true});}
