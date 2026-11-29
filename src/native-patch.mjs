// Multi-file patch engine for native integration. Original implementation.
// - Unified diffs from a Myers O(ND) line diff.
// - NestJS module registration as minimal text insertions at TypeScript AST
//   positions: no regex over source, no reprinting, comments and layout kept.
// - Revision-checked apply with backups, exclusive new files, atomic edits,
//   post-apply typecheck with full rollback, and explicit rollback from backup.
import ts from 'typescript';
import { readFile, writeFile, lstat, realpath, mkdir, unlink, stat, rm } from 'node:fs/promises';
import { resolve, relative, dirname, join, sep, isAbsolute } from 'node:path';
import { hash, invariant, writeAtomic as writeOnce, NexusError } from './util.mjs';
// Windows can briefly lock a just-written file (indexers, antivirus); retry the rename a bounded number of times.
const writeAtomic=async(file,text,options)=>{for(let i=0;;i++){try{return await writeOnce(file,text,options);}catch(e){if(process.platform!=='win32'||!['EPERM','EBUSY','EACCES'].includes(e.code)||i>=4||options?.exclusive)throw e;await new Promise(r=>setTimeout(r,25*(i+1)));}}};
import { specifier } from './native-emit-common.mjs';

// ---------- unified diff ----------
const EOL_MISSING='\u0000';
function lines(text){if(text==='')return [];const l=text.split('\n');if(l[l.length-1]==='')l.pop();else l[l.length-1]+=EOL_MISSING;return l;}
function myers(a,b){
 const n=a.length,m=b.length,max=n+m,off=max+1,trace=[];let v=new Int32Array(2*max+3);
 outer:for(let d=0;d<=max;d++){trace.push(v.slice());for(let k=-d;k<=d;k+=2){let x=k===-d||(k!==d&&v[off+k-1]<v[off+k+1])?v[off+k+1]:v[off+k-1]+1,y=x-k;while(x<n&&y<m&&a[x]===b[y]){x++;y++;}v[off+k]=x;if(x>=n&&y>=m)break outer;}}
 const ops=[];let x=n,y=m;
 for(let d=trace.length-1;d>=0;d--){const t=trace[d],k=x-y,pk=k===-d||(k!==d&&t[off+k-1]<t[off+k+1])?k+1:k-1,px=t[off+pk],py=px-pk;
  while(x>px&&y>py){ops.push([' ',a[x-1]]);x--;y--;}
  if(d>0){if(x===px)ops.push(['+',b[--y]]);else ops.push(['-',a[--x]]);}
  x=px;y=py;}
 return ops.reverse();
}
export function unifiedDiff(path,before,after,context=3){
 const a=before===null?[]:lines(before),b=lines(after),ops=before===null?b.map(l=>['+',l]):myers(a,b);
 const out=['--- '+(before===null?'/dev/null':'a/'+path),'+++ b/'+path];
 const show=([t,l])=>l.endsWith(EOL_MISSING)?[t+l.slice(0,-1),'\\ No newline at end of file']:[t+l];
 let i=0,ai=0,bi=0;const pos=ops.map(([t])=>{const p=[ai,bi];if(t!=='+')ai++;if(t!=='-')bi++;return p;});
 while(i<ops.length){
  if(ops[i][0]===' '){i++;continue;}
  let start=Math.max(0,i-context),end=i;
  for(;;){while(end<ops.length&&ops[end][0]!==' ')end++;let j=end;while(j<ops.length&&ops[j][0]===' '&&j-end<2*context)j++;if(j<ops.length&&ops[j][0]!==' '&&j-end<=2*context){end=j;continue;}end=Math.min(ops.length,end+context);break;}
  const chunk=ops.slice(start,end),[as,bs]=pos[start],al=chunk.filter(([t])=>t!=='+').length,bl=chunk.filter(([t])=>t!=='-').length;
  out.push('@@ -'+(al?as+1:as)+','+al+' +'+(bl?bs+1:bs)+','+bl+' @@',...chunk.flatMap(show));
  i=end;
 }
 return out.join('\n')+'\n';
}

// ---------- AST-positioned edits ----------
const applyEdits=(text,edits)=>{const sorted=[...edits].sort((x,y)=>y.pos-x.pos||y.order-x.order);for(let i=1;i<sorted.length;i++)invariant(sorted[i].pos<=sorted[i-1].pos,'E2942','Overlapping module edits');return sorted.reduce((t,e)=>t.slice(0,e.pos)+e.text+t.slice(e.pos),text);};
const lineIndent=(sf,pos)=>{const {line}=sf.getLineAndCharacterOfPosition(pos),start=sf.getPositionOfLineAndCharacter(line,0);const s=sf.text.slice(start,pos);return /^[ \t]*$/.test(s)?s:s.match(/^[ \t]*/)[0];};
const sameLine=(sf,a,b)=>sf.getLineAndCharacterOfPosition(a).line===sf.getLineAndCharacterOfPosition(b).line;
function afterTrailing(sf,pos){const c=ts.getTrailingCommentRanges(sf.text,pos);return c?.length?c[c.length-1].end:pos;}
function commaAfter(sf,node){const s=ts.createScanner(ts.ScriptTarget.Latest,true,ts.LanguageVariant.Standard,sf.text);s.resetTokenState(node.end);return s.scan()===ts.SyntaxKind.CommaToken?s.getTokenEnd():null;}
// Append an element to a list (array elements or object properties), keeping layout.
function appendTo(sf,list,open,item,nl,order){
 const els=list;if(!els.length)return [{pos:open,text:item,order}];
 const last=els[els.length-1],comma=commaAfter(sf,last);
 if(sameLine(sf,open,last.getStart(sf)))return [{pos:last.end,text:', '+item,order}];
 const indent=lineIndent(sf,last.getStart(sf)),edits=[];
 if(comma===null)edits.push({pos:last.end,text:',',order});
 edits.push({pos:afterTrailing(sf,comma??last.end),text:nl+indent+item+(comma===null&&!els.hasTrailingComma?'':','),order:order+0.5});
 return edits;
}
const decoratorCall=(checker,node,name)=>{
 for(const d of ts.getDecorators(node)??[]){const e=d.expression;if(!ts.isCallExpression(e)||!ts.isIdentifier(e.expression))continue;
  const s=checker.getSymbolAtLocation(e.expression),decl=s?.declarations?.[0];
  if(decl&&ts.isImportSpecifier(decl)&&(decl.propertyName??decl.name).text===name&&decl.parent.parent.parent.moduleSpecifier.text==='@nestjs/common')return e;}
};
const resolveId=(checker,n)=>{if(ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression))n=n.expression.expression;if(ts.isObjectLiteralExpression(n)){const p=n.properties.find(p=>ts.isPropertyAssignment(p)&&ts.isIdentifier(p.name)&&p.name.text==='provide');n=p?.initializer;}if(!n||!ts.isIdentifier(n))return;let s=checker.getSymbolAtLocation(n);if(s&&s.flags&ts.SymbolFlags.Alias)s=checker.getAliasedSymbol(s);return s;};
function moduleInfo(checker,cls){
 const call=decoratorCall(checker,cls,'Module');if(!call)return;
 const meta=call.arguments[0];if(!meta||!ts.isObjectLiteralExpression(meta))return {call,meta:null};
 const prop=k=>meta.properties.find(p=>ts.isPropertyAssignment(p)&&(ts.isIdentifier(p.name)||ts.isStringLiteral(p.name))&&p.name.text===k);
 const list=k=>{const p=prop(k);return p&&ts.isArrayLiteralExpression(p.initializer)?p.initializer:undefined;};
 const ids=k=>(list(k)?.elements??[]).map(e=>resolveId(checker,e)).filter(Boolean);
 return {call,meta,prop,list,ids,global:!!decoratorCall(checker,cls,'Global')};
}
const classOf=s=>s?.valueDeclaration&&ts.isClassDeclaration(s.valueDeclaration)?s.valueDeclaration:undefined;
function exportsOf(checker,cls,depth=0){const info=classOf(cls)&&moduleInfo(checker,classOf(cls));if(!info?.meta||depth>3)return [];return info.ids('exports').flatMap(s=>{const m=classOf(s)&&moduleInfo(checker,classOf(s));return m?[s,...exportsOf(checker,s,depth+1)]:[s];});}

// Registers `provider` in a Nest module. Missing service providers are resolved
// only via a unique project module that exports them, and are flagged for review.
export function registerProvider(program,root,{module,provider,services,ext,update=false}){
 const checker=program.getTypeChecker(),sf=program.getSourceFile(resolve(root,module.file)),diagnostics=[],review=[];
 if(!sf)return {diagnostics:[{code:'UNRESOLVED_FILE',role:'module',file:module.file}]};
 const cls=sf.statements.find(s=>ts.isClassDeclaration(s)&&s.name?.text===module.symbol&&s.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword));
 const info=cls&&moduleInfo(checker,cls);
 if(!info?.meta)return {diagnostics:[{code:cls?'NOT_A_MODULE':'NOT_EXPORTED',role:'module',symbol:module.symbol}]};
 const nl=sf.text.includes('\r\n')?'\r\n':'\n',edits=[],imports=[];
 const local=name=>{for(const st of sf.statements)if(ts.isImportDeclaration(st)){const b=st.importClause?.namedBindings;if(b&&ts.isNamedImports(b))for(const e of b.elements)if(e.name.text===name)return e;}};
 const moduleSymbol=checker.getSymbolAtLocation(sf),taken=new Set((moduleSymbol?checker.getSymbolsInScope(cls,ts.SymbolFlags.Value|ts.SymbolFlags.Alias):[]).map(s=>s.name));
 const add=(key,name,order)=>{const p=info.prop(key);if(!p){edits.push(...appendTo(sf,info.meta.properties,info.meta.properties.pos,key+': ['+name+']',nl,order));return;}
  const arr=info.list(key);if(!arr){diagnostics.push({code:'UNSUPPORTED_MODULE_SHAPE',role:'module',field:key});return;}edits.push(...appendTo(sf,arr.elements,arr.elements.pos,name,nl,order));};
 const registered=update&&!!local(provider.name);
 if(taken.has(provider.name)&&!registered)diagnostics.push({code:'NAME_CONFLICT',role:'module',symbol:provider.name});
 const provided=info.ids('providers'),imported=info.ids('imports');
 const reachable=new Set([...provided,...imported.flatMap(s=>exportsOf(checker,s))]);
 const projectModules=program.getSourceFiles().filter(f=>!f.isDeclarationFile&&!relative(root,f.fileName).startsWith('..')).flatMap(f=>f.statements.filter(ts.isClassDeclaration).map(c=>({c,f}))).map(({c,f})=>({c,f,info:moduleInfo(checker,c),symbol:c.name&&checker.getSymbolAtLocation(c.name)})).filter(x=>x.info?.meta&&x.symbol);
 for(const g of projectModules)if(g.info.global)for(const s of exportsOf(checker,g.symbol))reachable.add(s);
 let order=0;
 for(const s of services){
  if(reachable.has(s.symbol))continue;
  const owners=projectModules.filter(m=>m.symbol!==checker.getSymbolAtLocation(cls.name)&&exportsOf(checker,m.symbol).includes(s.symbol));
  if(owners.length!==1){diagnostics.push({code:owners.length?'AMBIGUOUS_MODULE':'PROVIDER_UNAVAILABLE',role:'module',symbol:s.className,service:s.name});continue;}
  const owner=owners[0],name=owner.symbol.name,file=relative(root,owner.f.fileName).split(sep).join('/');
  if(imported.includes(owner.symbol))continue;
  const existing=local(name);
  if(existing){let t=checker.getSymbolAtLocation(existing.name);if(t&&t.flags&ts.SymbolFlags.Alias)t=checker.getAliasedSymbol(t);if(t!==owner.symbol){diagnostics.push({code:'NAME_CONFLICT',role:'module',symbol:name});continue;}}
  else if(taken.has(name)){diagnostics.push({code:'NAME_CONFLICT',role:'module',symbol:name});continue;}
  else imports.push({name,spec:specifier(module.file,file,ext)});
  add('imports',name,order++);reachable.add(s.symbol);
  review.push({code:'MODULE_IMPORT_ADDED',symbol:name,file,reason:s.className+' is not provided by '+module.symbol+' or its imports; '+name+' is the only project module exporting it.'});
 }
 // Update mode keeps an existing registration; it only adds newly required module imports.
 const inProviders=provided.some(s=>s.name===provider.name);
 if(inProviders&&!update)diagnostics.push({code:'ALREADY_REGISTERED',role:'module',symbol:provider.name});
 if(!inProviders)add('providers',provider.name,order++);
 if(module.exports&&!info.ids('exports').some(s=>s.name===provider.name))add('exports',provider.name,order++);
 if(!registered)imports.push({name:provider.name,spec:specifier(module.file,provider.file,ext)});
 const decls=sf.statements.filter(ts.isImportDeclaration),lastImport=decls[decls.length-1];
 const quote=lastImport?lastImport.moduleSpecifier.getText(sf)[0]:"'",semi=lastImport?sf.text.slice(lastImport.getStart(sf),lastImport.end).trimEnd().endsWith(';')?';':'':';';
 const importText=imports.map(i=>'import { '+i.name+' } from '+quote+i.spec+quote+semi);
 if(!imports.length);else if(lastImport)edits.push({pos:lastImport.end,text:importText.map(t=>nl+t).join(''),order:-1});
 else edits.push({pos:0,text:importText.join(nl)+nl+nl,order:-1});
 return {diagnostics,review,after:diagnostics.length?undefined:applyEdits(sf.text,edits)};
}

// ---------- safe filesystem operations ----------
const contained=(root,p)=>{const r=relative(root,p);return r&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep);};
export async function safeTarget(root,file,{exists}){
 const dest=resolve(root,file),parent=dirname(dest);
 invariant(contained(root,dest),'E2945','Patch path must stay inside the project',{file});
 let real;try{real=await realpath(parent);}catch{invariant(false,'E2945','Patch directory must already exist',{file});}
 invariant(real===parent,'E2945','Patch directory must not be redirected through a symbolic link',{file});
 let info;try{info=await lstat(dest);}catch(e){if(e.code!=='ENOENT')throw e;}
 if(!exists){invariant(!info,'E2945','Native integration will not overwrite an existing file',{file});return dest;}
 invariant(info&&info.isFile()&&!info.isSymbolicLink(),'E2945','Modified file must be a regular, non-symlinked file',{file});
 invariant((info.mode&0o200)!==0,'E2945','Modified file is read-only',{file});
 return dest;
}
async function a8nDir(root,...parts){
 let dir=root;for(const p of ['.a8n',...parts]){dir=join(dir,p);await mkdir(dir,{recursive:true,mode:0o700});invariant(await realpath(dir)===dir,'E2945','A8N state directories must not be redirected');}
 return dir;
}
export const backupDir=(root,revision)=>join(root,'.a8n','backups',revision);
const readOrNull=async p=>{try{return await readFile(p,'utf8');}catch(e){if(e.code==='ENOENT')return null;throw e;}};

// files: [{path,status,before?,after}] from a verified preview.
export async function writePatch(root,revision,files,{verify,onWritten}){
 invariant(/^[0-9a-f]{64}$/.test(revision),'E2943','Invalid revision');
 const targets=[];for(const f of files)targets.push({...f,dest:await safeTarget(root,f.path,{exists:f.status==='modified'})});
 for(const f of targets)if(f.status==='modified')invariant(hash(await readFile(f.dest,'utf8'))===hash(f.before),'E2943','File changed since preview; regenerate and review',{file:f.path});
 const base=await a8nDir(root,'backups');const dir=join(base,revision);
 try{await mkdir(dir,{mode:0o700});}catch(e){if(e.code!=='EEXIST')throw e;
  // A fully rolled-back revision may be applied again; anything else is refused.
  let state=null;try{state=JSON.parse(await readFile(join(dir,'manifest.json'),'utf8')).state;}catch{}
  invariant(state==='rolled-back','E2943','This revision was already applied; roll it back first',{revision});
  await rm(dir,{recursive:true});await mkdir(dir,{mode:0o700});}
 const manifest={version:1,revision,state:'pending',files:targets.map(f=>({path:f.path,status:f.status,before:f.status==='modified'?hash(f.before):null,after:hash(f.after)}))};
 for(const f of targets)if(f.status==='modified')await writeAtomic(join(dir,'files',f.path),f.before,{exclusive:true});
 await writeFile(join(dir,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});
 const written=[];
 const undo=async()=>{const failed=[];for(const f of written.reverse()){try{const now=await readOrNull(f.dest);if(now!==null&&hash(now)!==hash(f.after)){failed.push(f.path);continue;}if(f.status==='new'){if(now!==null)await unlink(f.dest);}else await writeAtomic(f.dest,f.before);}catch{failed.push(f.path);}}return failed;};
 try{
  for(const f of targets){
   if(f.status==='new')await writeAtomic(f.dest,f.after,{exclusive:true});
   else{invariant(hash(await readFile(f.dest,'utf8'))===hash(f.before),'E2943','File changed during apply',{file:f.path});await writeAtomic(f.dest,f.after);}
   written.push(f);
  }
  await onWritten?.();
  const verification=await verify();
  if(!verification.passed){const failed=await undo();manifest.state=failed.length?'rollback-incomplete':'rolled-back';await writeAtomic(join(dir,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');throw new NexusError('E2944','Post-apply typecheck failed; changes were rolled back',{verification,rolledBack:!failed.length,conflicts:failed,backup:relative(root,dir).split(sep).join('/')});}
  manifest.state='applied';await writeAtomic(join(dir,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  return {verification,backup:relative(root,dir).split(sep).join('/')};
 }catch(error){
  if(error.code==='E2944')throw error;
  const failed=await undo();manifest.state=failed.length?'rollback-incomplete':'rolled-back';await writeAtomic(join(dir,'manifest.json'),JSON.stringify(manifest,null,2)+'\n').catch(()=>{});
  if(error instanceof NexusError){error.details={...error.details,rolledBack:!failed.length,conflicts:failed};}
  throw error;
 }
}
// Restores modified files from backup and removes created files, only if every
// touched file still matches what A8N wrote. Never overwrites later user edits.
export async function rollbackPatch(root,revision){
 invariant(typeof revision==='string'&&/^[0-9a-f]{64}$/.test(revision),'E2943','Invalid revision');
 const dir=backupDir(root,revision);let manifest;
 try{invariant((await realpath(dir))===dir,'E2945','Backup directory must not be redirected');manifest=JSON.parse(await readFile(join(dir,'manifest.json'),'utf8'));}catch(e){if(e instanceof NexusError)throw e;invariant(false,'E2943','No backup exists for this revision',{revision});}
 invariant(manifest.revision===revision&&manifest.state==='applied','E2943','Revision is not in an applied state',{state:manifest.state});
 const plan=[];
 for(const f of manifest.files){
  invariant(typeof f.path==='string'&&!f.path.split('/').includes('..'),'E2945','Invalid backup manifest');
  const dest=await safeTarget(root,f.path,{exists:true}).catch(()=>null),now=dest&&await readOrNull(dest);
  invariant(now!==null&&hash(now)===f.after,'E2947','File changed after apply; resolve manually',{file:f.path});
  const before=f.status==='modified'?await readFile(join(dir,'files',f.path),'utf8'):null;
  if(before!==null)invariant(hash(before)===f.before,'E2947','Backup does not match its manifest',{file:f.path});
  plan.push({...f,dest,before});
 }
 for(const f of plan){if(f.status==='new')await unlink(f.dest);else await writeAtomic(f.dest,f.before);}
 manifest.state='rolled-back';await writeAtomic(join(dir,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
 return {revision,restored:plan.filter(f=>f.status==='modified').map(f=>f.path),removed:plan.filter(f=>f.status==='new').map(f=>f.path),backup:relative(root,dir).split(sep).join('/')};
}
// Line helpers shared with the three-way merge in native-sync.mjs.
export const splitLines=lines,diffLines=myers;
export const joinLines=l=>l.map(x=>x.endsWith(EOL_MISSING)?x.slice(0,-1):x+'\n').join('');
