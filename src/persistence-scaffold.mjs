// Reviewable, deterministic installation of local persistence. The request
// selects an indexed source anchor, not a free-form output path or code string.
import {realpath,readFile} from 'node:fs/promises';
import {resolve,posix} from 'node:path';
import {keys,invariant,hash} from './util.mjs';
import {indexProject} from './project-index.mjs';
import {emitLocalPersistence} from './local-persistence.mjs';
import {emitReactLocalRecords} from './react-local-records.mjs';
import {emitFrontendLocalRecords} from './frontend-local-records.mjs';
import {normalizeLegacyRecordReader,emitLegacyRecordReader} from './legacy-record-reader.mjs';
import {normalizeHistoryWiring,rewriteReactHistory,emitReactHistory} from './react-history-wiring.mjs';
import {detectTechnologies} from './repo-target.mjs';
import {loadConfig,createProject,projectDiagnostics} from './native-check.mjs';
import {safeTarget,unifiedDiff,writePatch,withNativeLock,pendingPatches} from './native-patch.mjs';

function normalize(request){
  keys(request,['version','kind','anchor','language','namespace','collection','binding','legacy','wiring'],'persistence scaffold');
  invariant(request.version===1&&request.kind==='indexeddb','E2941','Select browser-local IndexedDB explicitly; no hosted database is configured');
  invariant(typeof request.anchor==='string'&&request.anchor.length<=240&&/^[A-Za-z0-9_@./() -]+\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(request.anchor)&&!request.anchor.split('/').some(s=>!s||s.startsWith('.')),'E2945','Choose an indexed project source file');
  invariant(request.language===(/\.(?:ts|tsx)$/.test(request.anchor)?'typescript':'javascript'),'E2941','Scaffold language must match the source anchor');
  invariant(request.binding===undefined||['react','vue','svelte'].includes(request.binding),'E2941','Unsupported persistence binding');
  const {version,kind,anchor,language,namespace,collection,binding}=request;
  const legacy=request.legacy===undefined?undefined:normalizeLegacyRecordReader(request.legacy);
  invariant(!legacy||(language==='typescript'&&binding==='react'),'E2941','Legacy scalar reader currently requires a TypeScript React binding');
  const wiring=request.wiring===undefined?undefined:normalizeHistoryWiring(request.wiring);
  invariant(!wiring||(legacy&&anchor.endsWith('.tsx')&&wiring.undoKey!==legacy.key),'E2941','History wiring requires an explicit TypeScript React legacy record and undo key');
  return {version,kind,anchor,language,namespace,collection,...(binding?{binding}:{}),...(legacy?{legacy}:{}),...(wiring?{wiring}:{})};
}

async function inspect(root,request,{signal}={}){
  signal?.throwIfAborted();
  const plan=normalize(request);
  const emitted=emitLocalPersistence({language:plan.language,namespace:plan.namespace,collection:plan.collection});
  const index=await indexProject(root);
  invariant(index.scope==='git','E2945','Scaffold placement requires a Git project index; open an existing Git repository');
  const anchor=index.files.find(f=>f.path===plan.anchor);
  invariant(anchor,'E2945','Source anchor is unavailable in the project index');
  const anchorPath=await safeTarget(root,plan.anchor,{exists:true});
  invariant(hash(await readFile(anchorPath,'utf8'))===anchor.hash,'E2943','Source anchor changed during preview; retry');
  const stem=posix.join(posix.dirname(plan.anchor),'a8n-'+plan.collection+'-store');
  const generated=plan.language==='typescript'?[[stem+'.ts',emitted.code]]:[[stem+'.mjs',emitted.code],[stem+'.d.mts',emitted.declaration]];
  if(plan.binding){
    invariant((await detectTechnologies(root)).technologies.includes(plan.binding),'E2941','Selected frontend must be detected before proposing a persistence binding');
    const options={language:plan.language,collection:plan.collection};
    const hook=plan.binding==='react'?emitReactLocalRecords(options):emitFrontendLocalRecords({...options,framework:plan.binding});
    const hookStem=posix.join(posix.dirname(plan.anchor),'a8n-'+plan.collection+'-'+plan.binding);
    generated.push(...(plan.language==='typescript'?[[hookStem+'.ts',hook.code]]:[[hookStem+'.mjs',hook.code],[hookStem+'.d.mts',hook.declaration]]));
  }
  const config=loadConfig(root,{javascript:plan.language==='javascript',files:index.files.map(f=>f.path)});
  let modification;
  if(plan.legacy){
    const record=index.files.find(f=>f.path===plan.legacy.file);
    invariant(record,'E2945','Legacy record file is unavailable in the project index');
    const recordPath=await safeTarget(root,plan.legacy.file,{exists:true});
    invariant(hash(await readFile(recordPath,'utf8'))===record.hash,'E2943','Legacy record file changed during preview; retry');
    const path=posix.join(posix.dirname(plan.anchor),'a8n-'+plan.collection+'-legacy.ts');
    const program=createProject(root,new Map(),{config});
    const reader=emitLegacyRecordReader(program,recordPath,resolve(root,path),plan.legacy);
    generated.push([path,reader.code]);
    if(plan.wiring){
      const history=posix.join(posix.dirname(plan.anchor),'a8n-'+plan.collection+'-history.ts');
      const {before,after}=rewriteReactHistory(program,anchorPath,recordPath,plan.legacy,plan.wiring,resolve(root,history));
      invariant(hash(before)===anchor.hash,'E2943','Component changed during preview');
      modification={path:plan.anchor,status:'modified',role:'application',before,after,hash:{before:hash(before),after:hash(after)},diff:unifiedDiff(plan.anchor,before,after)};
      generated.push([history,emitReactHistory(plan.collection,plan.wiring.undoKey)]);
    }
  }
  const files=[];
  for(const [path,after] of generated){
    await safeTarget(root,path,{exists:false});
    files.push({path,status:'new',role:'persistence',after,hash:{after:hash(after)},diff:unifiedDiff(path,null,after)});
  }
  if(modification)files.push(modification);
  const interrupted=(await pendingPatches(root)).find(p=>p.files.some(f=>files.some(x=>x.path===f.path)));
  invariant(!interrupted,'E2943','An interrupted apply touches this scaffold; recover it with rollback first');
  const overlays=new Map(files.map(f=>[resolve(root,f.path),f.after]));
  const verification=projectDiagnostics(createProject(root,overlays,{config}),root);
  const revision=hash({root,plan,semantics:emitted.semantics,files:files.map(f=>[f.path,f.hash.after]),config:config.configText,index:index.files.map(f=>[f.path,f.hash]).sort((a,b)=>a[0].localeCompare(b[0]))});
  signal?.throwIfAborted();
  return {plan,semantics:emitted.semantics,files,verification,revision,review:['Browser-local persistence only; no remote database or synchronization','Creates new files beside the indexed source anchor',...(plan.binding?['Includes a '+plan.binding+' binding with commit-before-render state and explicit recovery']:[]),...(plan.legacy?['Includes a typed, read-only legacy localStorage reader; invalid snapshots fail closed and original storage is retained']:[]),...(plan.wiring?['Replaces verified React localStorage call sites; record and undo snapshots commit together. Original legacy keys remain unchanged. Requires runtime verification before use.']:['Application call sites and existing data migration are not changed'])]};
}

export async function previewPersistenceScaffold(root,request,options={}){
  return inspect(await realpath(root),request,options);
}

export async function applyPersistenceScaffold(root,request,revision,{signal,onWritten,onStage}={}){
  invariant(typeof revision==='string'&&/^[a-f0-9]{64}$/.test(revision),'E2943','A reviewed scaffold revision is required');
  root=await realpath(root);
  return withNativeLock(root,async()=>{
    const preview=await inspect(root,request,{signal});
    invariant(preview.revision===revision,'E2943','Scaffold or project changed since review; preview again');
    invariant(preview.verification.passed,'E2941','Scaffold preview did not pass project verification');
    signal?.throwIfAborted();
    const result=await writePatch(root,revision,preview.files,{
      onWritten,onStage,
      verify:async()=>{
        signal?.throwIfAborted();
        // Check the actual files after the transaction, including generated files
        // outside a tsconfig include glob. Never verify only the in-memory preview.
        const index=await indexProject(root);
        const config=loadConfig(root,{javascript:request.language==='javascript',files:index.files.map(f=>f.path)});
        const roots=new Set([...config.fileNames,...preview.files.map(f=>resolve(root,f.path))]);
        for(const f of preview.files){
          await safeTarget(root,f.path,{exists:true});
          invariant(hash(await readFile(resolve(root,f.path),'utf8'))===f.hash.after,'E2943','Scaffold output changed during apply');
        }
        const verification=projectDiagnostics(createProject(root,new Map(),{config:{...config,fileNames:[...roots]}}),root);
        signal?.throwIfAborted();
        return verification;
      }
    });
    return {revision,files:preview.files.map(f=>({path:f.path,status:f.status,hash:f.hash})),semantics:preview.semantics,backup:result.backup,verification:result.verification};
  });
}
