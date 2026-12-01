import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {previewExpression} from '../src/expression-preview.mjs';
import canvas from '../extensions/vscode/canvas.cjs';
test('preview uses compiler grammar, strict arithmetic and real supplied data',()=>{
 const sample={body:{amount:1500,name:'order',enabled:false}};
 for(const [expression,expected,value] of [
  ['={{ $json.body.amount * 0.1 }}','number',150],
  ['={{ Math.floor($json.body.amount / 7) }}','number',214],
  ['={{ $json.body.enabled }}','boolean',false],
  ['={{ $json.body.name }}','string','order'],
  ['={{ -(2 + 3) % 4 }}','number',-1]
 ])assert.equal(previewExpression({value:expression,sample,expected}).value,value);
 for(const value of ['={{ $json.body.missing }}','={{ $json.body.name + 1 }}','={{ 1 / 0 }}','={{ globalThis }}','={{ Math.random() }}','={{ $json.constructor }}','={{ $json.body["amount"] }}'])assert.throws(()=>previewExpression({value,sample,expected:'number'}));
 assert.throws(()=>previewExpression({value:'={{ $json.body.name }}',sample,expected:'number'}));
 assert.deepEqual(previewExpression({value:'={{ $json }}',sample}).value,sample);
});
test('sample field picker is bounded and excludes unsafe or unsupported keys',()=>{
 const sample=JSON.parse('{"body":{"amount":0,"enabled":false,"name":"x","nested":{"value":3},"bad-key":4,"constructor":5,"arr":[1],"__proto__":{"x":1}}}');
 assert.deepEqual(canvas.expressionFields(sample).map(x=>x.path),['$json.body.amount','$json.body.enabled','$json.body.name','$json.body.nested.value']);
 assert.deepEqual(canvas.expressionFields(null),[]);
});
test('fixed and expression conversions preserve scalar literals and never evaluate unsupported source',()=>{
 for(const [value,type] of [[0,'number'],[false,'boolean'],['001','string']]){
  const expression=canvas.expressionModeValue(value,'expression',type);
  assert.equal(canvas.expressionModeValue(expression,'fixed',type),value);
 }
 assert.equal(canvas.expressionModeValue('={{ $json.body.amount }}','fixed','number'),0);
 const rows=canvas.parameterControls({conditions:{conditions:[{leftValue:'={{ $json.body.amount }}',rightValue:10,operator:{type:'number',operation:'gt'}}]}},'if');
 assert.equal(rows.find(x=>x.label==='Left operand').expected,'number');
 assert.equal(rows.find(x=>x.label==='Right operand').expected,'number');
 const html=canvas.renderCanvas();const script=html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1];
 assert.doesNotThrow(()=>new vm.Script(script));
 assert.match(html,/Expression previews use hypothetical input/);
});
