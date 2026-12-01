import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {compile} from '../src/compiler.mjs';

const require=createRequire(import.meta.url);
const tsc=require.resolve('typescript/bin/tsc');
const slugs=['inventory-allocation','incident-triage','purchase-approval'];
const load=async(slug,file)=>JSON.parse(await readFile(new URL(`../examples/${slug}/${file}.json`,import.meta.url),'utf8'));
const executable=async(source)=>(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).runWorkflow;
for(const slug of slugs)test(`${slug}: independently specified cases match generated JS and strict TS`,async()=>{
 const workflow=await load(slug,'workflow'),fixtures=await load(slug,'fixtures');
 const output=compile(workflow);assert.deepEqual(output,compile(structuredClone(workflow)));
 const temp=await mkdtemp(join(tmpdir(),'a8n-example-'));
 try{
  const file=join(temp,'workflow.ts');await writeFile(file,output.ts);
  execFileSync(process.execPath,[tsc,'--strict','--target','ES2022','--module','ES2022','--outDir',temp,file],{stdio:'pipe'});
  const js=await executable(output.js),ts=await executable(await readFile(join(temp,'workflow.js'),'utf8'));
  assert.ok(fixtures.length>=8);
  for(const {name,body,expected} of fixtures){
   assert.deepEqual(js({body}),expected,`${name}: JS`);assert.deepEqual(ts({body}),expected,`${name}: TS`);
  }
  const sample=fixtures[0].body;const first=Object.keys(sample)[0];const missing={...sample};delete missing[first];
  for(const run of [js,ts]){
   assert.throws(()=>run({body:missing}),/Missing property/);
   assert.throws(()=>run({body:{...sample,[first]:String(sample[first])}}),/Expected number/);
  }
 }finally{await rm(temp,{recursive:true,force:true});}
});
