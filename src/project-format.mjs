import { createRequire } from 'node:module';
import { realpath, stat } from 'node:fs/promises';
import { resolve, relative, isAbsolute, sep, dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { invariant, NexusError, hash } from './util.mjs';

function contained(root,path){const rel=relative(root,path);return !isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep);}
async function outputDirectory(path){
 const suffix=[];
 for(;;){
  try{
   const info=await stat(path);
   invariant(info.isDirectory(),'E2910','Formatting output must be a directory');
   const anchor=await realpath(path);
   return {anchor,output:join(anchor,...suffix.reverse())};
  }catch(e){if(e.code!=='ENOENT'&&e.code!=='ENOTDIR')throw e;}
  const next=dirname(path);if(next===path)throw new NexusError('E2910','Formatting directory not found');
  suffix.push(basename(path));path=next;
 }
}
async function localPrettier(root,out){
 const lexicalRoot=resolve(root),lexicalOut=resolve(out),base=await realpath(root);
 const {anchor,output}=await outputDirectory(lexicalOut);
 // Windows 8.3 names, directory junctions and canonical output paths can
 // refer to the same project. Check lexical scope and real ancestor scope
 // separately, then give the worker a canonical target (including missing suffix).
 invariant((contained(lexicalRoot,lexicalOut)||contained(base,lexicalOut))&&contained(base,anchor)&&contained(base,output),'E2910','Formatting requires output within the project');
 const require=createRequire(join(anchor,'package.json'));
 let resolved;
 try{resolved=await realpath(require.resolve('prettier'));}catch(e){if(e.code==='MODULE_NOT_FOUND')return null;throw e;}
 if(!contained(base,resolved))return null;
 return {local:resolved,root:base,out:output};
}
function worker(payload){
 return new Promise((resolve,reject)=>{
  const p=spawn(process.execPath,[fileURLToPath(new URL('./prettier-worker.mjs',import.meta.url))],{cwd:payload.root,stdio:['pipe','pipe','pipe'],windowsHide:true,shell:false});
  let out='',settled=false;
  const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);error?reject(error):resolve(value);};
  const fail=()=>new NexusError('E2910','Project-local Prettier failed or timed out. Check its configuration, or disable formatting and retry.');
  const timer=setTimeout(()=>{p.kill();finish(fail());},30000);
  p.stdout.setEncoding('utf8');p.stdout.on('data',s=>{out+=s;if(out.length>16*1024*1024){p.kill();finish(fail());}});
  p.stderr.resume();p.stdin.on('error',()=>{});p.on('error',()=>finish(fail()));p.on('close',code=>{if(code!==0)return finish(fail());try{finish(null,JSON.parse(out));}catch{finish(fail());}});
  p.stdin.end(JSON.stringify(payload));
 });
}
function annotate(code,mappings,key){
 const groups=new Map();mappings.forEach((m,i)=>{const line=m[key];const indexes=groups.get(line)||[];indexes.push(i);groups.set(line,indexes);});
 return code.split('\n').flatMap((line,i)=>groups.has(i+1)?['// A8N_MAP_'+groups.get(i+1).join('_'),line]:[line]).join('\n');
}
function stripMarkers(code,mappings,key){
 const lines=[],pending=[],seen=new Set();
 for(const line of code.split('\n')){
  const match=line.match(/^\s*\/\/ A8N_MAP_([0-9_]+)\s*$/);
  if(match){for(const raw of match[1].split('_')){const i=Number(raw);invariant(mappings[i]&&!seen.has(i),'E2910','Formatter did not preserve source map');seen.add(i);pending.push(i);}continue;}
  if(line.trim()&&pending.length){for(const i of pending)mappings[i][key]=lines.length+1;pending.length=0;}
  lines.push(line);
 }
 invariant(!pending.length&&seen.size===mappings.length,'E2910','Formatter did not preserve source map');
 return lines.join('\n');
}
export async function formatArtifacts(files,manifest,{mode='none',root=process.cwd(),out}){
 invariant(['none','auto','prettier'].includes(mode),'E2910','Unknown format mode');
 if(mode==='none')return;
 const location=await localPrettier(root,out);
 if(!location){invariant(mode==='auto','E2910','Install Prettier locally in this project first');return;}
 const prepared={...files};const mappings=manifest.sourceMap.map(m=>({...m}));
 for(const [name,key] of [['workflow.ts','tsLine'],['workflow.mjs','jsLine']])prepared[name]=annotate(prepared[name],mappings,key);
 const result=await worker({...location,files:prepared});
 invariant(result&&typeof result.version==='string'&&Object.keys(files).every(name=>typeof result.files?.[name]==='string'),'E2910','Invalid formatter output');
 for(const [name,key] of [['workflow.ts','tsLine'],['workflow.mjs','jsLine']])result.files[name]=stripMarkers(result.files[name],mappings,key);
 for(const name of Object.keys(files)){files[name]=result.files[name];manifest.artifacts[name]=hash(files[name]);}
 manifest.sourceMap=mappings;manifest.formatter={name:'prettier',version:result.version};
}
