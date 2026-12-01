/*
 * .a8n/project-index.json, version 4. Untrusted when read back: every cached
 * record is revalidated and paths are only ever taken from the live Git listing.
 *
 * { version:4, engine, scope:'git'|'no-git', limited, options:{baseUrl,paths},
 *   conventions,                              // see context-conventions.mjs
 *   files:[{
 *     path, hash,                             // sha256 of content
 *     key,                                    // semantic key: own hash + import closure + options
 *     script?:true,                           // non-module file; part of every key
 *     architecture:{roles,imports[{module,names,reexport?}],stores},
 *     dependencies:[path],                    // resolved in-repo imports and re-exports
 *     reexports:[{name,file,symbol}],         // `export {X} from` / `export *`, resolved to the declaring file
 *     links:[{from?,kind,file,to}],           // outgoing symbol edges, see symbol-graph.mjs
 *     symbols:[Symbol]
 *   }] }
 *
 * Symbol (v3 fields keep their meaning; everything else is additive):
 *   name, kind:'class'|'type'|'function'|'enum', default?:true, exportedAs?
 *   function: parameters[Param], returns, returnsText?, returnsFile?, async
 *   class:    methods[{name,parameters[Param],returns,returnsText?,returnsFile?,async,static?,decorators?}],
 *             fields[Field]                   // public instance properties (DTO classes)
 *             decorators?:[string]            // e.g. 'Injectable','Controller','Module'
 *             constructorParams?:[{name,type,optional,typeText?,typeFile?,property?:'public'|'private'|'protected',readonly?,decorators?,inject?}]
 *             module?:{providers,imports,controllers,exports:[string],sources:{Name:path}}   // @Module({...}) identifiers
 *             abstract?:true
 *   type:     fields[Field] (checker properties, includes inherited), typeText? for non-literal aliases
 *   enum:     members[string]
 * Param/Field: name, type (v3 syntactic name|'structured'|'inferred'...), optional,
 *   typeText? (checker-printed, <=200 chars, string literals replaced by `string`),
 *   typeFile? (repository file declaring the principal named type; Promise/Array unwrapped),
 *   decorators? (fields)
 * `async` is true for an async modifier or a Promise/PromiseLike return type.
 */
import { rankRepository } from './retrieval.mjs';
import { architectureOf, resolveImports, patternRuleCount } from './architecture.mjs';
import { createContext, extract, typeTextSafe, wordsOk, safeDeclName, safeName as symbolName } from './context-symbols.mjs';
import { discoverConventions } from './context-conventions.mjs';
import { buildSymbolGraph } from './symbol-graph.mjs';
import { expandQuery } from './context-expansion.mjs';
import { readdir, realpath, lstat, open, mkdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join, relative, sep, isAbsolute, dirname, posix } from 'node:path';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { hash, invariant, readJson, writeAtomic } from './util.mjs';
// Per-process reuse (e.g. a long-lived editor host): the last program and the
// records this process itself wrote, keyed by root. Bounded to a few roots.
const processMemo=new Map(),MEMO_ROOTS=4;
const exec=promisify(execFile);
const VERSION=4,MAX_FILES=1200,MAX_BYTES=20*1024*1024,MAX_FILE=192*1024;
const ignored=new Set(['node_modules','dist','build','coverage','vendor','generated','out','target','tmp','temp','public','assets','fixtures','secrets','credentials','certs','keys']);
const sensitive=/(?:^|[._\/-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?key|env|service[-_]?account|config|certs?|keys?)(?:[._\/-]|$)/i;
const source=/\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/i;
const within=(root,file)=>{const rel=relative(root,file);return rel!==''&&rel!=='..'&&!rel.startsWith('..'+sep)&&!isAbsolute(rel);};
const pathOk=p=>typeof p==='string'&&source.test(p)&&!p.split('/').some(s=>s.startsWith('.')||ignored.has(s.toLowerCase()))&&!sensitive.test(p)&&/^[a-zA-Z0-9_@./() -]+$/.test(p)&&!p.split('/').some(s=>s===''||s==='..');
const eligible=p=>pathOk(p)&&!/\.(?:min|bundle|generated|spec|test|d)\.[cm]?[jt]sx?$/i.test(p);
// Spec paths are used only as naming/placement evidence; their content is never read.
const specPath=p=>pathOk(p)&&/\.(?:spec|test)\.[cm]?[jt]sx?$/i.test(p);
async function boundedFile(root,file,max){
 if(!within(root,file)||await realpath(file)!==file)return null;
 const info=await lstat(file);if(!info.isFile()||info.size>max)return null;
 const handle=await open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
 try{const s=await handle.stat();if(!s.isFile()||s.size>max)return null;const b=Buffer.alloc(s.size+1);const {bytesRead}=await handle.read(b,0,b.length,0);if(bytesRead>s.size)return null;return b.subarray(0,bytesRead).toString('utf8');}finally{await handle.close();}
}
async function mapLimit(items,n,fn){const out=new Array(items.length);let next=0;await Promise.all(Array.from({length:Math.min(n,items.length)},async()=>{while(next<items.length){const k=next++;out[k]=await fn(items[k]);}}));return out;}
async function candidates(root){
 // Only Git's non-ignored tracked/untracked paths. No fallback that accidentally
 // scans ignored files in a Git repository when git fails.
 try{
  const {stdout}=await exec('git',['-C',root,'rev-parse','--show-toplevel'],{timeout:4000,windowsHide:true,maxBuffer:1024*1024});
  if(!stdout.trim())throw Error('No root');
  const [result,excluded]=await Promise.all([exec('git',['-C',root,'ls-files','-z','--cached','--others','--exclude-standard'],{timeout:8000,windowsHide:true,maxBuffer:8*1024*1024}),exec('git',['-C',root,'ls-files','-z','--cached','--ignored','--exclude-standard'],{timeout:8000,windowsHide:true,maxBuffer:8*1024*1024})]);
  const blocked=new Set(excluded.stdout.split('\0'));
  const all=result.stdout.split('\0').filter(p=>!blocked.has(p));
  const paths=[...new Set(all.filter(eligible))].sort();
  return {paths:paths.slice(0,MAX_FILES),specs:[...new Set(all.filter(specPath))].sort().slice(0,MAX_FILES),limited:paths.length>MAX_FILES,scope:'git'};
 }catch{return {paths:[],specs:[],limited:true,scope:'no-git'};}
}
async function parser(){
 const req=createRequire(import.meta.url);
 return req('typescript');
}
const safeName=n=>(symbolName(n)||safeDeclName(n))&&!sensitive.test(n)&&n!=='__proto__';
const plain=/^[A-Za-z0-9_$@~./:* -]*$/;
// Cached records are untrusted input: bounded depth, size, keys and characters.
function cacheSafe(v,depth=0){if(depth>10)return false;if(typeof v==='string')return v.length<=200&&(plain.test(v)||typeTextSafe(v))&&wordsOk(v)&&!/(password|credential|privatekey|apikey)/i.test(v);if(typeof v==='boolean'||v===null)return true;if(Array.isArray(v))return v.length<=200&&v.every(x=>cacheSafe(x,depth+1));if(v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype)return Object.keys(v).length<=16&&Object.entries(v).every(([k,x])=>safeName(k)&&cacheSafe(x,depth+1));return false;}
function syntax(ts,text,file,aliases){
 const ast=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true);
 if(ast.parseDiagnostics?.length)return {architecture:{roles:[],imports:[],stores:[]},broken:true};
 return {architecture:architectureOf(ts,ast,file,{aliases}),...(ts.isExternalModule(ast)?{}:{script:true})};
}
// tsconfig.json with `extends` (string or array) followed only to relative
// JSON files inside the repository: depth <= 5, no cycles, bounded size, read
// with the same no-symlink, inside-root reader. Package-name bases
// (node_modules) and anything resolving outside the root are refused and
// counted. TypeScript semantics: child options override the base; `baseUrl` is
// relative to the config that sets it; without a baseUrl, `paths` are relative
// to the config that sets them.
const safeTarget=p=>typeof p==='string'&&p.length<=200&&/^[A-Za-z0-9_./*@-]*$/.test(p)&&!p.startsWith('/')&&!p.split('/').includes('..')&&!/^[A-Za-z]:/.test(p);
const relDir=p=>{const d=posix.dirname(p);return d==='.'?'':d;};
const inside=p=>!!p||p==='';
async function compilerOptions(root,ts){
 const info={files:[],refused:0};const seen=new Set();let baseUrl,paths,pathsDir;
 async function load(rel,depth){
  if(depth>5||seen.has(rel)||seen.size>=10){info.refused++;return;}
  seen.add(rel);
  let raw;try{raw=await boundedFile(root,join(root,...rel.split('/')),128*1024);}catch{raw=null;}
  if(!raw){if(depth)info.refused++;return;}
  const cfg=ts.parseConfigFileTextToJson(rel,raw).config;if(!cfg||typeof cfg!=='object')return;
  info.files.push(rel);const dir=relDir(rel);
  const bases=typeof cfg.extends==='string'?[cfg.extends]:Array.isArray(cfg.extends)?cfg.extends.slice(0,5):[];
  for(const e of bases){
   if(typeof e!=='string'||!/^\.\.?\//.test(e)){info.refused++;continue;}
   let target=posix.normalize(posix.join(dir||'.',e));if(!/\.json$/i.test(target))target+='.json';
   if(target==='..'||target.startsWith('../')||posix.isAbsolute(target)||!/^[A-Za-z0-9_./@-]+$/.test(target)){info.refused++;continue;}
   await load(target,depth+1);
  }
  const c=cfg.compilerOptions&&typeof cfg.compilerOptions==='object'?cfg.compilerOptions:{};
  if(typeof c.baseUrl==='string'){let b=posix.normalize(posix.join(dir||'.',c.baseUrl)).replace(/\/+$/,'');if(b==='.')b='';baseUrl=b===''||safeTarget(b)?b:undefined;}
  if(c.paths&&typeof c.paths==='object'){paths=c.paths;pathsDir=dir;}
 }
 try{await load('tsconfig.json',0);}catch{}
 const base=baseUrl??pathsDir??'';
 return {options:{baseUrl:inside(base)?base:'',paths:Object.fromEntries(Object.entries(paths??{}).filter(([k,v])=>/^[A-Za-z0-9_@~/*.-]+$/.test(k)&&Array.isArray(v)&&v.length<=10&&v.every(safeTarget)).sort(([a],[b])=>a<b?-1:a>b?1:0).slice(0,100))},info};
}
// Strongly connected components of the import graph in dependency-first
// order (Tarjan, iterative). Cycles share one component.
function components(files){
 const byPath=new Map(files.map(f=>[f.path,f])),order=[...byPath.keys()].sort(),idx=new Map(),low=new Map(),on=new Set(),st=[],comps=[];let n=0;
 const deps=p=>[...new Set(byPath.get(p).dependencies??[])].filter(d=>byPath.has(d)).sort();
 for(const start of order){if(idx.has(start))continue;const work=[[start,0]];idx.set(start,n);low.set(start,n++);st.push(start);on.add(start);
  while(work.length){const top=work.at(-1),[v,i]=top,ds=deps(v);if(i<ds.length){top[1]++;const w=ds[i];if(!idx.has(w)){idx.set(w,n);low.set(w,n++);st.push(w);on.add(w);work.push([w,0]);}else if(on.has(w))low.set(v,Math.min(low.get(v),idx.get(w)));continue;}
   work.pop();if(work.length)low.set(work.at(-1)[0],Math.min(low.get(work.at(-1)[0]),low.get(v)));
   if(low.get(v)===idx.get(v)){const members=[];let w;do{w=st.pop();on.delete(w);members.push(w);}while(w!==v);comps.push({members:members.sort(),deps:[]});}}}
 const comp=new Map();comps.forEach((c,i)=>{for(const m of c.members)comp.set(m,i);});
 comps.forEach((c,i)=>{c.deps=[...new Set(c.members.flatMap(deps).map(d=>comp.get(d)).filter(x=>x!==i))].sort((a,b)=>a-b);});
 return comps;
}
// Semantic key (CodePlan-style may-impact): checker output for a file depends
// on its own text and on what its imports expose, not on their bodies. A
// component's key covers its members' content and the API closure of its
// dependencies, where each file's API hash covers its indexed declarations and
// the printed types of exported values. A body-only edit therefore re-extracts
// only the edited file; an API change re-extracts every transitive dependent.
// Paths are part of the key, so renames invalidate. Linear in files + edges.
function validRecord(r,paths){
 return r&&typeof r==='object'&&typeof r.hash==='string'&&/^[0-9a-f]{64}$/.test(r.hash)&&typeof r.key==='string'&&/^[0-9a-f]{64}$/.test(r.key)&&Array.isArray(r.symbols)&&Array.isArray(r.links)&&Array.isArray(r.reexports)&&Array.isArray(r.architecture?.roles)&&Array.isArray(r.architecture?.imports)&&Array.isArray(r.architecture?.stores)&&cacheSafe(r.symbols)&&cacheSafe(r.architecture)&&cacheSafe(r.links)&&cacheSafe(r.reexports)&&r.links.every(l=>paths.has(l?.file))&&r.reexports.every(x=>paths.has(x?.file));
}
const RUNNERS=['vitest','jest','mocha','@playwright/test','ava','jasmine','uvu','tap'];
// Only dependency names are read from package.json, never scripts or values.
async function testRunner(root){try{const raw=await boundedFile(root,join(root,'package.json'),256*1024);if(!raw)return null;const p=JSON.parse(raw);const deps=new Set([...Object.keys(p?.devDependencies??{}),...Object.keys(p?.dependencies??{})]);return RUNNERS.find(r=>deps.has(r))??null;}catch{return null;}}
// A checked-in cache belongs to the user, even when stale, ignored or deleted
// from the working tree. Never overwrite it during indexing. If Git cannot
// verify the path is untracked, fail closed on disk writes.
async function writableIndexCache(root){
 try{
  const {stdout}=await exec('git',['-C',root,'ls-files','--cached','-z','--','.a8n/project-index.json'],{timeout:4000,windowsHide:true,maxBuffer:1024*1024});
  return stdout.length===0;
 }catch{return false;}
}
export async function indexProject(root=process.cwd()){
 let clock=performance.now();const timings={};const lap=k=>{const n=performance.now();timings[k]=Math.round(n-clock);clock=n;};
 root=await realpath(root);const dir=join(root,'.a8n'),cache=join(dir,'project-index.json');await mkdir(dir,{recursive:true,mode:0o700});invariant(await realpath(dir)===dir,'E2930','Index directory must not be redirected');
 const ts=await parser(root),engine=ts?'typescript:'+ts.version:'paths-only',listing=await candidates(root);
 const live=new Set(listing.paths),{options,info:tsconfig}=await compilerOptions(root,ts),aliases=Object.keys(options.paths);
 // Any compiler option change discards the whole cache (conservative).
 let old=new Map(),trusted=false;const memo0=processMemo.get(root);try{const raw=await boundedFile(root,cache,16*1024*1024);if(raw&&memo0&&memo0.rawHash===hash(raw)&&memo0.optionsKey===JSON.stringify(options)){old=memo0.records;trusted=true;}else if(raw){const previous=JSON.parse(raw);if(previous?.version===VERSION&&previous.engine===engine&&previous.scope===listing.scope&&JSON.stringify(previous.options)===JSON.stringify(options)&&Array.isArray(previous.files))for(const f of previous.files.slice(0,MAX_FILES))if(typeof f?.path==='string'&&live.has(f.path)&&!old.has(f.path))old.set(f.path,f);}}catch{old=new Map();}
 lap('list');
 const read=[];let bytes=0,limited=listing.limited;
 // Bounded-concurrency reads; results are consumed in listing order, so the
 // byte budget and output stay deterministic.
 const texts=await mapLimit(listing.paths,16,p=>boundedFile(root,join(root,p),MAX_FILE).catch(()=>undefined));
 listing.paths.forEach((p,k)=>{if(limited&&bytes>MAX_BYTES)return;const text=texts[k];if(text===undefined){limited=true;return;}if(text===null)return;bytes+=Buffer.byteLength(text);if(bytes>MAX_BYTES){limited=true;return;}read.push({path:p,text,hash:hash(text)});});
 lap('read');
 const present=new Set(read.map(f=>f.path));
 const checked=new Map(),prior=p=>{if(!checked.has(p)){const r=old.get(p);checked.set(p,r&&(trusted?r.links.every(l=>present.has(l.file))&&r.reexports.every(x=>present.has(x.file)):validRecord(r,present))?r:null);}return checked.get(p);};
 const files=read.map(f=>{const r=prior(f.path);const s=r&&r.hash===f.hash?{architecture:r.architecture,...(r.script===true?{script:true}:{}),...(r.broken===true?{broken:true}:{})}:syntax(ts,f.text,f.path,aliases);return {path:f.path,hash:f.hash,...s};});
 const resolved=resolveImports(files,options),byPath=new Map(resolved.map(f=>[f.path,f]));
 lap('resolve');
 const globals=resolved.filter(f=>f.script).map(f=>f.path+':'+f.hash),base=hash({v:VERSION,options,globals});
 const memo=processMemo.get(root);
 let ctx=null,reused=0,parsed=0;const data=new Map(),closure=[];
 const context=()=>ctx??=createContext(read,options,memo?.ctx);
 for(const [i,c] of components(resolved).entries()){
  const depApi=c.deps.map(d=>closure[d]).join('|');
  const key=hash(base+'|'+c.members.map(p=>p+':'+byPath.get(p).hash).join('|')+'|'+depApi);
  const cached=c.members.map(p=>{const r=prior(p);return r&&r.key===key&&r.hash===byPath.get(p).hash&&typeof r.api==='string'&&/^[0-9a-f]{64}$/.test(r.api)?r:null;});
  for(const [j,p] of c.members.entries()){
   let d;
   if(cached.every(Boolean)){const r=cached[j];d={symbols:r.symbols,reexports:r.reexports,links:r.links,api:r.api};reused++;}
   else{if(byPath.get(p).broken)d={symbols:[],reexports:[],links:[],api:hash('broken')};else{try{d=extract(context(),p);}catch{d={symbols:[],reexports:[],links:[],api:hash('error:'+p)};limited=true;}}parsed++;}
   data.set(p,{key,...d});
  }
  closure[i]=hash(c.members.map(p=>p+':'+data.get(p).api).join('|')+'|'+depApi);
 }
 lap('extract');
 const out=resolved.map(f=>{const {broken,...rest}=f;return {...rest,...(broken?{broken:true}:{}),...data.get(f.path)};});
 const graph=buildSymbolGraph(out);lap('graph');
 const result={version:VERSION,engine,scope:listing.scope,options,conventions:discoverConventions(out,{specs:listing.specs,testRunner:await testRunner(root)}),files:out,limited};const text=JSON.stringify(result,null,2)+'\n';if(listing.scope==='git'&&await writableIndexCache(root))await writeAtomic(cache,text);
 lap('write');
 processMemo.delete(root);processMemo.set(root,{ctx:ctx??memo?.ctx??null,rawHash:hash(text),optionsKey:JSON.stringify(options),records:new Map(out.map(f=>[f.path,f]))});while(processMemo.size>MEMO_ROOTS)processMemo.delete(processMemo.keys().next().value);
 return {...result,stats:{files:out.length,symbols:out.reduce((n,f)=>n+f.symbols.length,0),reused,parsed,limited,engine,scope:listing.scope,patternRules:patternRuleCount,patterns:[...new Set(out.flatMap(f=>f.architecture.roles.map(r=>r.pattern)))].sort(),dependencies:out.reduce((n,f)=>n+f.dependencies.length,0),graph:graph.stats,tsconfig,timings}};
}
// Drops per-process reuse, e.g. to measure a fresh CLI process.
export function resetIndexMemo(){processMemo.clear();}
export function retrieveProject(index,prompt,options={}){
 const {items,bytes}=rankRepository(index.files,prompt,options);
 return {engine:index.engine,scope:'Syntax evidence, exported declarations and resolved imports only. No source bodies. Patterns are not verified service bindings.',items,bytes};
}
export { suggestPlacement } from './context-conventions.mjs';
// Paraphrase path: with a provider, model-suggested identifier terms are the
// primary bridge (weight 0.5) and the lexicon is off; without a provider, or
// when the model returns nothing valid, the built-in lexicon is the fallback.
export async function retrieveProjectExpanded(index,prompt,{provider,signal,...options}={}){
 const {terms,source}=await expandQuery(provider,prompt,{signal,fallback:null});
 const useModel=terms.length>0&&(source==='provider'||source==='cache');
 const result=retrieveProject(index,prompt,{...options,...(useModel?{expansion:terms,lexicon:false}:{lexicon:true})});
 return {...result,expansion:{source:useModel?source:'lexicon',terms:useModel?terms:[]}};
}
