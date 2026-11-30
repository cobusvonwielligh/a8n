// Plan <-> editable graph view model for the canvas. Pure and deterministic.
// Graph: {version:1, meta, nodes:[{id,kind,label,...}], edges:[{from,to,port,path?}]}
//  kinds: input | call | guard | return.  ports:
//  'next'           control order of top-level nodes (input -> ... -> return)
//  'then' | 'else'  guard -> call membership, in edge order
//  'arg:<i>'        data into a call argument, with a property path
//  'left' | 'right' data into a guard condition; 'value' data into return
// Literal arguments live on the consuming node as literals:[{port,value}].
import { normalizePlan, javascriptFile } from './native-plan.mjs';
import { indexProject } from './project-index.mjs';
import { condition } from './native-emit-common.mjs';
import { createProject, bindPlan, loadConfig } from './native-check.mjs';
import { isObject } from './util.mjs';

const META=['version','target','name','file','input','output','services','module','spec'];
export function planGraph(raw,{facts}={}){
 const plan=normalizePlan(raw),nodes=[],edges=[],type=id=>facts?.steps?.get(id)?.returns;
 const data=(arg,to,port,literals)=>{if('literal' in arg)literals.push({port,value:arg.literal});else edges.push({from:arg.ref,to,port,path:[...arg.path]});};
 const call=s=>{const literals=[];s.args.forEach((a,i)=>data(a,s.id,'arg:'+i,literals));nodes.push({id:s.id,kind:'call',label:s.service+'.'+s.method,service:s.service,method:s.method,arity:s.args.length,literals,...(type(s.id)?{typeText:type(s.id)}:{})});};
 nodes.push({id:'input',kind:'input',label:plan.input.symbol});
 let prev='input';
 for(const s of plan.steps){
  edges.push({from:prev,to:s.id,port:'next'});prev=s.id;
  if(!s.when){call(s);continue;}
  const literals=[];data(s.when.left,s.id,'left',literals);if(s.when.right)data(s.when.right,s.id,'right',literals);
  nodes.push({id:s.id,kind:'guard',label:condition(s.when),op:s.when.op,literals});
  for(const [arm,list] of [['then',s.then],['else',s.else??[]]])for(const c of list){edges.push({from:s.id,to:c.id,port:arm});call(c);}
 }
 const literals=[];data(plan.returns,'return','value',literals);
 edges.push({from:prev,to:'return',port:'next'});
 nodes.push({id:'return',kind:'return',label:'return',literals,...(facts?.returns?{typeText:facts.returns}:{})});
 return {version:1,meta:Object.fromEntries(META.filter(k=>plan[k]!==undefined).map(k=>[k,structuredClone(plan[k])])),nodes,edges};
}

// Inverse of planGraph. Structural problems are returned as diagnostics, never thrown.
// With a project root, the rebuilt plan is also bound with the TypeScript checker.
export async function graphToPlan(graph,root){
 const diagnostics=[],diag=(code,extra={})=>{diagnostics.push({code,...extra});};
 if(!isObject(graph)||graph.version!==1||!Array.isArray(graph.nodes)||!Array.isArray(graph.edges)||!isObject(graph.meta)||graph.nodes.length>200||graph.edges.length>600)return {plan:null,diagnostics:[{code:'INVALID_GRAPH'}]};
 const byId=new Map();
 for(const n of graph.nodes){if(!isObject(n)||typeof n.id!=='string'||byId.has(n.id)||!['input','call','guard','return'].includes(n.kind)){diag('INVALID_NODE',{node:typeof n?.id==='string'?n.id.slice(0,71):undefined});continue;}byId.set(n.id,n);}
 if(byId.get('input')?.kind!=='input'||byId.get('return')?.kind!=='return')diag('INVALID_GRAPH',{reason:'input and return nodes are required'});
 const edges=graph.edges.filter(e=>{const ok=isObject(e)&&typeof e.from==='string'&&typeof e.to==='string'&&typeof e.port==='string';if(!ok)diag('INVALID_EDGE');else if(!byId.has(e.from)||!byId.has(e.to))diag('DANGLING_REF',{from:e.from.slice(0,71),to:e.to.slice(0,71),port:e.port.slice(0,12)});return ok&&byId.has(e.from)&&byId.has(e.to);});
 if(diagnostics.length)return {plan:null,diagnostics};
 // Control order: a simple 'next' path from input to return.
 const next=new Map();for(const e of edges.filter(e=>e.port==='next')){if(next.has(e.from)){diag('INVALID_ORDER',{node:e.from});}next.set(e.from,e.to);}
 let at=next.get('input');const order=[],seen=new Set(['input']);for(;at!==undefined&&at!=='return';at=next.get(at)){if(seen.has(at)){diag('CYCLE',{node:at,port:'next'});break;}seen.add(at);order.push(at);}
 if(!diagnostics.length&&(at!=='return'||[...seen].length+1!==[...byId.values()].filter(n=>!edges.some(e=>(e.port==='then'||e.port==='else')&&e.to===n.id)).length))diag('INVALID_ORDER',{reason:'every top-level node must be on the next path ending at return'});
 if(diagnostics.length)return {plan:null,diagnostics};
 const memberships=new Set();
 for(const e of edges.filter(e=>e.port==='then'||e.port==='else')){
  if(byId.get(e.from).kind!=='guard'||byId.get(e.to).kind!=='call'||memberships.has(e.to)||seen.has(e.to))diag('INVALID_EDGE',{from:e.from,to:e.to,port:e.port});
  memberships.add(e.to);
 }
 for(const e of edges.filter(e=>e.port==='next'))if(!seen.has(e.from)||(!seen.has(e.to)&&e.to!=='return'))diag('INVALID_ORDER',{node:e.from});
 for(const n of byId.values()){
  if((n.kind==='input'&&n.id!=='input')||(n.kind==='return'&&n.id!=='return'))diag('INVALID_NODE',{node:n.id});
  if(n.literals!==undefined&&!Array.isArray(n.literals))diag('INVALID_PORT',{node:n.id,port:'literals'});
 }
 if(diagnostics.length)return {plan:null,diagnostics};
 const arms=id=>Object.fromEntries(['then','else'].map(arm=>[arm,edges.filter(e=>e.from===id&&e.port===arm).map(e=>e.to)]));
 const validPort=(n,port)=>n.kind==='call'?/^arg:(0|[1-9][0-9]*)$/.test(port)&&Number(port.slice(4))<n.arity:n.kind==='guard'?port==='left'||(port==='right'&&!['truthy','falsy'].includes(n.op)):n.kind==='return'?port==='value':false;
 for(const n of byId.values())for(const l of n.literals??[])if(!isObject(l)||typeof l.port!=='string'||!validPort(n,l.port)||!Object.hasOwn(l,'value'))diag('INVALID_PORT',{node:n.id,port:l?.port});
 for(const e of edges)if(!['next','then','else'].includes(e.port)&&(!validPort(byId.get(e.to),e.port)||!Array.isArray(e.path)||!e.path.every(x=>typeof x==='string')))diag('INVALID_PORT',{node:e.to,port:e.port});
 if(diagnostics.length)return {plan:null,diagnostics};
 const scope=new Set(['input']);
 const value=(node,port)=>{
  const lit=(node.literals??[]).filter(l=>l?.port===port),inc=edges.filter(e=>e.to===node.id&&e.port===port);
  if(lit.length+inc.length!==1){diag('INVALID_PORT',{node:node.id,port});return null;}
  if(lit.length)return {literal:lit[0].value};
  // A reference to itself or to a later top-level node is a cycle; to a branch-local or guard node, out of scope.
  const pos=id=>id==='return'?order.length:order.includes(id)?order.indexOf(id):order.indexOf(edges.find(x=>(x.port==='then'||x.port==='else')&&x.to===id)?.from);
  const e=inc[0];if(!scope.has(e.from)){diag(e.from===node.id||(order.includes(e.from)&&pos(e.from)>=pos(node.id))?'CYCLE':'OUT_OF_SCOPE',{node:node.id,port,from:e.from});return null;}
  return {ref:e.from,path:Array.isArray(e.path)?[...e.path]:[]};
 };
 const call=(id,local)=>{const n=byId.get(id);if(n?.kind!=='call'){diag('INVALID_NODE',{node:id});return null;}
  const arity=Number.isInteger(n.arity)&&n.arity>=0&&n.arity<=12?n.arity:-1;if(arity<0){diag('INVALID_PORT',{node:id,port:'arity'});return null;}
  const args=Array.from({length:arity},(_,i)=>value(n,'arg:'+i));local.add(id);return {id,service:n.service,method:n.method,args};};
 const steps=[];
 for(const id of order){
  const n=byId.get(id);
  if(n.kind==='call'){const s=call(id,scope);if(s)steps.push(s);continue;}
  if(n.kind!=='guard'){diag('INVALID_NODE',{node:id});continue;}
  const when={left:value(n,'left'),op:n.op,...(['truthy','falsy'].includes(n.op)?{}:{right:value(n,'right')})},a=arms(id),branch=list=>{const outer=new Set(scope);const r=list.map(c=>call(c,scope));for(const k of [...scope])if(!outer.has(k))scope.delete(k);return r;};
  const then=branch(a.then),otherwise=branch(a.else);steps.push({id,when,then,...(otherwise.length?{else:otherwise}:{})});
 }
 const returns=value(byId.get('return'),'value');
 if(diagnostics.length)return {plan:null,diagnostics};
 let plan;try{plan=normalizePlan({...graph.meta,steps,returns});}catch(e){return {plan:null,diagnostics:[{code:'INVALID_PLAN',...(e.details??{})}]};}
 if(root){const js=javascriptFile(plan.file),index=js?await indexProject(root):null;const config=loadConfig(root,{javascript:js,files:index?.files.map(f=>f.path)??[]});const b=bindPlan(createProject(root,new Map(),{config}),root,plan);diagnostics.push(...b.diagnostics);}
 return {plan,diagnostics};
}
