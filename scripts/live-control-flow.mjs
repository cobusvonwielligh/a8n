import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {comparisonReferenceMatrix} from './compiler-reference-matrix.mjs';
import {arithmeticReferenceMatrix} from './compiler-arithmetic-reference.mjs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {verifyRevision,image,localCli} from './reference-sandbox.mjs';
const root=await mkdtemp(join(tmpdir(),'a8n-control-flow-'));
try{
 const draft=JSON.parse(await readFile(new URL('../examples/control-flow/workflow.json',import.meta.url),'utf8'));
 const fixtures=new URL('../examples/control-flow/fixtures.json',import.meta.url);
 const report=await verifyRevision(draft,fixtures,join(root,'reference'));
 assert.equal(report.passed,true);assert.equal(report.results.length,4);
 const composite=JSON.parse(await readFile(new URL('../examples/composite-flow/workflow.json',import.meta.url),'utf8'));
 const second=await verifyRevision(composite,new URL('../examples/composite-flow/fixtures.json',import.meta.url),join(root,'composite'));
 assert.equal(second.passed,true);assert.equal(second.results.length,3);
 const scenarios=JSON.parse(await readFile(new URL('../fixtures/compiler-differential/scenarios.json',import.meta.url),'utf8'));
 const matrix=comparisonReferenceMatrix(scenarios.comparisons);
 const matrixFixtures=join(root,'comparison-fixtures.json');
 await writeFile(matrixFixtures,JSON.stringify(matrix.fixtures));
 const errorProbes=[
  {name:'numeric-string',body:{scenario:'number.equals',value:'7'}},
  {name:'number-in-string-comparison',body:{scenario:'string.contains',value:7}},
  {name:'number-in-boolean-comparison',body:{scenario:'boolean.equals',value:1}},
  {name:'missing-comparison-value',body:{scenario:'string.contains'}},
  {name:'missing-dispatch-field',body:{value:7}}
 ];
 const comparisons=await verifyRevision(matrix.workflow,matrixFixtures,join(root,'comparisons'),{errorProbes});
 assert.equal(comparisons.passed,true);assert.equal(comparisons.results.length,matrix.fixtures.length);
 assert.equal(comparisons.errorBehavior.observations.length,errorProbes.length);
 const arithmetic=arithmeticReferenceMatrix();
 const arithmeticFixtures=join(root,'arithmetic-fixtures.json');
 await writeFile(arithmeticFixtures,JSON.stringify(arithmetic.fixtures));
 const numeric=await verifyRevision(arithmetic.workflow,arithmeticFixtures,join(root,'arithmetic'));
 assert.equal(numeric.passed,true);assert.equal(numeric.results.length,4);
 console.log(JSON.stringify({...report,composite:second,comparisons,arithmetic:numeric,referenceProvenance:localCli?{version:'1.119.2'}:{image}},null,2));
}finally{await rm(root,{recursive:true,force:true});}
