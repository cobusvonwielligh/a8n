import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {compile,verifyFile,capabilities} from '../src/index.mjs';
const file=new URL('../examples/control-flow/workflow.json',import.meta.url);
const fixtures=new URL('../examples/control-flow/fixtures.json',import.meta.url);
const draft=JSON.parse(await readFile(file,'utf8'));
const clone=()=>structuredClone(draft);
const run=async w=>(await import('data:text/javascript;base64,'+Buffer.from(compile(w).js).toString('base64'))).runWorkflow;
test('identity nodes and strict boolean equality preserve valid request and response data',async()=>{
 const result=await verifyFile(file,fixtures);assert.equal(result.passed,true);assert.equal(result.results.length,4);
 assert.deepEqual(capabilities.noOp,[1]);
 const compiled=compile(draft);assert.equal(compiled.manifest.sourceMap.filter(m=>m.nodeName.startsWith('Preserve')).length,3);
 assert.equal((compiled.js.match(/No Operation: preserve/g)??[]).length,3);
 assert.deepEqual(compiled,compile(clone()));
});
test('boolean notEquals inverts the branch without coercing strings or numbers',async()=>{
 const w=clone(),condition=w.nodes[1].parameters.conditions.conditions[0];condition.operator.operation='notEquals';
 const execute=await run(w);
 assert.equal(execute({body:{amount:100,eligible:false}}).body.discount,10);
 assert.equal(execute({body:{amount:100,eligible:true}}).body.discount,0);
 for(const eligible of ['true',1,null])assert.throws(()=>execute({body:{amount:100,eligible}}),/Expected boolean/);
 assert.throws(()=>execute({body:{amount:100}}),/Missing property/);
});
test('unsupported identity parameters, versions, settings and fan-out fail closed',()=>{
 for(const [mutate,code] of [
  [n=>{n.parameters.extra=true;},'E1101'],
  [n=>{n.typeVersion=2;},'E1100'],
  [n=>{n.disabled=true;},'E1101']
 ]){const w=clone();mutate(w.nodes.find(n=>n.type.endsWith('.noOp')));assert.throws(()=>compile(w),{code});}
 const w=clone();w.connections['Preserve input'].main[0].push({node:'Apply discount',type:'main',index:0});assert.throws(()=>compile(w),{code:'E1400'});
});
test('boolean branch rejects invalid literal types and unsupported operators',()=>{
 const w=clone(),c=w.nodes[1].parameters.conditions.conditions[0];c.rightValue='true';assert.throws(()=>compile(w),{code:'E1301'});
 c.rightValue=true;c.operator.operation='gt';assert.throws(()=>compile(w),{code:'E1101'});
});

test('AND and OR combine typed conditions with independent branch expectations',async()=>{const w=clone(),c=w.nodes[1].parameters.conditions;c.conditions.push({id:'amount',leftValue:'={{ $json.body.amount }}',rightValue:1000,operator:{type:'number',operation:'gte'}});for(const [mode,expected] of [['and',[0,0,150,0]],['or',[10,150,150,0]]]){c.combinator=mode;const execute=await run(w);const inputs=[{amount:100,eligible:true},{amount:1500,eligible:false},{amount:1500,eligible:true},{amount:0,eligible:false}];assert.deepEqual(inputs.map(body=>execute({body}).body.discount),expected);}c.conditions[1].rightValue='bad';assert.throws(()=>compile(w),{code:'E1301'});});
