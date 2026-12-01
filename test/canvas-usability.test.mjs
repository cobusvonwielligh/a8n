import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import canvas from '../extensions/vscode/canvas.cjs';
import nativeCanvas from '../extensions/vscode/native-canvas.cjs';
import {conditionCatalog} from '../src/node-capabilities.mjs';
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

test('node data inspector labels sample, remote output and stale or unavailable trace truthfully',()=>{
 const start={name:'Webhook',type:'n8n-nodes-base.webhook'},end={name:'Return',type:'n8n-nodes-base.respondToWebhook'};
 const graph={revision:'a',edges:[{source:'Webhook',target:'Return',type:'main',output:0,input:0}]};
 assert.deepEqual(canvas.nodeDataView(graph,start,null,{amount:10}).input,{label:'Sample webhook body · not executed input',value:{amount:10}});
 assert.match(canvas.nodeDataView(graph,end,{mode:'local',revision:'a'},{}).output.label,/trace not captured/);
 const execution={mode:'remote',viewRevision:'a',nodes:[{name:'Return',status:'success',output:{kind:'recorded',value:[[{json:{ok:true}}]]}}]};
 assert.deepEqual(canvas.nodeDataView(graph,end,execution,{}).output.value,[[{json:{ok:true}}]]);
 assert.match(canvas.nodeDataView(graph,end,execution,{}).output.label,/Historical remote output.*revision unverified/);
 assert.equal(canvas.nodeDataView(graph,start,execution,{}).output.value,null);
 assert.match(canvas.nodeDataView({...graph,revision:'b'},end,execution,{}).output.label,/Workflow changed/);
 assert.equal(canvas.nodeDataView(graph,end,execution,{}).input.value[0].node,'Webhook');
 assert.match(canvas.renderCanvas(),/id="node-data"/);
});

test('remote inspection responses require the original selection and unchanged local view revision',()=>{
 assert.equal(canvas.acceptsInspection('remote','7','7','a','a','7'),true);
 for(const args of [
  ['local','7','7','a','a','7'],['remote','8','7','a','a','7'],
  ['remote','7','7','a','b','7'],['remote','7',null,null,'a','7'],
  ['remote','7','7','a','a','8'],['remote','7','7',undefined,undefined,'7']
 ])assert.equal(canvas.acceptsInspection(...args),false);
});


test('visual comparison choices match compiler-supported operations for every operand type',()=>{
 for(const [type,operations] of Object.entries(conditionCatalog)){
  const parameters={conditions:{combinator:'and',conditions:[{leftValue:'={{ $json.body.value }}',rightValue:type==='number'?3:type==='boolean'?true:'text',operator:{type,operation:'equals'}}]}};
  const comparison=canvas.parameterControls(parameters,'if').find(row=>row.label==='Comparison');
  assert.deepEqual(comparison.choices.map(([value])=>value).sort(),Object.keys(operations).sort());
 }
 const unknown=canvas.parameterControls({conditions:{conditions:[{operator:{type:'unsupported',operation:'custom'}}]}},'if').find(row=>row.label==='Comparison');
 assert.equal(unknown.choices,null);
 assert.equal(unknown.value,'custom');
});

test('canvas confirmation routes only explicit opaque answers, rejects stale closes and supports keyboard cancel',()=>{
 const sent=[],elements=new Map();
 function node(){return Object.assign(new EventTarget(),{hidden:true,disabled:false,textContent:'',children:[],focus(){this.focused=true;},replaceChildren(...children){this.children=children;},querySelectorAll(){return this.children;}});}
 const doc={activeElement:node(),getElementById(id){if(!elements.has(id))elements.set(id,node());return elements.get(id);},createElement:node};
 const receive=canvas.bindCanvasQuestions({postMessage:m=>sent.push(m)},doc),el=id=>doc.getElementById(id);
 assert.equal(receive({type:'graph'}),false);
 receive({type:'inlineQuestion',id:'a',kind:'choice',title:'Confirm',prompt:'Remote stop',choices:[{id:'0',label:'Stop execution'}]});
 assert.equal(el('canvas-question').hidden,false);assert.equal(el('canvas-question-title').focused,true);
 receive({type:'inlineClose',id:'stale'});assert.equal(el('canvas-question').hidden,false);
 el('canvas-question').dispatchEvent(Object.assign(new Event('keydown',{cancelable:true}),{key:'Escape'}));
 assert.deepEqual(sent,[{action:'inlineCancel',id:'a'}]);el('canvas-question-choices').children[0].dispatchEvent(new Event('click'));assert.equal(sent.length,1);
 receive({type:'inlineClose',id:'a'});assert.equal(el('canvas-question').hidden,true);assert.equal(doc.activeElement.focused,true);
 receive({type:'inlineQuestion',id:'b',kind:'choice',title:'Confirm',prompt:'New folder',choices:[{id:'7',label:'Generate in new folder'}]});
 el('canvas-question-choices').children[0].dispatchEvent(new Event('click'));assert.deepEqual(sent.at(-1),{action:'inlineAnswer',id:'b',value:'7'});
 receive({type:'inlineError',id:'b',message:'Try again'});assert.equal(el('canvas-question-cancel').disabled,false);assert.equal(el('canvas-question-error').textContent,'Try again');
 receive({type:'inlineClose',id:'b'});assert.equal(el('canvas-question-choices').children.length,0);
});

test('canvas confirmation never reuses an old choice and restores focus after a busy action finishes',()=>{
 const sent=[],elements=new Map();
 function node(){return Object.assign(new EventTarget(),{hidden:true,disabled:false,children:[],focus(){this.focused=true;},replaceChildren(...children){this.children=children;},querySelectorAll(){return this.children;}});}
 const trigger=node();trigger.disabled=true;
 const doc={activeElement:trigger,getElementById(id){if(!elements.has(id))elements.set(id,node());return elements.get(id);},createElement:node};
 const receive=canvas.bindCanvasQuestions({postMessage:m=>sent.push(m)},doc);
 const ask=id=>receive({type:'inlineQuestion',id,kind:'choice',title:'Confirm',choices:[{id:'0',label:'Approve'}]});
 ask('old');const stale=doc.getElementById('canvas-question-choices').children[0];ask('new');stale.dispatchEvent(new Event('click'));assert.equal(sent.length,0);
 receive({type:'inlineClose',id:'new'});assert.equal(trigger.focused,undefined);trigger.disabled=false;receive.restoreFocus();assert.equal(trigger.focused,true);
});

test('canvas remembers the initiating control before a browser can blur its disabled button',()=>{
 const sent=[],elements=new Map();
 function node(){return Object.assign(new EventTarget(),{hidden:true,disabled:false,children:[],focus(){this.focused=true;},replaceChildren(...children){this.children=children;},querySelectorAll(){return this.children;}});}
 const trigger=node(),body=node(),doc={activeElement:trigger,getElementById(id){if(!elements.has(id))elements.set(id,node());return elements.get(id);},createElement:node};
 const receive=canvas.bindCanvasQuestions({postMessage:m=>sent.push(m)},doc);
 receive.rememberFocus(trigger);trigger.disabled=true;doc.activeElement=body;
 receive({type:'inlineQuestion',id:'build',kind:'choice',title:'Confirm',choices:[{id:'0',label:'Generate in new folder'}]});
 doc.getElementById('canvas-question-cancel').dispatchEvent(new Event('click'));
 assert.deepEqual(sent,[{action:'inlineCancel',id:'build'}]);receive({type:'inlineClose',id:'build'});
 assert.equal(body.focused,undefined);assert.equal(trigger.focused,undefined);
 trigger.disabled=false;receive.restoreFocus();assert.equal(trigger.focused,true);
});

test('native graph shares the accessible split implementation without changing graph editing',()=>{
 const html=nativeCanvas.renderNativeCanvas();
 assert.match(html,/id="inspector-divider" role="separator" tabindex="0"/);
 assert.match(html,/aria-orientation="vertical" aria-controls="inspector"/);
 assert.match(html,/grid-template-columns:minmax\(0,1fr\) 12px minmax\(0,var\(--inspector-width,320px\)\)/);
 const script=html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1];
 assert.ok(script.includes(canvas.bindInspectorResize.toString()));
 assert.doesNotThrow(()=>new vm.Script(script));
});
