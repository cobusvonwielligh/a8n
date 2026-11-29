// Original bounded lexical/graph retrieval. Inspired by repository-level
// retrieval research; no third-party implementation copied.
const stop=new Set('the and for with this that from create make workflow using should please into when existing implement add need want project code'.split(' '));
const terms=s=>String(s??'').replace(/([A-Z]+)([A-Z][a-z])/g,'$1 $2').replace(/([a-z0-9])([A-Z])/g,'$1 $2').toLowerCase().match(/[a-z][a-z0-9]{1,}/g)??[];
const normalized=w=>w.length>4&&w.endsWith('ies')?w.slice(0,-3)+'y':w.length>4&&w.endsWith('s')&&!w.endsWith('ss')?w.slice(0,-1):w;
const tokens=s=>terms(s).filter(w=>!stop.has(w)).map(normalized);
const symbolText=s=>[s.name,...(s.parameters??[]).flatMap(p=>[p.name,p.type]),s.returns,...(s.fields??[]).flatMap(p=>[p.name,p.type]),...(s.methods??[]).flatMap(m=>[m.name,m.returns,...(m.parameters??[]).flatMap(p=>[p.name,p.type])])].join(' ');
export function rankRepository(files,prompt,{limit=12,maxBytes=16000}={}){
 const query=new Set(tokens(prompt));
 const docs=files.map(f=>{
  const weighted=[...tokens(f.path).flatMap(w=>[w,w,w]),...f.symbols.flatMap(s=>tokens(symbolText(s)).flatMap(w=>[w,w])),...(f.architecture?.roles??[]).flatMap(r=>tokens(r.pattern+' '+(r.symbol??''))),...(f.architecture?.stores??[]).flatMap(s=>tokens(s.name+' '+s.fields.map(x=>x.name).join(' ')))];
  return {f,weighted,set:new Set(weighted)};
 });
 const df=new Map();for(const d of docs)for(const w of d.set)if(query.has(w))df.set(w,(df.get(w)??0)+1);
 const avg=docs.reduce((n,d)=>n+d.weighted.length,0)/Math.max(1,docs.length)||1;
 const lexical=docs.map(d=>{let score=0;for(const w of query){const tf=d.weighted.filter(x=>x===w).length;if(tf)score+=Math.log(1+(docs.length-(df.get(w)??0)+.5)/((df.get(w)??0)+.5))*tf*2.2/(tf+1.2*(.25+.75*d.weighted.length/avg));}return score;});
 const sum=lexical.reduce((a,b)=>a+b,0);if(!sum)return {items:[],bytes:0};
 const byPath=new Map(files.map((f,i)=>[f.path,i])),links=files.map(()=>new Map());
 // Import edges carry more weight toward dependencies than toward callers.
 for(let i=0;i<files.length;i++)for(const p of files[i].dependencies??[]){const j=byPath.get(p);if(j===undefined||j===i)continue;links[i].set(j,1);links[j].set(i,.4);}
 const seed=lexical.map(x=>x/sum);let rank=[...seed];
 for(let step=0;step<16;step++){const next=seed.map(x=>x*.35);let dangling=0;for(let i=0;i<rank.length;i++){const total=[...links[i].values()].reduce((a,b)=>a+b,0);if(!total){dangling+=rank[i];continue;}for(const [j,w] of links[i])next[j]+=.65*rank[i]*w/total;}rank=next.map((v,i)=>v+.65*dangling*seed[i]);}
 const ranked=files.map((f,i)=>({f,i,value:rank[i]*.65+seed[i]*.35})).filter(x=>x.value>0).sort((a,b)=>b.value-a.value||a.f.path.localeCompare(b.f.path));
 const score=s=>tokens(s).filter(w=>query.has(w)).length;
 const items=[];let bytes=0;
 for(const {f,i} of ranked){if(items.length>=Math.max(1,Math.min(30,limit)))break;
  const entry={path:f.path,patterns:(f.architecture?.roles??[]).slice(0,12),stores:(f.architecture?.stores??[]).slice(0,5),dependencies:(f.dependencies??[]).slice(0,12),symbols:[...f.symbols].sort((a,b)=>score(symbolText(b))-score(symbolText(a))||a.name.localeCompare(b.name)).slice(0,10).map(s=>({...s,...(s.methods?{methods:[...s.methods].sort((a,b)=>score(symbolText(b))-score(symbolText(a))||a.name.localeCompare(b.name)).slice(0,8)}:{})})),reason:lexical[i]>0?'intent-match':'dependency'};
  const size=Buffer.byteLength(JSON.stringify(entry))+1;if(bytes+size>maxBytes)continue;items.push(entry);bytes+=size;
 }
 return {items,bytes};
}
