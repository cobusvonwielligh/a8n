import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import canvas from '../extensions/vscode/native-canvas.cjs';
import { planGraph,graphToPlan } from '../src/native-graph.mjs';
const plan={version:2,target:'function',name:'Flow',file:'src/flow.ts',input:{file:'src/input.ts',symbol:'Input'},services:[{name:'svc',file:'src/svc.ts',symbol:'Service'}],steps:[{id:'first',service:'svc',method:'run',args:[{ref:'input',path:[]}]},{id:'second',service:'svc',method:'run',args:[{literal:1}]}],returns:{ref:'first',path:[]}};
test('native graph canvas has CSP, editable inspector and parseable script',()=>{
 const html=canvas.renderNativeCanvas();assert.match(html,/Content-Security-Policy/);assert.match(html,/Validate edited graph/);assert.match(html,/Node inspector/);
 const script=html.match(/<script nonce="([^"]+)">([\s\S]+)<\/script>/);assert.ok(script);assert.ok(html.includes("nonce-"+script[1]));assert.doesNotThrow(()=>new vm.Script(script[2]));
});
test('graph transport retains host metadata and rejects oversized payloads',()=>{
 const g=planGraph(plan),draft=structuredClone(g);draft.meta.file='../escape.ts';assert.deepEqual(canvas.editedGraph(g,draft).meta,g.meta);
 assert.throws(()=>canvas.editedGraph(g,{...draft,nodes:Array(201).fill({})}));
});
test('data port changes round-trip and do not duplicate edge and literal',async()=>{
 const g=planGraph(plan);canvas.setPort(g,'first','arg:0',{literal:5});assert.equal(g.edges.some(e=>e.to==='first'&&e.port==='arg:0'),false);
 assert.deepEqual((await graphToPlan(g)).plan.steps[0].args,[{literal:5}]);
 canvas.setPort(g,'first','arg:0',{ref:'input',path:['id']});assert.deepEqual((await graphToPlan(g)).plan.steps[0].args,[{ref:'input',path:['id']}]);
 const before=structuredClone(g);assert.throws(()=>canvas.setPort(g,'first','arg:0',{ref:'ghost',path:[]}));assert.deepEqual(g,before);
});
test('top-level move keeps data edges and rejects dependency cycles on validation',async()=>{
 const g=planGraph(plan);assert.equal(canvas.moveStep(g,'second',-1),true);assert.deepEqual((await graphToPlan(g)).plan.steps.map(s=>s.id),['second','first']);
 canvas.setPort(g,'second','arg:0',{ref:'first',path:[]});assert.equal((await graphToPlan(g)).diagnostics[0].code,'CYCLE');
});
test('graph rejects disconnected return, extra control edges and malformed literal collections',async()=>{
 for(const mutate of [
  g=>{g.edges=g.edges.filter(e=>!(e.port==='next'&&e.to==='return'));},
  g=>{g.edges.push({from:'return',to:'first',port:'next'});},
  g=>{g.nodes.find(n=>n.id==='first').literals={};},
  g=>{g.edges.push({from:'input',to:'first',port:'unknown',path:[]});},
  g=>{g.edges.push({from:'input',to:'second',port:'then'});}
 ]){const g=planGraph(plan);mutate(g);const result=await graphToPlan(g);assert.equal(result.plan,null);assert.ok(result.diagnostics.length);}
});
