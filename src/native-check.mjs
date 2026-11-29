// Type-checked binding for native integration plans. Original implementation.
// Signatures, assignability and Promise unwrapping come from the TypeScript
// TypeChecker of the user's own tsconfig. The index is never trusted for types.
import ts from 'typescript';
import { readFileSync } from 'node:fs';
import { resolve, relative, sep } from 'node:path';
import { invariant } from './util.mjs';

// Overlay keys: win32 paths are case-insensitive and TS hosts pass '/' separators.
export const norm=p=>process.platform==='win32'?resolve(p).toLowerCase():resolve(p);
const rel=(root,p)=>relative(root,p).split(sep).join('/');
// Type text is checker output for declarations, never source bodies. Bounded and printable only.
const text=s=>{s=String(s).replace(/[^\x20-\x7e]/g,'?');return s.length>160?s.slice(0,157)+'...':s;};

export function loadConfig(root){
 const config=ts.findConfigFile(root,ts.sys.fileExists,'tsconfig.json');
 // ts returns forward slashes on Windows; compare normalized paths.
 invariant(config&&resolve(config)===resolve(root,'tsconfig.json'),'E2940','A root TypeScript configuration is required for verified native integration');
 const configText=readFileSync(resolve(root,'tsconfig.json'),'utf8');
 const loaded=ts.readConfigFile(config,ts.sys.readFile);
 invariant(!loaded.error,'E2940','Cannot read TypeScript configuration');
 const parsed=ts.parseJsonConfigFileContent(loaded.config,ts.sys,root,undefined,config);
 invariant(!parsed.errors.length,'E2940','Invalid TypeScript project configuration');
 return {configText,fileNames:parsed.fileNames,options:{...parsed.options,noEmit:true,incremental:false,composite:false,tsBuildInfoFile:undefined}};
}

// overlays: Map<absolute path, text|null>. null hides a file (used for rollback checks).
export function createProject(root,overlays=new Map(),{config=loadConfig(root),oldProgram}={}){
 const {options}=config,o=new Map([...overlays].map(([k,v])=>[norm(k),v]));
 const host=ts.createCompilerHost(options),original=host.getSourceFile.bind(host),exists=host.fileExists.bind(host),read=host.readFile.bind(host);
 host.fileExists=p=>o.has(norm(p))?o.get(norm(p))!==null:exists(p);
 host.readFile=p=>o.has(norm(p))?o.get(norm(p))??undefined:read(p);
 host.getSourceFile=(p,lang,...args)=>{const k=norm(p);if(o.has(k)){const t=o.get(k);return t===null?undefined:ts.createSourceFile(p,t,lang??options.target??ts.ScriptTarget.Latest,true);}return original(p,lang,...args);};
 const listed=new Map([...config.fileNames,...[...overlays].filter(([,v])=>v!==null).map(([k])=>k)].map(f=>[norm(f),resolve(f)]));
 const roots=[...listed].filter(([k])=>o.get(k)!==null).map(([,f])=>f);
 return ts.createProgram({rootNames:roots,options,host,oldProgram});
}

export function projectDiagnostics(program,root){
 const errors=ts.getPreEmitDiagnostics(program).filter(d=>d.category===ts.DiagnosticCategory.Error);
 // Fail closed if any project diagnostics exist. Never send diagnostic source text to an AI.
 return {passed:errors.length===0,errors:errors.slice(0,30).map(d=>({code:d.code,file:d.file?rel(root,d.file.fileName):null,line:d.file&&d.start!==undefined?d.file.getLineAndCharacterOfPosition(d.start).line+1:null})),total:errors.length};
}

export function exportedSymbol(program,root,file){
 const checker=program.getTypeChecker(),sf=program.getSourceFile(resolve(root,file));
 if(!sf||sf.isDeclarationFile)return {missing:'UNRESOLVED_FILE'};
 const mod=checker.getSymbolAtLocation(sf);
 return {sf,exports:mod?checker.getExportsOfModule(mod):[]};
}
function resolveExport(program,root,ref){
 const {missing,exports}=exportedSymbol(program,root,ref.file);if(missing)return {missing};
 let s=exports.find(e=>e.name===ref.symbol);if(!s)return {missing:'NOT_EXPORTED'};
 if(s.flags&ts.SymbolFlags.Alias)s=program.getTypeChecker().getAliasedSymbol(s);
 return {symbol:s};
}
const thenable=(checker,t)=>{const a=checker.getAwaitedType(t);return {awaited:a??t,thenable:!!a&&a!==t};};
const hidden=d=>!!d&&(ts.getCombinedModifierFlags(d)&(ts.ModifierFlags.Private|ts.ModifierFlags.Protected))!==0||(d?.name&&ts.isPrivateIdentifier(d.name));

// Normalized plan (see native-plan.mjs). Returns structured diagnostics without source text,
// plus checker facts used by emitters (thenable calls, return types, module classes).
export function bindPlan(program,root,plan){
 const checker=program.getTypeChecker(),diagnostics=[],show=t=>text(checker.typeToString(t,undefined,ts.TypeFormatFlags.NoTruncation));
 const diag=(code,extra={})=>{diagnostics.push({code,...extra});return null;};
 const facts={services:new Map(),steps:new Map(),scope:new Map()},failed=new Set();
 const typeRef=(ref,role)=>{const r=resolveExport(program,root,ref);if(r.missing)return diag(r.missing,{role,symbol:ref.symbol,file:ref.file});
  if(!(r.symbol.flags&(ts.SymbolFlags.Interface|ts.SymbolFlags.TypeAlias|ts.SymbolFlags.Class|ts.SymbolFlags.Enum)))return diag('NOT_A_TYPE',{role,symbol:ref.symbol});
  return checker.getDeclaredTypeOfSymbol(r.symbol);};
 const input=typeRef(plan.input,'input');if(input)facts.scope.set('input',{type:input});
 const output=plan.output?typeRef(plan.output,'output'):undefined;
 for(const s of plan.services){
  const r=resolveExport(program,root,s);if(r.missing){diag(r.missing,{role:'service',service:s.name,symbol:s.symbol,file:s.file});continue;}
  if(!(r.symbol.flags&ts.SymbolFlags.Class)){diag('NOT_A_CLASS',{service:s.name,symbol:s.symbol});continue;}
  facts.services.set(s.name,{symbol:r.symbol,instance:checker.getDeclaredTypeOfSymbol(r.symbol)});
 }
 const valueOf=(arg,where)=>{
  if('literal' in arg){const v=arg.literal;return typeof v==='string'?checker.getStringLiteralType(v):typeof v==='number'?checker.getNumberLiteralType(v):v?checker.getTrueType():checker.getFalseType();}
  const base=facts.scope.get(arg.ref);if(!base&&failed.has(arg.ref))return null;if(!base)return diag(facts.steps.has(arg.ref)?'OUT_OF_SCOPE':'UNKNOWN_REFERENCE',{...where,ref:arg.ref});
  let t=base.type;
  for(const [i,seg] of arg.path.entries()){
   if(checker.getNonNullableType(t)!==t)return diag('OPTIONAL_PATH',{...where,ref:arg.ref,field:arg.path.slice(0,i).join('.'),actual:show(t)});
   const p=checker.getPropertyOfType(t,seg);
   if(!p||hidden(p.valueDeclaration))return diag('UNKNOWN_FIELD',{...where,ref:arg.ref,field:arg.path.slice(0,i+1).join('.'),actual:show(t)});
   t=checker.getTypeOfSymbol(p);
  }
  return t;
 };
 const mismatch=(code,actual,expected,where)=>diag(checker.isTypeAssignableTo(checker.getNonNullableType(actual),expected)&&checker.getNonNullableType(actual)!==actual?'OPTIONAL_MISMATCH':code,{...where,expected:show(expected),actual:show(actual)});
 const call=(step,scope)=>{
  const service=facts.services.get(step.service),where={step:step.id};
  failed.add(step.id);
  if(!service)return diag(plan.services.some(s=>s.name===step.service)?'UNRESOLVED_SERVICE':'UNKNOWN_SERVICE',where);
  const p=checker.getPropertyOfType(service.instance,step.method),d=p?.valueDeclaration;
  if(!p)return diag('UNKNOWN_METHOD',{...where,method:step.method});
  if(hidden(d))return diag('PRIVATE_METHOD',{...where,method:step.method});
  if(!d||!ts.isMethodDeclaration(d)||(ts.getCombinedModifierFlags(d)&ts.ModifierFlags.Static))return diag('NOT_A_METHOD',{...where,method:step.method});
  const sigs=checker.getSignaturesOfType(checker.getTypeOfSymbol(p),ts.SignatureKind.Call);
  if(sigs.length!==1)return diag('OVERLOADED_METHOD',{...where,method:step.method,count:sigs.length});
  const sig=sigs[0];if(sig.typeParameters?.length)return diag('GENERIC_METHOD',{...where,method:step.method});
  const params=sig.getParameters(),decls=params.map(x=>x.valueDeclaration);
  if(decls.some(x=>!x||!ts.isParameter(x)||x.dotDotDotToken))return diag('REST_PARAMETER',{...where,method:step.method});
  const required=decls.filter(x=>!checker.isOptionalParameter(x)).length;
  if(step.args.length<required||step.args.length>params.length)return diag(step.args.length<required?'TOO_FEW_ARGUMENTS':'TOO_MANY_ARGUMENTS',{...where,method:step.method,expected:required===params.length?String(required):required+'-'+params.length,actual:String(step.args.length)});
  let ok=true;
  step.args.forEach((a,i)=>{const at={...where,param:i};const t=valueOf(a,at);if(!t){ok=false;return;}const pt=checker.getTypeOfSymbol(params[i]);if(!checker.isTypeAssignableTo(t,pt)){ok=false;mismatch('TYPE_MISMATCH',t,pt,at);}});
  const r=thenable(checker,checker.getReturnTypeOfSignature(sig));
  failed.delete(step.id);
  facts.steps.set(step.id,{thenable:r.thenable,type:r.awaited,returns:show(r.awaited)});
  scope.set(step.id,{type:r.awaited});
  return ok;
 };
 const condition=(step,when)=>{
  const where={step:step.id},l=valueOf(when.left,{...where,param:'left'});if(!l)return;
  if(when.op==='truthy'||when.op==='falsy'){if(!checker.isTypeAssignableTo(l,checker.getBooleanType()))mismatch('CONDITION_NOT_BOOLEAN',l,checker.getBooleanType(),{...where,param:'left'});return;}
  const r=valueOf(when.right,{...where,param:'right'});if(!r)return;
  if(['<','<=','>','>='].includes(when.op)){for(const [t,param] of [[l,'left'],[r,'right']])if(!checker.isTypeAssignableTo(t,checker.getNumberType()))mismatch('CONDITION_NOT_NUMBER',t,checker.getNumberType(),{...where,param});return;}
  if(!checker.isTypeAssignableTo(l,r)&&!checker.isTypeAssignableTo(r,l))diag('CONDITION_INCOMPARABLE',{...where,expected:show(l),actual:show(r)});
 };
 for(const step of plan.steps){
  if(step.when){condition(step,step.when);for(const branch of [step.then,step.else??[]]){const scope=facts.scope,local=new Map(scope);facts.scope=local;for(const s of branch)call(s,local);facts.scope=scope;}}
  else call(step,facts.scope);
 }
 const returned=valueOf(plan.returns,{step:'returns'});
 if(returned&&output&&!checker.isTypeAssignableTo(returned,output))mismatch('RETURN_MISMATCH',returned,output,{step:'returns'});
 if(returned)facts.returns=show(returned);
 return {diagnostics,facts,checker};
}
