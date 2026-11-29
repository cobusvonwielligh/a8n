import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { indexProject, retrieveProject } from '../src/project-index.mjs';
// Sanity bound only (generous for slow CI hosts); not a performance claim.
test('1000-file repository indexes, re-indexes from cache and ranks within generous bounds',async t=>{
 const root=await mkdtemp(join(tmpdir(),'a8n-perf-'));t.after(()=>rm(root,{recursive:true,force:true}));execFileSync('git',['init','-q',root]);
 for(let d=0;d<20;d++){await mkdir(join(root,'src','feature'+d),{recursive:true});for(let i=0;i<50;i++){const n=d*50+i,dep=n?`import { Service${n-1} } from '../feature${Math.floor((n-1)/50)}/service${n-1}.js';\n`:'';
  await writeFile(join(root,'src','feature'+d,'service'+n+'.ts'),`${dep}export interface Input${n} { id: string; amount${n}: number }\nexport class Service${n} {\n  constructor(${n?`private readonly prev: Service${n-1}`:''}) {}\n  async handle${n}(input: Input${n}): Promise<number> { return ${n?`await this.prev.handle${n-1}({ id: input.id, amount${n-1}: input.amount${n} })`:'input.amount0'}; }\n}\n`);}}
 let start=performance.now();const a=await indexProject(root);const cold=performance.now()-start;
 assert.equal(a.stats.files,1000);assert.equal(a.stats.parsed,1000);
 assert.equal(a.stats.graph.byKind.call,999);assert.equal(a.stats.graph.byKind.inject,999);
 start=performance.now();const b=await indexProject(root);const warm=performance.now()-start;
 assert.equal(b.stats.reused,1000);
 start=performance.now();const r=retrieveProject(b,'handle amount for service 500 input');const rank=performance.now()-start;
 assert.ok(r.items.length>0&&r.bytes<=16000);
 // Editing the root of the chain invalidates all 999 dependents (conservative closure keys).
 await writeFile(join(root,'src/feature0/service0.ts'),(await readFile(join(root,'src/feature0/service0.ts'),'utf8')).replace('amount0: number','amount0: number; note?: string'));
 const c=await indexProject(root);assert.equal(c.stats.parsed,1000);
 // Editing a leaf only re-extracts that file.
 await writeFile(join(root,'src/feature19/service999.ts'),(await readFile(join(root,'src/feature19/service999.ts'),'utf8'))+'\nexport const extra = 1;\n');
 const d=await indexProject(root);assert.equal(d.stats.parsed,1);assert.equal(d.stats.reused,999);
 t.diagnostic(`cold ${cold.toFixed(0)}ms, warm ${warm.toFixed(0)}ms, rank ${rank.toFixed(0)}ms`);
 assert.ok(cold<120000&&warm<60000&&rank<20000,'cold '+cold+' warm '+warm+' rank '+rank);
});
