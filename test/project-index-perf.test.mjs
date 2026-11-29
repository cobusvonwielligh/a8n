import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { indexProject, retrieveProject, resetIndexMemo } from '../src/project-index.mjs';
import { rankRepository } from '../src/retrieval.mjs';
// Sanity bounds only (generous for slow CI hosts); timings are reported, not claimed.
const FEATURES=24,PER=50;// 1200 files, the indexer's MAX_FILES.
async function generate(root){
 execFileSync('git',['init','-q',root]);
 for(let d=0;d<FEATURES;d++){const dir=join(root,'src','feature'+d);await mkdir(join(dir,'dto'),{recursive:true});
  for(let i=0;i<PER;i++){const n=d*PER+i;
   if(i===0){await writeFile(join(dir,'dto','feature'+d+'.dto.ts'),`export class Feature${d}Dto { id!: string; amount${d}!: number; note?: string }\n`);continue;}
   if(i===1){await writeFile(join(dir,'feature'+d+'.module.ts'),`import { Module } from '@nestjs/common';\nimport { Service${n+1} } from './service${n+1}.js';\n@Module({ providers: [Service${n+1}], exports: [Service${n+1}] })\nexport class Feature${d}Module {}\n`);continue;}
   const prevName=i>2?`Service${n-1}`:d?`Service${(d-1)*PER+PER-1}`:null;
   const imp=(prevName?`import { ${prevName} } from '${i>2?'./service'+(n-1)+'.js':'../feature'+(d-1)+'/service'+((d-1)*PER+PER-1)+'.js'}';\n`:'')+`import { Feature${d}Dto } from './dto/feature${d}.dto.js';\n`;
   await writeFile(join(dir,'service'+n+'.ts'),`import { Injectable } from '@nestjs/common';\n${imp}/** Handles step ${n} of feature ${d}. */\n@Injectable()\nexport class Service${n} {\n  constructor(${prevName?`private readonly prev: ${prevName}`:''}) {}\n  async handle${n}(input: Feature${d}Dto): Promise<number> { return ${prevName?`await this.prev.handle${prevName.slice(7)}({ id: input.id } as never)`:'1'}; }\n}\n`);
  }}
}
test('1200-file repository: cold, warm and incremental timings; deterministic output',async t=>{
 const a=await mkdtemp(join(tmpdir(),'a8n-perf-a-')),b=await mkdtemp(join(tmpdir(),'a8n-perf-b-'));t.after(()=>Promise.all([rm(a,{recursive:true,force:true}),rm(b,{recursive:true,force:true})]));
 await generate(a);await generate(b);
 const time=async fn=>{const s=performance.now();const r=await fn();return [r,performance.now()-s];};
 const [cold,coldMs]=await time(()=>indexProject(a));
 assert.equal(cold.stats.files,FEATURES*PER);assert.equal(cold.stats.parsed,FEATURES*PER);assert.equal(cold.limited,false);
 assert.equal(cold.stats.graph.byKind['module-provider'],FEATURES);
 assert.ok(cold.stats.graph.byKind.call>=FEATURES*(PER-3),'call edges '+cold.stats.graph.byKind.call);
 const [warm,warmMs]=await time(()=>indexProject(a));assert.equal(warm.stats.reused,FEATURES*PER);
 // Two independent cold runs over identical content give byte-identical caches.
 await indexProject(b);
 assert.equal(await readFile(join(a,'.a8n/project-index.json'),'utf8'),await readFile(join(b,'.a8n/project-index.json'),'utf8'));
 const [ranked,rankMs]=await time(()=>retrieveProject(warm,'handle step 600 of feature 12 amount'));
 assert.ok(ranked.items.length>0&&ranked.bytes<=16000);
 assert.deepEqual(rankRepository([...warm.files].reverse(),'handle step 600 of feature 12 amount'),rankRepository(warm.files,'handle step 600 of feature 12 amount'));
 // Leaf edit: only the leaf is re-extracted. A dto edit invalidates its feature and every later feature that imports it transitively.
 const last=`src/feature${FEATURES-1}/service${FEATURES*PER-1}.ts`;
 await writeFile(join(a,last),(await readFile(join(a,last),'utf8'))+'\nexport const extra = 1;\n');
 const [leaf,leafMs]=await time(()=>indexProject(a));assert.equal(leaf.stats.parsed,1);
 // The same kind of edit seen by a fresh process: persisted cache only, no in-memory program.
 await writeFile(join(a,last),(await readFile(join(a,last),'utf8'))+'\nexport const extra2 = 2;\n');resetIndexMemo();
 const [fresh,freshMs]=await time(()=>indexProject(a));assert.equal(fresh.stats.parsed,1);
 // Body-only edit at the root of every chain: the API is unchanged, so only that file is re-extracted.
 const first='src/feature0/service2.ts';
 const original=await readFile(join(a,first),'utf8');assert.ok(original.includes('{ return 1; }'));
 await writeFile(join(a,first),original.replace('{ return 1; }','{ return 1 + 0; }'));
 const [body,bodyMs]=await time(()=>indexProject(a));assert.equal(body.stats.parsed,1,'body-only root edit re-extracted '+body.stats.parsed);
 await writeFile(join(a,'src/feature0/dto/feature0.dto.ts'),'export class Feature0Dto { id!: string; amount0!: number; note?: string; extra?: boolean }\n');
 const [root,rootMs]=await time(()=>indexProject(a));
 const expected=FEATURES*PER;// every service chains back to feature0
 assert.ok(root.stats.parsed>=FEATURES*(PER-2)&&root.stats.parsed<=expected,'root edit re-extracted '+root.stats.parsed);
 t.diagnostic(`files ${FEATURES*PER}: cold ${coldMs.toFixed(0)}ms, warm ${warmMs.toFixed(0)}ms, leaf edit ${leafMs.toFixed(0)}ms (1 re-extracted), leaf edit in a fresh process ${freshMs.toFixed(0)}ms, root body-only edit ${bodyMs.toFixed(0)}ms (${body.stats.parsed} re-extracted), root dto API edit ${rootMs.toFixed(0)}ms (${root.stats.parsed} re-extracted), rank ${rankMs.toFixed(0)}ms`);
 t.diagnostic('phases cold '+JSON.stringify(cold.stats.timings)+' warm '+JSON.stringify(warm.stats.timings)+' leaf '+JSON.stringify(leaf.stats.timings)+' body '+JSON.stringify(body.stats.timings));
 assert.ok(coldMs<180000&&warmMs<60000&&leafMs<120000&&rankMs<20000);
});
