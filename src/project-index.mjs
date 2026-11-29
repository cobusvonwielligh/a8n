import { architectureOf, resolveImports, patternRuleCount } from './architecture.mjs';
import { readdir, realpath, lstat, open, mkdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join, relative, sep, isAbsolute, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { hash, invariant, readJson, writeJson } from './util.mjs';
const exec=promisify(execFile);
const VERSION=2,MAX_FILES=1200,MAX_BYTES=20*1024*1024,MAX_FILE=192*1024;
const ignored=new Set(['node_modules','dist','build','coverage','vendor','generated','out','target','tmp','temp','public','assets','fixtures','secrets','credentials','certs','keys']);
const sensitive=/(?:^|[._\/-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?key|env|service[-_]?account|config|certs?|keys?)(?:[._\/-]|$)/i;
const source=/\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/i;
const within=(root,file)=>{const rel=relative(root,file);return rel!==''&&rel!=='..'&&!rel.startsWith('..'+sep)&&!isAbsolute(rel);};
const eligible=p=>source.test(p)&&!p.split('/').some(s=>s.startsWith('.')||ignored.has(s.toLowerCase()))&&!sensitive.test(p)&&!/\.(?:min|bundle|generated|spec|test|d)\.[cm]?[jt]sx?$/i.test(p)&&/^[a-zA-Z0-9_@./() -]+$/.test(p);
async function boundedFile(root,file,max){
 if(!within(root,file)||await realpath(file)!==file)return null;
 const info=await lstat(file);if(!info.isFile()||info.size>max)return null;
 const handle=await open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
 try{const s=await handle.stat();if(!s.isFile()||s.size>max)return null;const b=Buffer.alloc(s.size+1);const {bytesRead}=await handle.read(b,0,b.length,0);if(bytesRead>s.size)return null;return b.subarray(0,bytesRead).toString('utf8');}finally{await handle.close();}
}
async function candidates(root){
 // Only Git's non-ignored tracked/untracked paths. No fallback that accidentally
 // scans ignored files in a Git repository when git fails.
 try{
  const {stdout}=await exec('git',['-C',root,'rev-parse','--show-toplevel'],{timeout:4000,windowsHide:true,maxBuffer:1024*1024});
  if(!stdout.trim())throw Error('No root');
  const result=await exec('git',['-C',root,'ls-files','-z','--cached','--others','--exclude-standard'],{timeout:8000,windowsHide:true,maxBuffer:8*1024*1024});
  const excluded=await exec('git',['-C',root,'ls-files','-z','--cached','--ignored','--exclude-standard'],{timeout:8000,windowsHide:true,maxBuffer:8*1024*1024});
  const blocked=new Set(excluded.stdout.split('\0'));
  const paths=[...new Set(result.stdout.split('\0').filter(p=>eligible(p)&&!blocked.has(p)))].sort();
  return {paths:paths.slice(0,MAX_FILES),limited:paths.length>MAX_FILES,scope:'git'};
 }catch{return {paths:[],limited:true,scope:'no-git'};}
}
async function parser(){
 const req=createRequire(import.meta.url);
 return req('typescript');
}
const safeName=n=>typeof n==='string'&&/^[A-Za-z_$][A-Za-z0-9_$]{0,100}$/.test(n)&&!sensitive.test(n)&&!/(password|credential|secret|token|privatekey|apikey)/i.test(n);
function cacheSafe(v,depth=0){if(depth>10)return false;if(typeof v==='string')return v.length<=180&&/^[A-Za-z0-9_$@~./:* -]*$/.test(v)&&!/(password|credential|secret|token|privatekey|apikey)/i.test(v);if(typeof v==='boolean'||v===null)return true;if(Array.isArray(v))return v.length<=100&&v.every(x=>cacheSafe(x,depth+1));if(v&&typeof v==='object')return Object.keys(v).length<=12&&Object.entries(v).every(([k,x])=>safeName(k)&&cacheSafe(x,depth+1));return false;}
function describe(ts,text,file){
 if(!ts)return {symbols:[],architecture:{roles:[],imports:[],stores:[]}};
 const ast=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true);
 if(ast.parseDiagnostics?.length)return {symbols:[],architecture:{roles:[],imports:[],stores:[]}};
 const symbols=[];
 const nameOf=n=>n&&ts.isIdentifier(n)&&safeName(n.text)?n.text:null;
 const exported=n=>n.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword);
 const typeOf=n=>{if(!n)return 'inferred';if(ts.isTypeReferenceNode(n)&&ts.isIdentifier(n.typeName)&&safeName(n.typeName.text))return n.typeName.text;if(ts.isArrayTypeNode(n))return 'array';const t=ts.tokenToString(n.kind);return ['string','number','boolean','void','unknown','never','any','object'].includes(t)?t:'structured';};
 const params=n=>(n.parameters??[]).slice(0,12).map(p=>({name:nameOf(p.name)??'destructured',type:typeOf(p.type),optional:!!p.questionToken||!!p.initializer}));
 const add=(n,kind,extra={})=>{const name=nameOf(n.name);if(name&&symbols.length<100)symbols.push({name,kind,...extra});};
 for(const n of ast.statements){
  if(!exported(n))continue;
  if(ts.isFunctionDeclaration(n))add(n,'function',{parameters:params(n),returns:typeOf(n.type),async:!!n.modifiers?.some(m=>m.kind===ts.SyntaxKind.AsyncKeyword)});
  else if(ts.isClassDeclaration(n)){
   const methods=[];for(const m of n.members){if(!ts.isMethodDeclaration(m)||m.modifiers?.some(x=>[ts.SyntaxKind.PrivateKeyword,ts.SyntaxKind.ProtectedKeyword].includes(x.kind)))continue;const name=nameOf(m.name);if(name&&methods.length<40)methods.push({name,parameters:params(m),returns:typeOf(m.type),async:!!m.modifiers?.some(x=>x.kind===ts.SyntaxKind.AsyncKeyword)});}
   add(n,'class',{methods});
  }else if(ts.isInterfaceDeclaration(n)||ts.isTypeAliasDeclaration(n)){
   const members=ts.isInterfaceDeclaration(n)?n.members:ts.isTypeLiteralNode(n.type)?n.type.members:[];
   add(n,'type',{fields:members.filter(m=>ts.isPropertySignature(m)&&nameOf(m.name)).slice(0,40).map(m=>({name:nameOf(m.name),type:typeOf(m.type),optional:!!m.questionToken}))});
  }else if(ts.isVariableStatement(n))for(const d of n.declarationList.declarations){if(d.initializer&&(ts.isArrowFunction(d.initializer)||ts.isFunctionExpression(d.initializer)))add(d,'function',{parameters:params(d.initializer),returns:typeOf(d.initializer.type)});}
 }
 return {symbols,architecture:architectureOf(ts,ast,file)};
}
export async function indexProject(root=process.cwd()){
 root=await realpath(root);const dir=join(root,'.a8n'),cache=join(dir,'project-index.json');await mkdir(dir,{recursive:true,mode:0o700});invariant(await realpath(dir)===dir,'E2930','Index directory must not be redirected');
 const ts=await parser(root),engine=ts?'typescript:'+ts.version:'paths-only',listing=await candidates(root);
 let old={};try{const raw=await boundedFile(root,cache,16*1024*1024);if(raw){const previous=JSON.parse(raw);if(previous.version===VERSION&&previous.engine===engine&&previous.scope===listing.scope)old=Object.fromEntries(previous.files.map(f=>[f.path,f]));}}catch{}
 const files=[];let bytes=0,reused=0,parsed=0,limited=listing.limited;
 for(const p of listing.paths){try{const text=await boundedFile(root,join(root,p),MAX_FILE);if(text===null)continue;bytes+=Buffer.byteLength(text);if(bytes>MAX_BYTES){limited=true;break;}const digest=hash(text);let data;if(old[p]?.hash===digest&&Array.isArray(old[p].symbols)&&Array.isArray(old[p].architecture?.roles)&&cacheSafe(old[p].symbols)&&cacheSafe(old[p].architecture)){data={symbols:old[p].symbols,architecture:old[p].architecture};reused++;}else{data=describe(ts,text,p);parsed++;}files.push({path:p,hash:digest,...data});}catch{limited=true;}}
 let options={};try{const raw=await boundedFile(root,join(root,'tsconfig.json'),128*1024);if(raw){const c=ts.parseConfigFileTextToJson('tsconfig.json',raw).config?.compilerOptions??{};const safe=p=>typeof p==='string'&&/^[A-Za-z0-9_./*-]*$/.test(p)&&!p.startsWith('/')&&!p.split('/').includes('..');options={baseUrl:safe(c.baseUrl)?c.baseUrl:'',paths:Object.fromEntries(Object.entries(c.paths??{}).filter(([k,v])=>/^[A-Za-z0-9_@~/*.-]+$/.test(k)&&Array.isArray(v)&&v.every(safe)).slice(0,100))};}}catch{}
 const result={version:VERSION,engine,scope:listing.scope,files:resolveImports(files,options),limited};await writeJson(cache,result);
 return {...result,stats:{files:files.length,symbols:files.reduce((n,f)=>n+f.symbols.length,0),reused,parsed,limited,engine,scope:listing.scope,patternRules:patternRuleCount,patterns:[...new Set(files.flatMap(f=>f.architecture.roles.map(r=>r.pattern)))].sort(),dependencies:result.files.reduce((n,f)=>n+f.dependencies.length,0)}};
}
const words=s=>String(s).replace(/([a-z0-9])([A-Z])/g,'$1 $2').toLowerCase().match(/[a-z][a-z0-9]{2,}/g)??[];
export function retrieveProject(index,prompt,{limit=12}={}){
 const query=new Set(words(prompt));const stop=new Set(['the','and','for','with','this','that','from','create','make','workflow','using','should','please','into','when']);
 for(const w of stop)query.delete(w);
 const score=s=>words(s).reduce((n,w)=>n+(query.has(w)?1:0),0);
 const ranked=index.files.map(f=>({...f,score:score(f.path)*3+f.symbols.reduce((n,s)=>n+score(s.name)*5+Math.max(0,...(s.methods??[]).map(m=>score(m.name)*4)),0)+(f.architecture?.roles??[]).reduce((n,r)=>n+score(r.pattern)+score(r.symbol??''),0)})).sort((a,b)=>b.score-a.score||a.path.localeCompare(b.path));
 const relevant=ranked.filter(x=>x.score>0);const byPath=new Map(ranked.map(f=>[f.path,f]));const ordered=[],seen=new Set();
 for(const f of relevant){if(!seen.has(f.path)){seen.add(f.path);ordered.push(f);}for(const dep of f.dependencies??[]){if(!seen.has(dep)&&byPath.has(dep)){seen.add(dep);ordered.push(byPath.get(dep));}}}
 const items=[];let bytes=0;
 for(const f of ordered.slice(0,limit)){const entry={path:f.path,patterns:(f.architecture?.roles??[]).slice(0,12),stores:(f.architecture?.stores??[]).slice(0,5),dependencies:(f.dependencies??[]).slice(0,12),symbols:[...f.symbols].sort((a,b)=>score(b.name)-score(a.name)).slice(0,10).map(s=>({...s,...(s.methods?{methods:[...s.methods].sort((a,b)=>score(b.name)-score(a.name)).slice(0,6)}:{})}))};const size=Buffer.byteLength(JSON.stringify(entry));if(bytes+size>16000)break;bytes+=size;items.push(entry);}
 return {engine:index.engine,scope:'Syntax evidence, exported declarations and resolved relative imports only. No source bodies. Patterns are not verified service bindings.',items};
}
