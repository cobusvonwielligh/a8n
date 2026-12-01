// Read-only incomplete integration drafts. Never pass these to an emitter or apply.
import { normalizePlan, ident } from './native-plan.mjs';
import { planGraph } from './native-graph.mjs';

const clean=(v,max)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max):'';
const instruction={
 persistence:'Expose a typed repository or client-safe API method for persistence. Configure its implementation separately.',
 state:'Expose a typed store action and state contract.',
 message:'Expose a typed delivery service or client-safe API and configure its credentials outside the workflow.',
 payment:'Expose an authorized payment service with typed input and result contracts.',
 queue:'Expose a typed queue or scheduler service and configure its worker.',
 network:'Expose a typed client method and response contract.',
 'browser-monitor':'Expose the application lifecycle and alert state contracts, or use a supported reviewed browser integration.'
};
const fix=(d,node)=> {
 const method=node.kind==='call'?node.service+'.'+node.method:'';
 if(['UNKNOWN_METHOD','PRIVATE_METHOD','NOT_A_METHOD','UNRESOLVED_SERVICE','UNKNOWN_SERVICE','NOT_EXPORTED','UNRESOLVED_FILE','NOT_A_CLASS','NOT_A_PORT'].includes(d.code))
  return 'Connect an exported, public, typed '+(method||'application')+' contract and rerun.';
 if(d.code==='NOT_RETRIEVED')return 'Select the relevant exported declaration in Project context and rerun.';
 if(d.code==='TYPE_MISMATCH'||d.code==='OPTIONAL_MISMATCH'||d.code==='UNKNOWN_FIELD'||d.code==='OPTIONAL_PATH')return 'Correct the input mapping or expose a compatible typed field for '+(method||'this step')+'.';
 return 'Review '+(method||node.label||'this step')+' and resolve '+clean(d.code,64)+', then regenerate.';
};
function result(name,nodes,edges,files=[]){
 const warnings=nodes.filter(n=>n.state==='missing'||n.state==='blocked'||n.state==='unverified');
 return {kind:'partial-native',plan:{version:0},files,graph:{version:1,partial:true,meta:{name:clean(name,100)||'Incomplete integration',services:[]},nodes,edges},review:warnings.map(n=>n.label+' — '+n.remediation),verification:{passed:false,total:warnings.length,errors:[],binding:[]},partial:{checked:nodes.filter(n=>n.state==='checked').length,missing:nodes.filter(n=>n.state==='missing').length,blocked:nodes.filter(n=>n.state==='blocked').length}};
}
export function unresolvedDraft(effect){
 const label=effect==='persistence'?'Persistence':effect==='state'?'Application store':effect==='message'?'Message delivery':effect==='queue'?'Scheduled action':effect==='network'?'API connection':effect==='payment'?'Payment service':effect==='browser-monitor'?'Browser monitoring':'Application integration';
 return result('Incomplete integration',[{id:'required',kind:'requirement',label,state:'missing',remediation:instruction[effect]??'Expose the required application input types and public service methods, select them in Project context, and regenerate.'}],[]);
}
// An explicit draft contains proposed operations, not claims of verification.
// Strict sequential references keep arbitrary model-supplied graph data inert.
export function proposedDraft(raw){
 if(!raw||raw.version!==1||!Array.isArray(raw.steps)||!raw.steps.length||raw.steps.length>40)return null;
 const nodes=[],edges=[],seen=new Set(),states=new Map();
 for(const step of raw.steps){
  if(!step||!ident(step.id)||seen.has(step.id)||!Array.isArray(step.dependsOn)||step.dependsOn.length>12||new Set(step.dependsOn).size!==step.dependsOn.length||!step.dependsOn.every(id=>seen.has(id)))return null;
  const label=clean(step.label,100),requirement=clean(step.requirement,300);
  if(!label||!requirement||typeof step.missing!=='boolean')return null;
  const state=step.missing?'missing':step.dependsOn.some(id=>states.get(id)!=='checked')?'blocked':'unverified';
  const remediation=state==='missing'?requirement:state==='blocked'?'Resolve the preceding dependency, then verify this proposed step. '+requirement:'Proposed operation, not typechecked. '+requirement;
  nodes.push({id:step.id,kind:'requirement',label,state,remediation});
  for(const from of step.dependsOn)edges.push({from,to:step.id,port:'next'});
  seen.add(step.id);states.set(step.id,state);
 }
 if(!nodes.some(n=>n.state==='missing'))return null;
 return result(raw.name,nodes,edges);
}
// Preserve structurally valid native plans rejected by retrieval or checker.
// A checked prefix is a separate read-only code preview, never an applied plan.
export async function candidateDraft(raw,diagnostics,allowed,preview){
 let plan,graph;
 try{plan=normalizePlan(raw);graph=planGraph(plan);}catch{return null;}
 const nodes=graph.nodes,byId=new Map(nodes.map(n=>[n.id,n]));
 const services=new Map(plan.services.map(s=>[s.name,s]));
 const missing=new Map();
 const add=(id,d)=>{if(byId.has(id)&&!missing.has(id))missing.set(id,d);};
 for(const d of diagnostics??[]){
  if(d.step)add(d.step==='returns'?'return':d.step,d);
  else if(d.service)for(const n of nodes.filter(n=>n.service===d.service))add(n.id,d);
  else if(d.role==='input')add('input',d);
  else if(d.role==='output')add('return',d);
  else add('return',d);
 }
 if(!allowed.has(plan.input.file))add('input',{code:'NOT_RETRIEVED'});
 if(plan.output&&!allowed.has(plan.output.file))add('return',{code:'NOT_RETRIEVED'});
 if(plan.module&&!allowed.has(plan.module.file))add('return',{code:'NOT_RETRIEVED'});
 for(const node of nodes.filter(n=>n.kind==='call')){
  const svc=services.get(node.service);
  if(!svc||!allowed.has(svc.file)||(svc.token&&!allowed.has(svc.token.file)))add(node.id,{code:'NOT_RETRIEVED'});
 }
 if(!missing.size)add('return',{code:'UNVERIFIED_PLAN'});
 // Graph edges include both control and data dependencies. Branch calls have
 // explicit membership; a blocked arm conservatively blocks later top-level work.
 const blocked=new Set(missing.keys());
 for(const e of graph.edges.filter(e=>['then','else'].includes(e.port)&&missing.has(e.to)))blocked.add(e.from);
 let changed=true;
 while(changed){changed=false;for(const e of graph.edges){if(blocked.has(e.from)&&!blocked.has(e.to)){blocked.add(e.to);changed=true;}}}
 for(const node of nodes){
  const d=missing.get(node.id);
  node.state=d?'missing':blocked.has(node.id)?'blocked':'unverified';
  node.remediation=d?fix(d,node):blocked.has(node.id)?'Resolve the upstream contract before this step can be verified.':'Retained candidate; not yet independently typechecked.';
 }
 let files=[];
 // Only a straight-line contiguous prefix before the first unresolved step
 // is eligible for a separate checker pass. No guard arms or side effects run.
 const prefix=[];
 if(!blocked.has('input'))for(const step of plan.steps){
  if(step.when||blocked.has(step.id))break;
  prefix.push(step);
 }
 if(prefix.length&&typeof preview==='function'){
  const used=new Set(prefix.map(s=>s.service));
  const subset={...plan,steps:prefix,services:plan.services.filter(s=>used.has(s.name)),returns:{ref:prefix.at(-1).id,path:[]},spec:false};
  delete subset.output;delete subset.module;
  try{
   const checked=await preview(subset);
   if(checked?.verification?.passed&&Array.isArray(checked.files)&&checked.files.length){
    files=checked.files;
    for(const id of ['input',...prefix.map(s=>s.id)]){const node=byId.get(id);node.state='checked';node.remediation='Typechecked in an isolated prefix preview. Not applied or executed.';}
   }
  }catch{/* A failed prefix is never called verified. */}
 }
 return result(plan.name,nodes,graph.edges,files);
}
