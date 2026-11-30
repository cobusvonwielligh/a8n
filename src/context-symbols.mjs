// TypeChecker-backed declaration extraction over an in-memory program.
// Original implementation using the public TypeScript Compiler API
// (createProgram with a custom CompilerHost, TypeChecker). No file system
// access except the bundled TypeScript lib declarations.
import ts from 'typescript';
import { posix } from 'node:path';
import { hash } from './util.mjs';
export const PREFIX='/workspace/';
const secretWord=/(password|passwd|credential|secret|token|privatekey|private_key|apikey|api_key)/i;
// Long identifiers with several digits look like keys, not declarations.
const keyLike=s=>/[A-Za-z0-9_$]{20,}/.test(s)&&(s.match(/\d/g)?.length??0)>=4;
export const safeName=n=>typeof n==='string'&&/^[A-Za-z_$][A-Za-z0-9_$]{0,100}$/.test(n)&&!secretWord.test(n)&&!keyLike(n);
// Type-level declaration names (classes, interfaces, type aliases, enums) may
// contain 'token' or 'secret' (CardToken, TokenBucket, SecretRotationPolicy):
// they name a shape, not a value. PascalCase only, so CONSTANT_CASE values such
// as API_TOKEN never qualify; key-like names and credential words still fail.
const hardSecret=/(password|passwd|credential|privatekey|private_key|apikey|api_key)/i;
export const safeTypeName=n=>typeof n==='string'&&/^[A-Z][A-Za-z0-9]{0,100}$/.test(n)&&/[a-z]/.test(n)&&!hardSecret.test(n)&&!keyLike(n);
export const safeDeclName=n=>safeName(n)||safeTypeName(n);
// Every identifier in a text is either free of secret words or a type name.
export const wordsOk=s=>(String(s).match(/[A-Za-z_$][A-Za-z0-9_$]*/g)??[]).every(w=>!secretWord.test(w)||safeTypeName(w));
const TYPE_CHARS=/^[A-Za-z0-9_$<>\[\]{}()|&,.:;?=*+\s-]*$/;
// Printed types are bounded, never contain string/template literal contents,
// module paths or secret-looking words. Anything else is dropped.
export function sanitizeType(s){
 if(typeof s!=='string')return undefined;
 s=s.replace(/import\((?:"[^"]*"|'[^']*')\)\./g,'').replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g,'string').replace(/\s+/g,' ').trim();
 for(let i=0;i<20&&/\bstring \| string\b/.test(s);i++)s=s.replace(/\bstring \| string\b/g,'string');
 if(s.length>200)s=s.slice(0,197)+'...';
 if(!s||!TYPE_CHARS.test(s)||!wordsOk(s)||keyLike(s))return undefined;
 return s;
}
export const typeTextSafe=s=>typeof s==='string'&&s.length<=200&&TYPE_CHARS.test(s)&&wordsOk(s)&&!keyLike(s)&&!/["'`]/.test(s);
let libDir,libCache=new Map();
function libFile(name,version){
 libDir??=ts.getDefaultLibFilePath({}).replace(/\\/g,'/').replace(/\/[^/]*$/,'/');
 const p=name.replace(/\\/g,'/');
 if(!p.startsWith(libDir)||!/^lib(?:\.[a-z0-9]+)*\.d\.ts$/i.test(p.slice(libDir.length)))return undefined;
 const key=p+':'+version;
 if(!libCache.has(key)){const text=ts.sys.readFile(p);libCache.set(key,text===undefined?undefined:ts.createSourceFile(p,text,version,false));}
 return libCache.get(key);
}
const kindFor=p=>/\.tsx$/i.test(p)?ts.ScriptKind.TSX:/\.jsx$/i.test(p)?ts.ScriptKind.JSX:/\.[cm]?js$/i.test(p)?ts.ScriptKind.JS:ts.ScriptKind.TS;
// files: [{path,text}] already bounded, sanitized repository paths.
// reuse: the previous context for the same root in this process. Unchanged
// texts keep their SourceFile objects and the old program is passed to
// createProgram, so TypeScript reuses parsed and bound files.
export function createContext(files,{baseUrl='',paths={}}={},reuse=null){
 const text=new Map(files.map(f=>[PREFIX+f.path,f.text])),dirs=new Set(['/','/workspace']);
 for(const p of text.keys()){let d=posix.dirname(p);while(!dirs.has(d)){dirs.add(d);d=posix.dirname(d);}}
 const options={allowJs:true,checkJs:false,strict:true,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,experimentalDecorators:true,jsx:ts.JsxEmit.Preserve,noEmit:true,skipLibCheck:true,lib:['lib.es2022.d.ts'],types:[],baseUrl:PREFIX+baseUrl,paths,allowImportingTsExtensions:true,resolveJsonModule:false};
 const host={
  getSourceFile:(name,version)=>{if(!text.has(name))return libFile(name,version);const t=text.get(name),old=reuse?.sources?.get(name);const sf=old&&old.text===t&&old.version===version?old.sf:ts.createSourceFile(name,t,version,true,kindFor(name));sources.set(name,{text:t,version,sf});return sf;},
  getDefaultLibFileName:()=>libDir+'lib.es2022.d.ts',
  writeFile:()=>{},getCurrentDirectory:()=>'/workspace',getCanonicalFileName:f=>f,useCaseSensitiveFileNames:()=>true,getNewLine:()=>'\n',
  fileExists:f=>text.has(f),readFile:f=>text.get(f),directoryExists:d=>dirs.has(d.replace(/\/$/,'')||'/'),getDirectories:()=>[],realpath:p=>p
 };
 libFile(ts.getDefaultLibFilePath({}),ts.ScriptTarget.ES2022);
 const optionsKey=JSON.stringify({baseUrl,paths}),sources=new Map();
 const program=ts.createProgram([...text.keys()].sort(),options,host,reuse?.optionsKey===optionsKey?reuse.program:undefined);
 return {program,checker:program.getTypeChecker(),known:new Set(files.map(f=>f.path)),sources,optionsKey};
}
const repoPath=(ctx,file)=>{const p=file?.fileName;if(!p?.startsWith(PREFIX))return null;const r=p.slice(PREFIX.length);return ctx.known.has(r)?r:null;};
const mods=(n,...kinds)=>!!(ts.canHaveModifiers(n)&&ts.getModifiers(n)?.some(m=>kinds.includes(m.kind)));
// First sentence of a JSDoc/TSDoc summary. Quoted text, code spans, inline
// tags and URLs are removed, and anything secret-looking drops the summary.
// At most 160 characters.
export function sanitizeDoc(text){
 if(typeof text!=='string')return undefined;
 let s=text.replace(/\{@[^}]*\}/g,' ').replace(/`[^`]*`/g,' ').replace(/"[^"]*"|'[^']*'/g,' ').replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi,' ');
 s=s.split(/(?<=[.!?])\s|\n\s*\n/)[0]??'';
 s=s.replace(/[^A-Za-z0-9 ,.;:()-]+/g,' ').replace(/\s+/g,' ').trim();
 if(s.length>160)s=s.slice(0,160).replace(/\s+\S*$/,'');
 if(!/[A-Za-z]{2}/.test(s)||secretWord.test(s)||s.split(' ').some(keyLike))return undefined;
 return s;
}
const ROUTE_DECORATORS=new Set(['Get','Post','Put','Patch','Delete','All','Options','Head','Controller']);
// Route evidence from @Get('path') / @Controller('prefix'): path characters only.
export const safeRoute=r=>typeof r==='string'&&/^[A-Za-z0-9_\/:.-]{1,80}$/.test(r)&&!r.includes('..')&&!secretWord.test(r)&&!keyLike(r);
function meta(n){
 const out={};
 try{for(const d of ts.getJSDocCommentsAndTags(n)){if(!ts.isJSDoc(d))continue;const doc=sanitizeDoc(ts.getTextOfJSDocComment(d.comment));if(doc){out.doc=doc;break;}}}catch{}
 if(ts.canHaveDecorators(n))for(const d of ts.getDecorators(n)??[]){const e=d.expression;if(!ts.isCallExpression(e)||!ts.isIdentifier(e.expression)||!ROUTE_DECORATORS.has(e.expression.text))continue;const a=e.arguments[0];const r=!a?'':ts.isStringLiteral(a)||ts.isNoSubstitutionTemplateLiteral(a)?a.text:null;if(r===null||(r!==''&&!safeRoute(r)))continue;out.route=r;if(e.expression.text!=='Controller')out.httpMethod=e.expression.text.toUpperCase();break;}
 return out;
}
function decoratorNames(n){
 if(!ts.canHaveDecorators(n))return [];
 return (ts.getDecorators(n)??[]).map(d=>{let e=d.expression;if(ts.isCallExpression(e))e=e.expression;if(ts.isPropertyAccessExpression(e))e=e.name;return ts.isIdentifier(e)&&safeName(e.text)?e.text:null;}).filter(Boolean).slice(0,12);
}
// Legacy syntactic `type` kept with its v3 meaning.
const legacyType=n=>{if(!n)return 'inferred';if(ts.isTypeReferenceNode(n)&&ts.isIdentifier(n.typeName)&&safeDeclName(n.typeName.text))return n.typeName.text;if(ts.isArrayTypeNode(n))return 'array';const t=ts.tokenToString(n.kind);return ['string','number','boolean','void','unknown','never','any','object'].includes(t)?t:'structured';};
const wrappers=new Set(['Promise','PromiseLike','Array','ReadonlyArray','Partial','Required','Readonly','Set','ReadonlySet','Observable']);
export function extract(ctx,path){
 const {program,checker}=ctx,sf=program.getSourceFile(PREFIX+path);
 const empty={symbols:[],reexports:[],links:[],api:hash('empty')};
 if(!sf||sf.parseDiagnostics?.length)return empty;
 const links=[],linkKeys=new Set();
 const resolveAlias=s=>{let i=0;while(s&&(s.flags&ts.SymbolFlags.Alias)&&i++<8){try{s=checker.getAliasedSymbol(s);}catch{return null;}}return s;};
 // Owner path of a declaration: top-level Name or Name.member, in a repository file.
 function owner(decl){
  const file=repoPath(ctx,decl.getSourceFile());if(!file)return null;
  let member=null,n=decl;
  while(n.parent&&!ts.isSourceFile(n.parent)){if((ts.isMethodDeclaration(n)||ts.isPropertyDeclaration(n)||ts.isMethodSignature(n)||ts.isPropertySignature(n))&&n.name&&ts.isIdentifier(n.name))member=n.name.text;n=n.parent;}
  if(ts.isVariableStatement(n))n=n.declarationList.declarations[0];
  const top=n.name&&ts.isIdentifier(n.name)?n.name.text:null;
  if(!safeDeclName(top)||(member!==null&&!safeName(member)))return null;
  return {file,symbol:member?top+'.'+member:top};
 }
 const declOf=s=>{s=resolveAlias(s);return s?.valueDeclaration??s?.declarations?.[0];};
 const link=(from,kind,decl)=>{if(!decl||links.length>=200)return;const o=owner(decl);if(!o||(o.file===path&&o.symbol===from))return;const k=[from??'',kind,o.file,o.symbol].join('|');if(linkKeys.has(k))return;linkKeys.add(k);links.push({...(from?{from}:{}),kind,file:o.file,to:o.symbol});};
 // In-repository named types inside a type, unwrapping common wrappers.
 function namedTypes(type,out=[],depth=0){
  if(!type||depth>4||out.length>8)return out;
  if(type.isUnion?.()||type.isIntersection?.()){for(const t of type.types.slice(0,8))namedTypes(t,out,depth+1);return out;}
  const s=type.aliasSymbol??type.getSymbol?.();const d=s&&(s.declarations?.[0]);
  if(d&&repoPath(ctx,d.getSourceFile())&&!wrappers.has(s.name))out.push(d);
  const args=type.aliasTypeArguments??(checker.getTypeArguments&&(type.objectFlags&ts.ObjectFlags.Reference)?checker.getTypeArguments(type):[]);
  for(const a of args??[])namedTypes(a,out,depth+1);
  return out;
 }
 const print=(type,at)=>{try{return sanitizeType(checker.typeToString(type,at,ts.TypeFormatFlags.NoTruncation|ts.TypeFormatFlags.UseAliasDefinitionOutsideCurrentScope));}catch{return undefined;}};
 const typeFile=(type)=>{const d=namedTypes(type)[0];return d?repoPath(ctx,d.getSourceFile()):undefined;};
 const typed=(type,at,from)=>{const typeText=print(type,at),file=typeFile(type);for(const d of namedTypes(type))link(from,'type',d);return {...(typeText?{typeText}:{}),...(file?{typeFile:file}:{})};};
 function params(n,from){
  return (n.parameters??[]).slice(0,12).map(p=>{const name=p.name&&ts.isIdentifier(p.name)&&safeName(p.name.text)?p.name.text:'destructured';let t;try{t=checker.getTypeAtLocation(p);}catch{}return {name,type:legacyType(p.type),optional:!!p.questionToken||!!p.initializer,...(t?typed(t,p,from):{})};});
 }
 function signature(n,from){
  let sig,ret;try{sig=checker.getSignatureFromDeclaration(n);ret=sig&&checker.getReturnTypeOfSignature(sig);}catch{}
  const r=ret?typed(ret,n,from):{};const promise=!!ret&&/^(?:Promise|PromiseLike)$/.test((ret.aliasSymbol??ret.getSymbol?.())?.name??'');
  return {parameters:params(n,from),returns:legacyType(n.type),...(r.typeText?{returnsText:r.typeText}:{}),...(r.typeFile?{returnsFile:r.typeFile}:{}),async:mods(n,ts.SyntaxKind.AsyncKeyword)||promise};
 }
 // Calls and constructions inside a body. `this.dep.method()` resolves through
 // the declared property type, including constructor parameter properties.
 function calls(body,from){
  const visit=n=>{if(links.length>=200)return;
   if(ts.isCallExpression(n)||ts.isNewExpression(n)||ts.isDecorator(n)){const e=ts.isDecorator(n)?null:n.expression;if(e){let s;try{s=checker.getSymbolAtLocation(ts.isPropertyAccessExpression(e)?e.name:e);}catch{}link(from,ts.isNewExpression(n)?'construct':'call',declOf(s));}}
   else if(ts.isTypeReferenceNode(n)){let s;try{s=checker.getSymbolAtLocation(ts.isQualifiedName(n.typeName)?n.typeName.right:n.typeName);}catch{}link(from,'type',declOf(s));}
   ts.forEachChild(n,visit);};
  if(body)visit(body);
 }
 // @Module list entries: identifiers, X.forRoot(...) calls, {provide, useClass}
 // providers (the implementation wins over the token) and identifiers or
 // spreads that name an in-repository const array, expanded (bounded depth).
 const moduleEntries=(expr)=>{const out=[];
  const arrayOf=id=>{let s;try{s=resolveAlias(checker.getSymbolAtLocation(id));}catch{return null;}const d=s?.valueDeclaration;return d&&ts.isVariableDeclaration(d)&&d.initializer&&repoPath(ctx,d.getSourceFile())?(ts.isArrayLiteralExpression(d.initializer)?d.initializer:ts.isAsExpression(d.initializer)&&ts.isArrayLiteralExpression(d.initializer.expression)?d.initializer.expression:null):null;};
  const add=(e,depth=0)=>{if(!e||out.length>=40||depth>3)return;
   if(ts.isIdentifier(e)){const arr=arrayOf(e);if(arr)for(const x of arr.elements)add(x,depth+1);else out.push(e);}
   else if(ts.isCallExpression(e)){let c=e.expression;while(ts.isPropertyAccessExpression(c))c=c.expression;if(ts.isIdentifier(c))out.push(c);}
   else if(ts.isObjectLiteralExpression(e)){const prop=k=>e.properties.find(p=>ts.isPropertyAssignment(p)&&ts.isIdentifier(p.name)&&p.name.text===k&&ts.isIdentifier(p.initializer));const p=prop('useClass')??prop('useExisting')??prop('provide');if(p)out.push(p.initializer);}
   else if(ts.isSpreadElement(e))add(e.expression,depth);};
  if(expr&&ts.isArrayLiteralExpression(expr))for(const e of expr.elements)add(e);return out;};
 function nestModule(n,name){
  for(const d of ts.getDecorators(n)??[]){const e=d.expression;if(!ts.isCallExpression(e)||!ts.isIdentifier(e.expression)||e.expression.text!=='Module')continue;const arg=e.arguments[0];if(!arg||!ts.isObjectLiteralExpression(arg))return undefined;
   const m={providers:[],imports:[],controllers:[],exports:[]},sources={};
   for(const p of arg.properties){if(!ts.isPropertyAssignment(p)||!ts.isIdentifier(p.name)||!(p.name.text in m))continue;
    for(const id of moduleEntries(p.initializer)){if(!safeDeclName(id.text)||m[p.name.text].includes(id.text))continue;m[p.name.text].push(id.text);let s;try{s=checker.getSymbolAtLocation(id);}catch{}const decl=declOf(s),o=decl&&owner(decl);if(o){sources[id.text]=o.file;link(name,p.name.text==='imports'?'module-import':p.name.text==='controllers'?'module-controller':p.name.text==='exports'?'module-export':'module-provider',decl);}}}
   return {...m,sources};}
  return undefined;
 }
 const visibility=n=>mods(n,ts.SyntaxKind.PrivateKeyword)?'private':mods(n,ts.SyntaxKind.ProtectedKeyword)?'protected':'public';
 const hidden=n=>mods(n,ts.SyntaxKind.PrivateKeyword,ts.SyntaxKind.ProtectedKeyword)||(n.name&&ts.isPrivateIdentifier(n.name));
 function classSymbol(n,name){
  const methods=[],fields=[],decorators=decoratorNames(n);let constructorParams;
  for(const m of n.members){
   if(ts.isConstructorDeclaration(m)&&m.body!==undefined||ts.isConstructorDeclaration(m)&&!constructorParams){
    constructorParams=m.parameters.slice(0,20).map(p=>{const pname=p.name&&ts.isIdentifier(p.name)&&safeName(p.name.text)?p.name.text:'destructured';let t;try{t=checker.getTypeAtLocation(p);}catch{}
     const prop=mods(p,ts.SyntaxKind.PrivateKeyword,ts.SyntaxKind.ProtectedKeyword,ts.SyntaxKind.PublicKeyword,ts.SyntaxKind.ReadonlyKeyword);
     const dec=decoratorNames(p);let inject;for(const d of ts.getDecorators(p)??[]){const e=d.expression;if(ts.isCallExpression(e)&&ts.isIdentifier(e.expression)&&/^Inject/.test(e.expression.text)&&e.arguments[0]&&ts.isIdentifier(e.arguments[0])&&safeName(e.arguments[0].text)){inject=e.arguments[0].text;let s;try{s=checker.getSymbolAtLocation(e.arguments[0]);}catch{}link(name,'inject',declOf(s));}}
     if(t)for(const d of namedTypes(t))link(name,'inject',d);
     return {name:pname,type:legacyType(p.type),optional:!!p.questionToken||!!p.initializer||dec.includes('Optional'),...(t?typed(t,p,name):{}),...(prop?{property:visibility(p),readonly:mods(p,ts.SyntaxKind.ReadonlyKeyword)}:{}),...(dec.length?{decorators:dec}:{}),...(inject?{inject}:{})};});
    calls(m.body,name);continue;
   }
   if(hidden(m)||mods(m,ts.SyntaxKind.StaticKeyword)&&!ts.isMethodDeclaration(m))continue;
   const mname=m.name&&ts.isIdentifier(m.name)&&safeName(m.name.text)?m.name.text:null;if(!mname)continue;
   if(ts.isMethodDeclaration(m)&&methods.length<40){const dec=decoratorNames(m);methods.push({name:mname,...signature(m,name+'.'+mname),...meta(m),...(mods(m,ts.SyntaxKind.StaticKeyword)?{static:true}:{}),...(dec.length?{decorators:dec}:{})});calls(m.body,name+'.'+mname);}
   else if(ts.isPropertyDeclaration(m)&&fields.length<40){let t;try{t=checker.getTypeAtLocation(m);}catch{}const dec=decoratorNames(m);fields.push({name:mname,type:legacyType(m.type),optional:!!m.questionToken,...(t?typed(t,m,name):{}),...(dec.length?{decorators:dec}:{})});if(m.initializer)calls(m.initializer,name+'.'+mname);}
  }
  for(const h of n.heritageClauses??[])for(const t of h.types){let s;try{s=checker.getSymbolAtLocation(t.expression);}catch{}link(name,h.token===ts.SyntaxKind.ExtendsKeyword?'extends':'implements',declOf(s));}
  const module=nestModule(n,name);
  return {name,kind:'class',methods,fields,...(decorators.length?{decorators}:{}),...(constructorParams?{constructorParams}:{}),...(module?{module}:{}),...(mods(n,ts.SyntaxKind.AbstractKeyword)?{abstract:true}:{})};
 }
 function typeSymbol(n,name){
  let props=[];try{props=checker.getPropertiesOfType(checker.getTypeAtLocation(n.name));}catch{}
  const fields=[];
  for(const p of props){if(fields.length>=40)break;if(!safeName(p.name))continue;const d=p.valueDeclaration??p.declarations?.[0];let t;try{t=checker.getTypeOfSymbolAtLocation(p,n);}catch{}fields.push({name:p.name,type:legacyType(d&&(ts.isPropertySignature(d)||ts.isPropertyDeclaration(d))?d.type:undefined),optional:!!(p.flags&ts.SymbolFlags.Optional),...(t?typed(t,n,name):{})});}
  for(const h of n.heritageClauses??[])for(const t of h.types){let s;try{s=checker.getSymbolAtLocation(t.expression);}catch{}link(name,'extends',declOf(s));}
  if(ts.isTypeAliasDeclaration(n))calls(n.type,name);
  let text;if(ts.isTypeAliasDeclaration(n)&&!ts.isTypeLiteralNode(n.type)){try{text=sanitizeType(checker.typeToString(checker.getTypeAtLocation(n.name),undefined,ts.TypeFormatFlags.NoTruncation|ts.TypeFormatFlags.InTypeAlias));}catch{}}
  return {name,kind:'type',fields,...(text?{typeText:text}:{})};
 }
 const symbols=[],reexports=[];
 let moduleSymbol;try{moduleSymbol=checker.getSymbolAtLocation(sf);}catch{}
 const exportsList=moduleSymbol?checker.getExportsOfModule(moduleSymbol):[];
 const seen=new Set();
 for(const ex of [...exportsList].sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
  if(symbols.length>=100)break;
  const exportName=ex.name==='default'?null:ex.name;
  const target=resolveAlias(ex),decl=target?.valueDeclaration??target?.declarations?.[0];
  if(!decl)continue;
  const declFile=repoPath(ctx,decl.getSourceFile());
  const name=decl.name&&ts.isIdentifier(decl.name)?decl.name.text:null;
  const js=/\.[cm]?jsx?$/.test(path);
  const typeLevel=ts.isClassDeclaration(decl)||ts.isInterfaceDeclaration(decl)||ts.isTypeAliasDeclaration(decl)||ts.isEnumDeclaration(decl)||ts.isJSDocTypedefTag(decl),ok=typeLevel?safeDeclName:safeName;
  if(!ok(name)||(exportName!==null&&!ok(exportName)))continue;
  if(declFile!==path){if(declFile&&reexports.length<100){reexports.push({name:exportName??'default',file:declFile,symbol:name});link(null,'reexport',decl);}continue;}
  if(seen.has(decl))continue;seen.add(decl);
  const extra={...meta(decl),...(exportName===null?{default:true}:exportName!==name?{exportedAs:exportName}:{})};
  if(ts.isClassDeclaration(decl))symbols.push({...classSymbol(decl,name),...extra});
  else if(ts.isFunctionDeclaration(decl)){symbols.push({name,kind:'function',...signature(decl,name),...extra});calls(decl.body,name);}
  else if(ts.isInterfaceDeclaration(decl)||ts.isTypeAliasDeclaration(decl)||ts.isJSDocTypedefTag(decl))symbols.push({...typeSymbol(decl,name),...extra});
  else if(ts.isEnumDeclaration(decl))symbols.push({name,kind:'enum',members:decl.members.map(m=>ts.isIdentifier(m.name)?m.name.text:null).filter(safeName).slice(0,40),...extra});
  else if(ts.isVariableDeclaration(decl)&&decl.initializer&&(ts.isArrowFunction(decl.initializer)||ts.isFunctionExpression(decl.initializer))){symbols.push({name,kind:'function',...signature(decl.initializer,name),...extra});calls(decl.initializer.body,name);}
  else if(js&&ts.isVariableDeclaration(decl)&&decl.initializer&&ts.isObjectLiteralExpression(decl.initializer)){symbols.push({...typeSymbol(decl,name),...extra});for(const prop of decl.initializer.properties)if(ts.isMethodDeclaration(prop))calls(prop.body,name);}
 }
 // Module-level code (router registrations, job wiring, non-exported helpers)
 // calls into the repository too. Those edges belong to the file node.
 for(const st of sf.statements){
  if(ts.isExpressionStatement(st))calls(st,null);
  else if(ts.isFunctionDeclaration(st)&&!mods(st,ts.SyntaxKind.ExportKeyword))calls(st.body,null);
  else if(ts.isVariableStatement(st)&&!mods(st,ts.SyntaxKind.ExportKeyword))for(const d of st.declarationList.declarations)if(d.initializer)calls(d.initializer,null);
 }
 // API signature: what dependents can observe. Declarations as indexed, plus
 // the full printed type of exported values (hashed, never stored).
 const values=[];for(const ex of exportsList){const t=resolveAlias(ex),d=t?.valueDeclaration;if(!d||!(ts.isVariableDeclaration(d)||ts.isEnumDeclaration(d)||ts.isEnumMember(d)))continue;try{values.push(ex.name+':'+checker.typeToString(checker.getTypeOfSymbolAtLocation(t,d),undefined,ts.TypeFormatFlags.NoTruncation|ts.TypeFormatFlags.InTypeAlias));}catch{values.push(ex.name+':?');}}
 return {symbols,reexports,links,api:hash({symbols,reexports,values:values.sort(),exports:exportsList.map(e=>e.name).sort()})};
}
