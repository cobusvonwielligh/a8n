import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {verifyRevision,image,localCli} from './reference-sandbox.mjs';
const root=await mkdtemp(join(tmpdir(),'a8n-control-flow-'));
try{
 const draft=JSON.parse(await readFile(new URL('../examples/control-flow/workflow.json',import.meta.url),'utf8'));
 const fixtures=new URL('../examples/control-flow/fixtures.json',import.meta.url);
 const report=await verifyRevision(draft,fixtures,join(root,'reference'));
 assert.equal(report.passed,true);assert.equal(report.results.length,4);
 console.log(JSON.stringify({...report,referenceProvenance:localCli?{version:'1.119.2'}:{image}},null,2));
}finally{await rm(root,{recursive:true,force:true});}
