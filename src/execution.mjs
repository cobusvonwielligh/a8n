import { compile } from './compiler.mjs';
import { revision } from './bridge.mjs';
import { getSyncState } from './sync.mjs';
import { invariant, isObject, readJson, NexusError, hash } from './util.mjs';
const stoppable=new Set(['running','waiting']);
const safeId=id=>typeof id==='string'&&id.length>0&&id.length<=200;
function payload(body){invariant(isObject(body)&&JSON.stringify(body).length<=256*1024,'E2920','Provide a JSON object up to 256 KiB');return body;}
export async function executeLocal(file,body,{trace=false}={}){
 const workflow=await readJson(file),start=performance.now();
 const {js}=compile(workflow,{trace});
 const {runWorkflow}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
 const nodes=[];let active;
 const observe=(id,state)=>{
  if(state==='start'){active={id,status:'running'};nodes.push(active);}
  else if(active?.id===id){active.status='success';active=null;}
 };
 const metadata=()=>trace?{trace:{revision:hash(workflow),nodes}}:{};
 try{
  const response=runWorkflow({body:payload(body)},observe);
  return {mode:'local',state:'completed',durationMs:Math.round(performance.now()-start),response,...metadata()};
 }catch(e){
  if(e instanceof NexusError)throw e;
  const error=new NexusError('E2921','Local input did not match the compiled workflow contract');
  if(!trace)throw error;
  if(active)active.status='error';
  return {mode:'local',state:'failed',durationMs:Math.round(performance.now()-start),error:{code:error.code,message:error.message},...metadata()};
 }
}
async function link(bridge,file){const state=await getSyncState(file);invariant(state&&state.instance===bridge.url,'E2402','Push or adopt workflow before remote execution');return state;}
export async function executionList(bridge,file,cursor){
 const state=await link(bridge,file),page=await bridge.executions(state.id,cursor);
 return {data:page.data.filter(e=>String(e.workflowId)===state.id&&safeId(String(e.id))).map(e=>({...e,id:String(e.id),canStop:stoppable.has(e.status)})),nextCursor:page.nextCursor};
}
async function owned(bridge,file,id,includeData=false){
 invariant(safeId(id),'E2922','Select a valid execution ID');
 const state=await link(bridge,file),run=await bridge.execution(id,includeData);
 invariant(String(run.id)===id&&String(run.workflowId)===state.id,'E2922','Execution does not belong to the linked workflow');return run;
}
function bounded(value){
 if(value===undefined)return null;
 const json=JSON.stringify(value);
 return json.length<=128*1024?value:{truncated:true,preview:json.slice(0,128*1024)};
}
export async function executionDetails(bridge,file,id){
 const run=await owned(bridge,file,id,true),result=run.data?.resultData??{};
 let budget=128*1024;
 const nodes=Object.entries(result.runData??{}).slice(0,1000).map(([name,entries])=>{
  const attempts=Array.isArray(entries)?entries:[],last=attempts.at(-1)??{};
  const value=last.data?.main;let output;
  if(value!==undefined){const json=JSON.stringify(value);const limit=Math.min(16384,budget);if(json.length<=limit){output={kind:'recorded',value};budget-=json.length;}else if(limit>0){output={kind:'excerpt',text:json.slice(0,limit)};budget-=limit;}else output={kind:'unavailable',reason:'Preview budget exhausted'};}
  return {name,attempts:attempts.length,status:last.error?'error':last.executionStatus??'recorded',durationMs:typeof last.executionTime==='number'?last.executionTime:null,...(output?{output}:{})};
 });
 const lastNode=result.lastNodeExecuted;
 const last=typeof lastNode==='string'?result.runData?.[lastNode]?.at(-1):null;
 return {id:String(run.id),status:run.status,startedAt:run.startedAt,stoppedAt:run.stoppedAt,canStop:stoppable.has(run.status),nodes,lastNode:lastNode??null,output:bounded(last?.data?.main)};
}
export async function stopExecution(bridge,file,id){
 const run=await owned(bridge,file,id);
 invariant(stoppable.has(run.status),'E2922','Execution is no longer running or waiting');
 try{await bridge.stopExecution(id);}catch(error){if(error.details?.status===404||error.details?.status===405)throw new NexusError('E2922','Stop endpoint unavailable or execution already finished. Refresh; use n8n editor if necessary.');throw error;}
 // A stop acknowledgement is not proof that cancellation has completed.
 return {id,stopRequested:true};
}
export async function triggerLinked(bridge,file,body,{fetcher=fetch}={}){
 payload(body);const state=await link(bridge,file),local=await readJson(file),remote=await bridge.get(state.id);
 invariant(remote.active===true,'E2923','Publish the reviewed workflow in the dedicated sandbox before triggering');
 invariant(revision(remote)===revision(local),'E2923','Remote workflow differs from the local draft; reconcile before triggering');
 invariant(!remote.versionId||!remote.activeVersionId||remote.versionId===remote.activeVersionId,'E2923','Saved and published versions differ');
 const nodes=remote.nodes.filter(n=>n.type==='n8n-nodes-base.webhook'&&!n.disabled);
 invariant(nodes.length===1,'E2923','Triggering requires exactly one enabled static POST webhook');
 const p=nodes[0].parameters??{};
 invariant(p.httpMethod==='POST'&&(!p.authentication||p.authentication==='none')&&typeof p.path==='string'&&/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(p.path),'E2923','Only a static unauthenticated POST webhook is supported for direct triggering');
 const start=performance.now(),signal=AbortSignal.timeout(60000);
 let response;
 try{response=await fetcher(bridge.url+'/webhook/'+p.path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal});}
 catch{throw new NexusError('E2924','Webhook request interrupted; remote run may still exist. Check executions before retrying.');}
 let bytes=0,text='',truncated=false;const decoder=new TextDecoder();
 if(response.body){const reader=response.body.getReader();try{for(;;){const {done,value}=await reader.read();if(done)break;const remaining=128*1024-bytes;if(value.length>remaining){text+=decoder.decode(value.subarray(0,remaining),{stream:true});truncated=true;await reader.cancel();break;}bytes+=value.length;text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}catch{throw new NexusError('E2924','Webhook response interrupted; check remote executions before retrying.');}finally{reader.releaseLock();}}
 let output=text;if(!truncated){try{output=JSON.parse(text);}catch{}}
 return {mode:'remote',state:'response-received',durationMs:Math.round(performance.now()-start),status:response.status,truncated,output,notice:'HTTP response is not execution completion. Select the matching run in execution history.'};
}
