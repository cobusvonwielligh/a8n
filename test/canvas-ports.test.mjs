import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import canvas from '../extensions/vscode/canvas.cjs';
const trigger={id:'a',name:'Start',type:'n8n-nodes-base.webhook'};
const branch={id:'b',name:'Condition',type:'n8n-nodes-base.if'};
const merge={id:'c',name:'Merge',type:'n8n-nodes-base.merge'};
const end={id:'d',name:'Return',type:'n8n-nodes-base.respondToWebhook'};
const graph={nodes:[trigger,branch,merge,end],edges:[]};
const port=(id,direction,index=0)=>({id,direction,index});
test('ports match trigger, branch, merge and terminal node shapes',()=>{
 assert.deepEqual(canvas.nodePorts(trigger,[]),{input:[],output:[0]});
 assert.deepEqual(canvas.nodePorts(branch,[]),{input:[0],output:[0,1]});
 assert.deepEqual(canvas.nodePorts(merge,[]),{input:[0,1],output:[0]});
 assert.deepEqual(canvas.nodePorts(end,[]),{input:[0],output:[]});
});
test('clicking either endpoint first produces the exact connection operation',()=>{
 const out=port('b','output',1),input=port('c','input',1);
 const expected={kind:'connect',source:'b',target:'c',output:1,input:1};
 assert.deepEqual(canvas.portOperation(out,input,graph),expected);
 assert.deepEqual(canvas.portOperation(input,out,graph),expected);
 for(const pair of [[out,port('b','input')],[out,port('a','input')],[out,port('c','output')],[port('b','output',9),input]])assert.equal(canvas.portOperation(...pair,graph),null);
 const existing={...graph,edges:[{type:'main',source:'Condition',target:'Merge',output:1,input:1}]};
 assert.equal(canvas.portOperation(out,input,existing),null);
});
test('existing higher ports remain visible and generated script parses without numeric connection fields',()=>{
 assert.deepEqual(canvas.nodePorts(merge,[{type:'main',source:'Condition',target:'Merge',output:0,input:3}]).input,[0,1,2,3]);
 const html=canvas.renderCanvas();
 assert.doesNotMatch(html,/id="(target|output|input|connect|disconnect)"/);
 assert.match(html,/wire-remove/);
 assert.match(html,/wire-preview/);
 const script=html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1];
 assert.doesNotThrow(()=>new vm.Script(script));
});
