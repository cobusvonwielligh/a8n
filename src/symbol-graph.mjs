// Deterministic, bounded symbol graph over indexed files. Original
// implementation. Node ids are readable strings in the spirit of SCIP symbols:
//   file node    'src/orders/orders.service.ts'
//   symbol node  'src/orders/orders.service.ts#OrdersService'
//   member node  'src/orders/orders.service.ts#OrdersService.create'
// Edge kinds:
//   import      file -> file (resolved import or re-export)
//   contains    file -> symbol, symbol -> member
//   reexport    file -> declaring symbol
//   inject      class -> class (constructor parameter types, @Inject tokens)
//   call        member/function -> member/function (checker-resolved callee, including this.dep.method())
//   construct   member/function -> class (new X())
//   type        symbol/member -> type (signature and body type references)
//   extends / implements
//   module-provider / module-import / module-controller / module-export   @Module class -> listed symbol
export const EDGE_KINDS=['import','contains','reexport','inject','call','construct','type','extends','implements','module-provider','module-import','module-controller','module-export'];
const cmp=(a,b)=>a<b?-1:a>b?1:0;
export function buildSymbolGraph(files,{maxNodes=40000,maxEdges=120000}={}){
 const list=[...files].filter(f=>typeof f?.path==='string').sort((a,b)=>cmp(a.path,b.path));
 const nodes=new Map(),edges=new Map();let limited=false;
 const node=(id,file,kind,symbol)=>{if(nodes.has(id))return true;if(nodes.size>=maxNodes){limited=true;return false;}nodes.set(id,{id,file,kind,...(symbol?{symbol}:{})});return true;};
 const edge=(from,to,kind)=>{if(from===to||!nodes.has(from)||!nodes.has(to))return;const k=from+'\0'+to+'\0'+kind;if(edges.has(k))return;if(edges.size>=maxEdges){limited=true;return;}edges.set(k,{from,to,kind});};
 for(const f of list){
  node(f.path,f.path,'file');
  for(const s of f.symbols??[]){if(typeof s?.name!=='string')continue;const id=f.path+'#'+s.name;if(!node(id,f.path,s.kind,s.name))continue;
   for(const m of s.methods??[])if(typeof m?.name==='string')node(id+'.'+m.name,f.path,'method',s.name+'.'+m.name);}
 }
 // Resolve a symbol path to the most specific existing node.
 const target=(file,symbol)=>{if(typeof file!=='string'||!nodes.has(file))return null;if(typeof symbol!=='string')return file;const full=file+'#'+symbol;if(nodes.has(full))return full;const top=file+'#'+symbol.split('.')[0];return nodes.has(top)?top:file;};
 for(const f of list){
  for(const d of f.dependencies??[])edge(f.path,d,'import');
  for(const s of f.symbols??[]){const id=f.path+'#'+s.name;edge(f.path,id,'contains');for(const m of s.methods??[])edge(id,id+'.'+m.name,'contains');}
  for(const r of f.reexports??[]){const t=target(r.file,r.symbol);if(t)edge(f.path,t,'reexport');}
  for(const l of f.links??[]){const from=l.from?target(f.path,l.from):f.path,to=target(l.file,l.to);if(from&&to&&EDGE_KINDS.includes(l.kind))edge(from,to,l.kind);}
 }
 const nodeList=[...nodes.values()].sort((a,b)=>cmp(a.id,b.id));
 const edgeList=[...edges.values()].sort((a,b)=>cmp(a.from,b.from)||cmp(a.to,b.to)||cmp(a.kind,b.kind));
 const byKind=Object.fromEntries(EDGE_KINDS.map(k=>[k,0]));for(const e of edgeList)byKind[e.kind]++;
 return {nodes:nodeList,edges:edgeList,stats:{nodes:nodeList.length,edges:edgeList.length,byKind,limited}};
}
// Files reachable from `start` through constructor injection, module wiring and
// signature types, breadth first, bounded and sorted. Returns [{file,via,depth}].
const CLOSURE=new Set(['inject','type','module-provider','extends','call']);
export function dependencyClosure(graph,startFiles,{depth=2,limit=12}={}){
 const out=new Map(),fileOf=new Map(graph.nodes.map(n=>[n.id,n.file])),adj=new Map();
 for(const e of graph.edges)if(CLOSURE.has(e.kind)){const a=fileOf.get(e.from),b=fileOf.get(e.to);if(a===b)continue;if(!adj.has(a))adj.set(a,new Map());const m=adj.get(a);if(!m.has(b)||e.kind==='inject')m.set(b,e.kind);}
 let frontier=[...new Set(startFiles)].sort();const seen=new Set(frontier);
 for(let d=1;d<=depth&&frontier.length;d++){const next=[];for(const f of frontier)for(const [b,via] of [...(adj.get(f)??new Map())].sort((x,y)=>cmp(x[0],y[0]))){if(seen.has(b))continue;seen.add(b);out.set(b,{file:b,via,from:f,depth:d});next.push(b);}frontier=next.sort();}
 return [...out.values()].slice(0,limit);
}
