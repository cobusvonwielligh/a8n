import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { readJson, hash } from '../src/util.mjs';
import canvas from '../extensions/vscode/canvas.cjs';
import {editorSnapshot} from '../src/editor.mjs';
import { N8nBridge } from '../src/bridge.mjs';
import { WorkflowSync } from '../src/sync.mjs';
import { executeLocal,executionList,executionDetails,stopExecution,triggerLinked } from '../src/execution.mjs';
const fixture=await readJson(new URL('../examples/discount/workflow.json',import.meta.url));
async function setup(t){
 const dir=await mkdtemp(join(tmpdir(),'a8n-exec-'));t.after(()=>rm(dir,{recursive:true,force:true}));const file=join(dir,'workflow.json'),remote={...fixture,id:'wf',active:true};
 const calls=[];let status='running',owner='wf',active=true;
 const bridge=new N8nBridge({url:'http://127.0.0.1:5678',apiKey:'fixture',fetcher:async(url,opts)=>{
  const path=new URL(url).pathname;calls.push({path,method:opts.method});
  if(path.endsWith('/workflows/wf'))return Response.json({...remote,active});
  if(path.endsWith('/executions'))return Response.json({data:[{id:'1',workflowId:'wf',status},{id:'2',workflowId:'other',status}]});
  if(path.endsWith('/stop')){status='canceled';return Response.json({id:'1',status});}
  if(path.endsWith('/executions/1'))return Response.json({id:'1',workflowId:owner,status,data:{resultData:{lastNodeExecuted:'Return',runData:{Return:[{executionTime:3,executionStatus:'success',data:{main:[[{json:{ok:true}}]]}}]}}}});
  throw Error(path);
 }});
 await new WorkflowSync(bridge,file).adopt('wf');
 return {bridge,file,calls,setOwner:v=>owner=v,setActive:v=>active=v,setStatus:v=>status=v};
}
test('local execution compiles and runs actual input without an API',async t=>{const x=await setup(t);const result=await executeLocal(x.file,{amount:1500});assert.deepEqual(result.response,{status:200,body:{amount:1500,discount:150,total:1350}});await assert.rejects(executeLocal(x.file,[]),{code:'E2920'});});
test('execution monitoring scopes IDs, returns node data and confirms stop by refreshed status',async t=>{const x=await setup(t);assert.equal((await executionList(x.bridge,x.file)).data.length,1);assert.equal((await executionDetails(x.bridge,x.file,'1')).nodes[0].durationMs,3);assert.equal((await stopExecution(x.bridge,x.file,'1')).stopRequested,true);assert.equal((await executionDetails(x.bridge,x.file,'1')).status,'canceled');await assert.rejects(stopExecution(x.bridge,x.file,'1'),{code:'E2922'});x.setOwner('other');await assert.rejects(executionDetails(x.bridge,x.file,'1'),{code:'E2922'});assert.equal(x.calls.filter(c=>c.path.endsWith('/stop')).length,1);});
test('remote trigger posts once with no control plane key, refuses inactive workflow and reports uncertain timeout',async t=>{const x=await setup(t);let count=0;const fetcher=async(url,opts)=>{count++;assert.equal(url,'http://127.0.0.1:5678/webhook/'+fixture.nodes[0].parameters.path);assert.equal(opts.headers['X-N8N-API-KEY'],undefined);assert.equal(opts.redirect,'error');assert.deepEqual(JSON.parse(opts.body),{amount:100});return Response.json({ok:true});};const result=await triggerLinked(x.bridge,x.file,{amount:100},{fetcher});assert.equal(result.status,200);assert.equal(count,1);x.setActive(false);await assert.rejects(triggerLinked(x.bridge,x.file,{amount:100},{fetcher}),{code:'E2923'});assert.equal(count,1);x.setActive(true);await assert.rejects(triggerLinked(x.bridge,x.file,{}, {fetcher:async()=>{throw Error('offline');}}),{code:'E2924'});});

test('remote node output preview contains genuine last-attempt data',async t=>{
 const x=await setup(t);
 const run=await executionDetails(x.bridge,x.file,'1');
 assert.deepEqual(run.nodes[0].output,{kind:'recorded',value:[[{json:{ok:true}}]]});
});

test('recorded local execution path follows the actual branch and preserves default response',async t=>{
 const x=await setup(t),workflow=await readJson(x.file),graph=editorSnapshot(workflow);
 for(const amount of [500,1500]){
  const run=await executeLocal(x.file,{amount},{trace:true});
  assert.deepEqual(run.response,(await executeLocal(x.file,{amount})).response);
  assert.equal(run.trace.revision,hash(workflow));
  const path=canvas.recordedPath(graph,run.trace);
  assert.equal(path.length,4);
  assert.ok(path.every(n=>n.status==='success'));
  assert.match(path.at(-1).name,amount===1500?/discount/i:/no discount/i);
  assert.equal(path[1].edge.output,0);
  assert.equal(path[2].edge.output,amount===1500?0:1);
  assert.deepEqual(canvas.recordedPath({...graph,revision:'stale'},run.trace),[]);
 }
 const bad=await executeLocal(x.file,{amount:'invalid'},{trace:true});
 assert.equal(bad.state,'failed');assert.equal(bad.error.code,'E2921');
 const path=canvas.recordedPath(graph,bad.trace);
 assert.equal(path.length,2);assert.equal(path.at(-1).status,'error');
 assert.equal(path[0].status,'success');
 await assert.rejects(executeLocal(x.file,{amount:'invalid'}),{code:'E2921'});
});
