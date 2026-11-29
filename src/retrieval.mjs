// Symbol-granular retrieval. Original implementation informed by RepoGraph
// (ego-graphs around matched symbols), Aider's repo map (graph ranking under a
// budget) and RepoCoder (iterative re-retrieval from generation feedback).
// No third-party implementation copied.
//
// rankRepository(files, prompt, {limit, maxBytes, exclude, boost, feedback})
//   exclude:  [path]                         never returned
//   boost:    [path | SymbolName]            extra seed mass
//   feedback: {unresolved:[name], diagnostics:[{code, symbol?, file?}], exclude:[path]}
//     codes:  UNKNOWN_METHOD NOT_EXPORTED UNRESOLVED_FILE UNKNOWN_FIELD TYPE_MISMATCH
//             OPTIONAL_MISMATCH PRIVATE_METHOD PROVIDER_UNAVAILABLE or a numeric TS code
// -> {items:[{path,patterns,stores,dependencies,symbols,reason,explain}], bytes}
import { buildSymbolGraph, dependencyClosure } from './symbol-graph.mjs';
import { lexiconTerms, validTerms } from './context-expansion.mjs';
export const EXPANSION_WEIGHT=.5,LEXICON_WEIGHT=.3;
const stop=new Set('the and for with this that from create make workflow using should please into when existing implement add need want project code then to it an of in on by as is be at or its them their they each before after all any via'.split(' '));
const split=w=>w.replace(/([A-Z]+)([A-Z][a-z])/g,'$1 $2').replace(/([a-z0-9])([A-Z])/g,'$1 $2').toLowerCase().match(/[a-z][a-z0-9]{1,}/g)??[];
// camelCase/snake_case parts plus the joined compound, so 'WhatsApp' also matches 'whatsapp'.
const terms=s=>(String(s??'').match(/[A-Za-z][A-Za-z0-9]*/g)??[]).flatMap(w=>{const p=split(w);return p.length>1&&w.length<=40?[...p,w.toLowerCase()]:p;});
// Light stemming: plural, -ing, -ed, -ment/-ation are folded to a shared stem.
const normalized=w=>{if(w.length>4&&w.endsWith('ies'))return w.slice(0,-3)+'y';if(w.length>5&&w.endsWith('ing'))w=w.slice(0,-3);else if(w.length>4&&w.endsWith('ed'))w=w.slice(0,-2);else if(w.length>4&&w.endsWith('s')&&!w.endsWith('ss'))w=w.slice(0,-1);if(w.length>6&&w.endsWith('ment'))w=w.slice(0,-4);else if(w.length>6&&w.endsWith('ation'))w=w.slice(0,-5);else if(w.length>4&&w.endsWith('e'))w=w.slice(0,-1);return w;};
const tokens=s=>terms(s).filter(w=>!stop.has(w)).map(normalized).filter(w=>w.length>1&&!stop.has(w));
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const params=ps=>(ps??[]).flatMap(p=>[p.name,p.type,p.typeText]);
const symbolText=s=>[s.name,s.doc,s.route,...(s.members??[]),...params(s.parameters),s.returns,s.returnsText,...(s.fields??[]).flatMap(p=>[p.name,p.type,p.typeText]),...(s.methods??[]).flatMap(m=>[m.name,m.doc,m.route,m.returns,m.returnsText,...params(m.parameters)]),...(s.decorators??[]),...(s.constructorParams??[]).flatMap(p=>[p.name,p.typeText??p.type])].join(' ');
// Edge weights [forward, reverse]. Dependencies are favoured over callers.
const WEIGHT={import:[1,.4],contains:[1,.6],reexport:[.5,.5],inject:[1,.3],call:[1,.3],construct:[.8,.3],type:[.8,.3],extends:[.7,.3],implements:[.5,.2],'module-provider':[.7,.5],'module-import':[.5,.3],'module-controller':[.6,.4],'module-export':[.4,.3]};
const FEEDBACK={UNKNOWN_METHOD:'members',PRIVATE_METHOD:'members',NOT_EXPORTED:'exports',UNRESOLVED_FILE:'exports',UNKNOWN_FIELD:'types',TYPE_MISMATCH:'types',OPTIONAL_MISMATCH:'types',PROVIDER_UNAVAILABLE:'modules',NOT_RETRIEVED:'exports',2339:'types',2551:'types',2345:'types',2322:'types',2741:'types',2554:'members',2555:'members',2341:'members',2305:'exports',2724:'exports',2459:'exports',2307:'exports',2304:'exports'};
const TEST_PATH=/(?:^|\/)(?:tests?|__tests__|e2e|specs?|test-utils|testing|__mocks__)\//i,TEST_DAMP=.25;
const CLOSURE_DECAY=.5,ANCHORS=5;
const r4=x=>Math.round(x*1e4)/1e4;
function documents(files){
 const docs=[];
 for(const f of files){
  docs.push({id:f.path,file:f.path,kind:'file',words:[...tokens(f.path).flatMap(w=>[w,w,w]),...(f.architecture?.roles??[]).flatMap(r=>tokens(r.pattern+' '+(r.symbol??''))),...(f.architecture?.stores??[]).flatMap(s=>tokens(s.name+' '+s.fields.map(x=>x.name).join(' '))),...(f.reexports??[]).flatMap(r=>tokens(r.name)),...(f.architecture?.routes??[]).flatMap(r=>tokens(r.path)),...(f.architecture?.hooks??[]).flatMap(tokens),...(f.architecture?.plugins??[]).flatMap(tokens),...(f.symbols??[]).flatMap(s=>tokens(symbolText(s)))]});
  for(const s of f.symbols??[]){
   const id=f.path+'#'+s.name;
   docs.push({id,file:f.path,kind:s.kind,name:s.name,module:!!s.module,words:[...tokens(s.name).flatMap(w=>[w,w,w]),...tokens(symbolText({...s,name:''})).flatMap(w=>[w])]});
   for(const m of s.methods??[])docs.push({id:id+'.'+m.name,file:f.path,kind:'method',name:m.name,owner:s.name,words:[...tokens(m.name).flatMap(w=>[w,w,w]),...tokens([m.doc,m.route,m.returns,m.returnsText,...params(m.parameters)].join(' '))]});
  }
 }
 return docs;
}
export function rankRepository(files,prompt,{limit=12,maxBytes=16000,exclude=[],boost=[],feedback,expansion,lexicon=true}={}){
 // Sorted input: ranking never depends on caller or file-system order.
 const list=[...(files??[])].filter(f=>typeof f?.path==='string').sort((a,b)=>cmp(a.path,b.path));
 const fb=feedback&&typeof feedback==='object'?feedback:{};
 const strings=v=>Array.isArray(v)?v.filter(x=>typeof x==='string'&&x.length<=200).slice(0,50):[];
 const diagnostics=Array.isArray(fb.diagnostics)?fb.diagnostics.filter(d=>d&&typeof d==='object').slice(0,50):[];
 const unresolved=[...strings(fb.unresolved),...diagnostics.map(d=>d.symbol).filter(x=>typeof x==='string'&&x.length<=200)];
 const banned=new Set([...strings(exclude),...strings(fb.exclude)]);
 const emphasis=new Set(diagnostics.map(d=>FEEDBACK[d.code]).filter(Boolean));
 // Literal and feedback terms weigh 1; model expansion and lexicon synonyms weigh less.
 const query=new Map();const addTerms=(ws,w)=>{for(const t of ws)if(!query.has(t)||query.get(t)<w)query.set(t,w);};
 if(lexicon===true)addTerms(lexiconTerms(prompt).flatMap(tokens),LEXICON_WEIGHT);
 addTerms(validTerms(expansion).flatMap(tokens),EXPANSION_WEIGHT);
 addTerms([...tokens(prompt),...unresolved.flatMap(tokens)],1);
 const docs=documents(list),index=new Map(docs.map((d,i)=>[d.id,i]));
 // BM25 is computed separately for whole-file documents (coverage of the
 // prompt) and for symbol/member documents (precise matches); each group is
 // normalised to a unit distribution before mixing.
 const group=d=>d.kind==='file'?0:1,stats=[0,1].map(g=>{const ds=docs.filter(d=>group(d)===g),df=new Map();for(const d of ds)for(const w of new Set(d.words))if(query.has(w))df.set(w,(df.get(w)??0)+1);return {n:ds.length,df,avg:ds.reduce((n,d)=>n+d.words.length,0)/Math.max(1,ds.length)||1};});
 const matched=docs.map(()=>[]);
 const lexical=docs.map((d,i)=>{const st=stats[group(d)];let score=0;const tf=new Map();for(const w of d.words)if(query.has(w))tf.set(w,(tf.get(w)??0)+1);for(const [w,n] of [...tf].sort((a,b)=>cmp(a[0],b[0]))){matched[i].push(w);const q=st.df.get(w)??0;score+=query.get(w)*Math.log(1+(st.n-q+.5)/(q+.5))*n*2.2/(n+1.2*(.25+.75*d.words.length/st.avg));}return score;});
 const mass=[0,1].map(g=>docs.reduce((n,d,i)=>group(d)===g?n+lexical[i]:n,0)||1);
 const lexSeed=lexical.map((x,i)=>.5*x/mass[group(docs[i])]);
 const top=Math.max(0,...lexSeed)||1;
 // Feedback and boosts: exact names and paths become strong seeds (RepoCoder-style re-query).
 const extra=docs.map(()=>0),lower=new Set(unresolved.map(s=>s.toLowerCase())),boosts=new Set(strings(boost));
 docs.forEach((d,i)=>{
  if(d.name&&(lower.has(d.name.toLowerCase())||lower.has(((d.owner?d.owner+'.':'')+d.name).toLowerCase())))extra[i]+=2*top;
  if(d.owner&&lower.has(d.owner.toLowerCase())&&emphasis.has('members'))extra[i]+=top;
  if(boosts.has(d.file)&&d.kind==='file'||d.name&&boosts.has(d.name))extra[i]+=top;
  for(const g of diagnostics)if(typeof g.file==='string'&&g.file===d.file&&d.kind==='file')extra[i]+=.5*top;
  if(lexical[i]>0||extra[i]>0){if(emphasis.has('types')&&d.kind==='type')extra[i]+=.5*(lexSeed[i]+extra[i]);if(emphasis.has('modules')&&d.module)extra[i]+=top;}
 });
 if(emphasis.has('modules'))docs.forEach((d,i)=>{if(d.module)extra[i]+=.5*top;});
 // Test support code (tests/, __tests__/, e2e/, test-utils/...) is rarely an
 // integration target; its lexical seed is damped unless boosted or fed back.
 const seedRaw=docs.map((d,i)=>(TEST_PATH.test(d.file)?TEST_DAMP:1)*lexSeed[i]+extra[i]),sum=seedRaw.reduce((a,b)=>a+b,0);
 if(!sum)return {items:[],bytes:0};
 const graph=buildSymbolGraph(list),links=docs.map(()=>[]);
 for(const e of graph.edges){const a=index.get(e.from),b=index.get(e.to),w=WEIGHT[e.kind];if(a===undefined||b===undefined||!w)continue;links[a].push([b,w[0]]);links[b].push([a,w[1]]);}
 const totals=links.map(l=>l.reduce((n,[,w])=>n+w,0));
 const seed=seedRaw.map(x=>x/sum);let rank=[...seed];
 for(let step=0;step<20;step++){const next=seed.map(x=>x*.35);let dangling=0;for(let i=0;i<rank.length;i++){if(!totals[i]){dangling+=rank[i];continue;}for(const [j,w] of links[i])next[j]+=.65*rank[i]*w/totals[i];}rank=next.map((v,i)=>v+.65*dangling*seed[i]);}
 // Per-file aggregation over file, symbol and member nodes.
 const perFile=new Map();
 // File node + best symbol node + a quarter of the remaining symbol mass, so a
 // file with many weakly matching members does not outrank a precise match.
 docs.forEach((d,i)=>{const f=perFile.get(d.file)??{graph:0,seed:0,lexical:0,matched:new Set(),best:[],own:0,sym:[]};f.graph+=rank[i];f.seed+=seed[i];f.lexical+=lexical[i];for(const w of matched[i])f.matched.add(w);const v=rank[i]*.65+seed[i]*.35;if(d.kind==='file')f.own=v;else{f.sym.push(v);f.best.push([v,d.owner??d.name,d.owner?d.name:null]);}perFile.set(d.file,f);});
 const valueOf=s=>{const m=Math.max(0,...s.sym),rest=s.sym.reduce((a,b)=>a+b,0)-m;return s.own+m+.25*rest;};
 const ranked=list.map(f=>({f,s:perFile.get(f.path),value:valueOf(perFile.get(f.path))})).filter(x=>x.value>1e-9&&!banned.has(x.f.path)).sort((a,b)=>b.value-a.value||cmp(a.f.path,b.f.path));
 // Transitive DI closure of the strongest intent matches inherits a decayed share of the anchor score.
 const anchors=ranked.filter(x=>x.s.seed>0).slice(0,ANCHORS),score=new Map(ranked.map(x=>[x.f.path,{value:x.value}])),closure=new Map();
 for(const a of anchors)for(const c of dependencyClosure(graph,[a.f.path],{depth:2,limit:6})){if(banned.has(c.file))continue;if(!closure.has(c.file))closure.set(c.file,{via:c.via,from:c.from,depth:c.depth});const v=a.value*CLOSURE_DECAY**c.depth,cur=score.get(c.file);if(!cur||v>cur.value)score.set(c.file,{value:v,via:c});}
 const byPath=new Map(list.map(f=>[f.path,f]));
 const order=[...score].sort((x,y)=>y[1].value-x[1].value||cmp(x[0],y[0])).map(([path,s])=>({path,via:s.via}));
 const items=[];let bytes=0;const max=Math.max(1,Math.min(30,limit));
 for(const {path,via} of order){if(items.length>=max)break;
  const f=byPath.get(path),s=perFile.get(path)??{graph:0,seed:0,lexical:0,matched:new Set(),best:[]};
  const weightOf=new Map();for(const [v,owner,member] of s.best){const k=owner;weightOf.set(k,Math.max(weightOf.get(k)??0,v));if(member)weightOf.set(owner+'.'+member,v);}
  const symbols=[...(f.symbols??[])].sort((a,b)=>(weightOf.get(b.name)??0)-(weightOf.get(a.name)??0)||cmp(a.name,b.name)).slice(0,10).map(sym=>({...sym,...(sym.methods?{methods:[...sym.methods].sort((a,b)=>(weightOf.get(sym.name+'.'+b.name)??0)-(weightOf.get(sym.name+'.'+a.name)??0)||cmp(a.name,b.name)).slice(0,8)}:{})}));
  const reason=s.seed>0?'intent-match':'dependency';
  const top=[...s.best].sort((a,b)=>b[0]-a[0]||cmp(String(a[1])+a[2],String(b[1])+b[2])).slice(0,3).filter(x=>x[0]>0).map(x=>x[2]?x[1]+'.'+x[2]:x[1]);
  const explain={reason:via?'closure:'+via.via:reason,lexical:r4(s.lexical),seed:r4(s.seed),graph:r4(s.graph),score:r4(score.get(path)?.value??0),matched:[...s.matched].sort().slice(0,12),symbols:top,...(closure.has(path)?{closure:closure.get(path)}:{}),...(s.seed>0&&lexical.every((_,i)=>docs[i].file!==path||lexical[i]===0)?{feedback:true}:{})};
  const entry={path,patterns:(f.architecture?.roles??[]).slice(0,12),stores:(f.architecture?.stores??[]).slice(0,5),dependencies:(f.dependencies??[]).slice(0,12),symbols,reason,explain};
  const size=Buffer.byteLength(JSON.stringify(entry))+1;if(bytes+size>maxBytes)continue;items.push(entry);bytes+=size;
 }
 return {items,bytes};
}
