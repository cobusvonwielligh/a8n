import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import canvas from '../extensions/vscode/canvas.cjs';
test('simple execution fields reflect actual sample keys and scalar types only',()=>{
 assert.deepEqual(canvas.scalarEntries({amount:1500,enabled:false,name:'order'}),[['amount',1500],['enabled',false],['name','order']]);
 for(const body of [{},null,[],{a:null},{a:[]},{a:{}},{a:Infinity},Object.fromEntries(Array.from({length:33},(_,i)=>['k'+i,i]))])assert.equal(canvas.scalarEntries(body),null);
 assert.deepEqual(canvas.scalarEntries(JSON.parse('{"__proto__":"data"}')),[['__proto__','data']]);
});
test('scalar edits preserve string, boolean and numeric types without silent coercion',()=>{
 assert.equal(canvas.scalarValue('number','0'),0);
 assert.equal(canvas.scalarValue('number','-2.5'),-2.5);
 assert.equal(canvas.scalarValue('string','001'),'001');
 assert.equal(canvas.scalarValue('boolean',false),false);
 for(const input of ['', ' ', 'abc','Infinity','1e999'])assert.throws(()=>canvas.scalarValue('number',input));
});
test('canvas generation is always visible and exact coordinates remain optional; scripts parse',()=>{
 const html=canvas.renderCanvas();
 assert.match(html,/<div id="canvas-more" class="canvas-more-actions" role="group" aria-label="More actions">/);
 assert.doesNotMatch(html,/<details id="canvas-more"/);
 assert.match(html,/<details id="position-details"><summary>Exact position<\/summary>/);
 assert.match(html,/id="sample-fields"/);assert.match(html,/id="raw-input"/);assert.match(html,/id="result-fields"/);
 const script=html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1];
 assert.doesNotThrow(()=>new vm.Script(script));
});

test('raw execution input accepts objects, rejects malformed and non-object payloads',()=>{for(const value of ['{','null','[]','42','"x"'])assert.throws(()=>canvas.executionInput(value));assert.deepEqual(canvas.executionInput('{"amount":1500,"metadata":{"example":true}}'),{amount:1500,metadata:{example:true}});assert.deepEqual(canvas.executionInput('{}'),{});});

test('visual parameter controls expose readable comparators, input references and response body',()=>{
 assert.equal(canvas.expressionSummary('={{ $json }}'),'All incoming data');
 assert.equal(canvas.expressionSummary('={{ $json.body.amount * 0.1 }}'),'Input.body.amount × 0.1');
 const conditions=canvas.parameterControls({conditions:{combinator:'and',conditions:[{id:'1',leftValue:'={{ $json.body.amount }}',rightValue:1000,operator:{type:'number',operation:'gte'}}]}},'if');
 assert.equal(conditions.find(r=>r.label==='Left operand').summary,'Input.body.amount');
 assert.equal(conditions.find(r=>r.label==='Right operand').value,1000);
 assert.deepEqual(conditions.find(r=>r.label==='Comparison').choices.find(x=>x[0]==='gte'),['gte','Greater than or equal (≥)']);
 assert.equal(canvas.parameterControls({respondWith:'json',responseBody:'={{ $json }}',options:{responseCode:200}},'respondToWebhook').find(r=>r.label==='Response body').choices[0][1],'All incoming data');
 assert.match(canvas.renderCanvas(),/<details id="advanced-parameters">/);
});

test('inspector width remains bounded and avoids starving the graph',()=>{
 assert.deepEqual(canvas.inspectorBounds(1000),{min:232,max:700});
 assert.equal(canvas.inspectorWidth(1000,500),500);
 assert.equal(canvas.inspectorWidth(1000,9999),700);
 assert.equal(canvas.inspectorWidth(700,-1),232);
 assert.equal(canvas.inspectorWidth(1000,NaN),320);
 assert.equal(canvas.inspectorWidth(400,500),232);
 const html=canvas.renderCanvas();
 assert.match(html,/id="inspector-divider" role="separator" tabindex="0"/);
 assert.match(html,/aria-orientation="vertical" aria-controls="inspector"/);
 assert.match(html,/new ResizeObserver\(layout\)/);
 assert.match(html,/api\.setState\(\{\.\.\.api\.getState\(\),inspectorWidth:preferred\}\)/);
});
