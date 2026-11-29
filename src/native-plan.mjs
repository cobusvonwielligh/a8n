// Declarative native plan grammar. Models supply data only: identifiers, project
// paths, references and literals. No code strings are accepted anywhere.
import { invariant, keys } from './util.mjs';

const reserved=new Set(('break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with yield let static implements interface package private protected public await async of as any boolean number string symbol undefined unknown never object type declare module namespace require constructor prototype __proto__ services arguments eval NaN Infinity').split(' '));
export const ident=s=>typeof s==='string'&&/^[A-Za-z_][A-Za-z0-9_]{0,70}$/.test(s)&&!reserved.has(s);
export const typeName=s=>ident(s)&&/^[A-Z]/.test(s);
export const projectFile=s=>typeof s==='string'&&s.length<=240&&/^[A-Za-z0-9_@./()-]+\.(?:ts|js|mjs|cjs)$/.test(s)&&!s.startsWith('/')&&!s.split('/').some(x=>!x||x==='..'||x.startsWith('.'))&&!/\.d\.ts$/.test(s);
export const javascriptFile=s=>typeof s==='string'&&/\.(?:js|mjs|cjs)$/.test(s);
export const frontendTargets=Object.freeze(['react-hook','vue-composable','svelte-controller']);
export const TARGETS=['function','nestjs-provider','express-handler','fastify-handler','hono-handler','next-handler',...frontendTargets];
const OPS=['truthy','falsy','===','!==','<','<=','>','>='];
const bad=(m,d)=>invariant(false,'E2941',m,d);

function ref(r,label){keys(r,['file','symbol'],label);invariant(projectFile(r.file)&&(javascriptFile(r.file)?ident(r.symbol):typeName(r.symbol)),'E2941','Invalid '+label+' reference',{field:label});return {file:r.file,symbol:r.symbol};}
function arg(a,label){
 keys(a,['ref','path','literal'],label);
 if('literal' in a){invariant(!('ref' in a)&&!('path' in a),'E2941','Literal arguments cannot also reference values',{field:label});const v=a.literal;
  invariant(typeof v==='boolean'||(typeof v==='number'&&Number.isFinite(v))||(typeof v==='string'&&v.length<=200),'E2941','Literal must be a finite number, boolean or string of at most 200 characters',{field:label});return {literal:Object.is(v,-0)?0:v};}
 invariant(ident(a.ref)&&Array.isArray(a.path)&&a.path.length<=6&&a.path.every(ident),'E2941','Invalid argument reference',{field:label});
 return {ref:a.ref,path:[...a.path]};
}
function call(s,services,label){
 keys(s,['id','service','method','args'],label);
 invariant(ident(s.id)&&ident(s.service)&&services.has(s.service)&&ident(s.method)&&Array.isArray(s.args)&&s.args.length<=12,'E2941','Invalid native step',{step:typeof s.id==='string'?s.id.slice(0,71):undefined});
 return {id:s.id,service:s.service,method:s.method,args:s.args.map((a,i)=>arg(a,label+'.args.'+i))};
}

// Version 2: {version:2,target,name,file,input,output?,services,steps,returns,module?,spec?}
// step: {id,service,method,args} | {id,when:{left,op,right?},then:[call],else?:[call]}
export function normalizePlan(plan){
 keys(plan,['version','target','name','file','input','output','services','steps','returns','module','spec'],'native plan');
 invariant(plan.version===2,'E2941','Unsupported native plan version');
 invariant(TARGETS.includes(plan.target),'E2941','Unsupported native target',{field:'target'});
 invariant(ident(plan.name)&&(plan.target!=='nestjs-provider'||typeName(plan.name)),'E2941','Invalid workflow name',{field:'name'});
 invariant(projectFile(plan.file)&&!plan.file.endsWith('.cjs'),'E2941','Invalid target path',{field:'file'});
 invariant(!javascriptFile(plan.file)||plan.target!=='nestjs-provider','E2941','JavaScript NestJS decorator/DI emission is unsupported; use a typed service function instead');
 if(['react-hook','vue-composable'].includes(plan.target))invariant(/^use[A-Z]/.test(plan.name),'E2941','Hooks and composables require a useName identifier',{field:'name'});
 invariant(Array.isArray(plan.services)&&plan.services.length>0&&plan.services.length<=12,'E2941','Plan needs 1 to 12 services');
 invariant(Array.isArray(plan.steps)&&plan.steps.length>0,'E2941','Plan needs steps');
 const services=new Map();
 // token: an exported DI token constant (e.g. USER_REPOSITORY) for @Inject(token) bindings to a port.
 for(const [i,s] of plan.services.entries()){keys(s,['name','file','symbol','token'],'service');invariant(ident(s.name)&&s.name!=='input'&&!services.has(s.name),'E2941','Invalid or duplicate service binding',{field:'services.'+i});
  let token;if(s.token!==undefined){invariant(plan.target==='nestjs-provider','E2941','Injection tokens require the NestJS target');keys(s.token,['file','symbol'],'token');invariant(projectFile(s.token.file)&&ident(s.token.symbol),'E2941','Invalid DI token reference',{field:'services.'+i+'.token'});token={file:s.token.file,symbol:s.token.symbol};}
  services.set(s.name,{name:s.name,...ref({file:s.file,symbol:s.symbol},'service'),...(token?{token}:{})});}
 const ids=new Set(['input']),steps=[];let count=0;
 const unique=id=>{invariant(!ids.has(id)&&!services.has(id),'E2941','Step ids must be unique and distinct from services',{step:id});ids.add(id);};
 for(const [i,s] of plan.steps.entries()){
  invariant(s&&typeof s==='object','E2941','Invalid native step');
  if('when' in s){
   keys(s,['id','when','then','else'],'branch');invariant(ident(s.id),'E2941','Invalid branch id');unique(s.id);
   keys(s.when,['left','op','right'],'condition');invariant(OPS.includes(s.when.op),'E2941','Unsupported condition operator',{step:s.id});
   const unary=s.when.op==='truthy'||s.when.op==='falsy';invariant(unary!==('right' in s.when),'E2941','Condition operand count does not match operator',{step:s.id});
   const when={left:arg(s.when.left,'when.left'),op:s.when.op,...(unary?{}:{right:arg(s.when.right,'when.right')})};
   const branch=(b,name)=>{invariant(Array.isArray(b)&&b.length<=10,'E2941','Invalid '+name+' branch',{step:s.id});return b.map((c,j)=>{invariant(!('when' in (c??{})),'E2941','Nested conditions are not supported',{step:s.id});const n=call(c,services,'steps.'+i+'.'+name+'.'+j);unique(n.id);count++;return n;});};
   const then=branch(s.then,'then'),otherwise=s.else===undefined?undefined:branch(s.else,'else');
   invariant(then.length||otherwise?.length,'E2941','Condition needs at least one call',{step:s.id});
   steps.push({id:s.id,when,then,...(otherwise?{else:otherwise}:{})});
  }else{const n=call(s,services,'steps.'+i);unique(n.id);count++;steps.push(n);}
 }
 invariant(count<=20,'E2941','Plan has more than 20 calls');
 let module;if(plan.module!==undefined){invariant(plan.target==='nestjs-provider','E2941','Module registration requires the nestjs-provider target');keys(plan.module,['file','symbol','exports'],'module');module={...ref({file:plan.module.file,symbol:plan.module.symbol},'module'),exports:plan.module.exports===true};invariant(plan.module.exports===undefined||typeof plan.module.exports==='boolean','E2941','module.exports must be boolean');}
 invariant(plan.spec===undefined||typeof plan.spec==='boolean','E2941','spec must be boolean');
 const out={version:2,target:plan.target,name:plan.name,file:plan.file,input:ref(plan.input,'input'),...(plan.output?{output:ref(plan.output,'output')}:{}),services:[...services.values()],steps,returns:arg(plan.returns,'returns'),...(module?{module}:{}),spec:plan.spec??plan.target==='nestjs-provider'};
 const touched=[out.file,...out.services.map(s=>s.file),out.input.file,out.output?.file,module?.file].filter(Boolean);
 invariant(!touched.slice(1).includes(out.file),'E2941','Target file cannot be an existing referenced file',{field:'file'});
 return out;
}
// Version 1 plans keep their original validation and emitter; this view lets the checker bind them.
export const v1View=plan=>({version:1,target:'function',name:plan.name,file:plan.file,input:plan.input,services:plan.services,steps:plan.steps,returns:plan.returns});
// Steps in emission order, flattening branches.
export const calls=plan=>plan.steps.flatMap(s=>s.when?[...s.then,...(s.else??[])]:[s]);
