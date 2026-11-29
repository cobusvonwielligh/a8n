// Shared deterministic printing helpers for native emitters. Output follows
// Prettier 3 layout with { singleQuote: true, trailingComma: 'all' } at width 80
// for the constructs emitted here; project Prettier is applied when installed.
import ts from 'typescript';
import { relative, dirname, sep } from 'node:path';
import { invariant } from './util.mjs';

export const WIDTH=80;
// Every non-printable or non-ASCII code unit is escaped, so model literals cannot
// terminate strings, open templates, close comments or inject line separators.
export function literal(v){
 if(typeof v!=='string')return String(v);
 let out="'";for(let i=0;i<v.length;i++){const c=v[i],n=v.charCodeAt(i);out+=c==="'"?"\\'":c==='\\'?'\\\\':n>=0x20&&n<=0x7e?c:'\\u'+n.toString(16).padStart(4,'0');}
 return out+"'";
}
export const expr=a=>'literal' in a?literal(a.literal):a.ref+a.path.map(p=>'.'+p).join('');
export function importExtension(options){
 const k=ts.ModuleResolutionKind,mr=options.moduleResolution??(options.module===ts.ModuleKind.Node16?k.Node16:options.module===ts.ModuleKind.NodeNext?k.NodeNext:undefined);
 return mr===k.Node16||mr===k.NodeNext?'.js':'';
}
export function specifier(from,to,ext){let p=relative(dirname(from),to).split(sep).join('/').replace(/\.ts$/,ext);return p.startsWith('.')?p:'./'+p;}
export function callLine(indent,head,args,tail){
 const one=indent+head+'('+args.join(', ')+')'+tail;
 if(one.length<=WIDTH||!args.length)return [one];
 return [indent+head+'(',...args.map(a=>indent+'  '+a+','),indent+')'+tail];
}
export function importLines(names,spec,typeOnly){
 const head='import '+(typeOnly?'type ':''),tail=" from '"+spec+"';",one=head+'{ '+names.join(', ')+' }'+tail;
 return one.length<=WIDTH?[one]:[head+'{',...names.map(n=>'  '+n+','),'}'+tail];
}
// Groups symbols by module; rejects two different declarations sharing one local name.
export function importBlock(entries,from,ext,reservedNames=[]){
 const byName=new Map(),byFile=new Map();
 for(const e of entries){
  const key=e.external??e.file,prev=byName.get(e.symbol);
  invariant(!reservedNames.includes(e.symbol),'E2941','Imported name conflicts with generated declaration',{code:'NAME_CONFLICT',symbol:e.symbol});
  invariant(!prev||prev===key,'E2941','Two bindings share an imported name',{code:'NAME_CONFLICT',symbol:e.symbol});
  byName.set(e.symbol,key);
  const m=byFile.get(key)??new Map();m.set(e.symbol,(m.get(e.symbol)??true)&&!!e.type);byFile.set(key,m);
 }
 const specs=[...byFile].map(([key,m])=>({spec:key.startsWith('@')||!key.endsWith('.ts')?key:specifier(from,key,ext),m,external:!key.endsWith('.ts')}));
 specs.sort((a,b)=>(a.external===b.external?0:a.external?-1:1)||(a.spec<b.spec?-1:a.spec>b.spec?1:0));
 return specs.flatMap(({spec,m})=>{const names=[...m.keys()].sort(),all=names.every(n=>m.get(n));return importLines(all?names:names.map(n=>m.get(n)?'type '+n:n),spec,all);});
}
// Identifiers read by later statements; unreferenced results are not bound (noUnusedLocals safe).
export function referenced(plan){
 const used=new Set(),add=a=>{if(a&&'ref' in a)used.add(a.ref);};
 for(const s of plan.steps){if(s.when){add(s.when.left);add(s.when.right);for(const c of [...s.then,...(s.else??[])])c.args.forEach(add);}else s.args.forEach(add);}
 add(plan.returns);return used;
}
export function condition(w){return w.op==='truthy'?expr(w.left):w.op==='falsy'?'!'+expr(w.left):expr(w.left)+' '+w.op+' '+expr(w.right);}
// Statement printer shared by targets. receiver(service) returns e.g. 'this.orders'.
export function body(plan,facts,receiver,indent){
 const used=referenced(plan),lines=[],returned=plan.steps.at(-1);
 const directReturn=returned&&!returned.when&&plan.returns.ref===returned.id&&!plan.returns.path.length?returned:undefined;
 if(directReturn)used.delete(directReturn.id);
 const call=(s,ind)=>{const f=facts.steps.get(s.id),head=(used.has(s.id)?'const '+s.id+' = ':'')+(f?.thenable===false?'':'await ')+receiver(s.service)+'.'+s.method;lines.push(...callLine(ind,head,s.args.map(expr),';'));};
 for(const s of plan.steps){
  if(s===directReturn){
   const f=facts.steps.get(s.id),head='return '+(f?.thenable===false?'':'await ')+receiver(s.service)+'.'+s.method;
   lines.push(...callLine(indent,head,s.args.map(expr),';'));continue;
  }
  if(!s.when){call(s,indent);continue;}
  lines.push(indent+'if ('+condition(s.when)+') {');s.then.forEach(c=>call(c,indent+'  '));
  if(s.else?.length){lines.push(indent+'} else {');s.else.forEach(c=>call(c,indent+'  '));}
  lines.push(indent+'}');
 }
 if(!directReturn)lines.push(indent+'return '+expr(plan.returns)+';');
 return lines;
}
