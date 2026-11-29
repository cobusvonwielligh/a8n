import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, cp, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';
import { defaultTarget, promptTargetIntent, resolvePromptTarget } from '../src/repo-target.mjs';
import { adapterFrameworks } from '../src/framework-target.mjs';
import { Workspace } from '../src/workspace.mjs';
import { buildFile } from '../src/project.mjs';
const detected={technologies:['next','react','typescript'],language:'typescript',moduleSystem:'esm'};
const example=fileURLToPath(new URL('../examples/discount/workflow.json',import.meta.url));
const cli=fileURLToPath(new URL('../bin/a8nexus.mjs',import.meta.url));
const tsc=fileURLToPath(new URL('../node_modules/typescript/bin/tsc',import.meta.url));
for(const [name,framework] of [['React','react'],['Vue.js','vue'],['Svelte','svelte'],['Express.js','express'],['Fastify','fastify'],['Next.js','next'],['Hono','hono']]){
 test('explicit '+name+' overrides repository defaults',()=>{
  for(const lang of ['JavaScript','TypeScript']){
   const target=resolvePromptTarget(defaultTarget(),detected,['Create order logic in the context of '+name+' using '+lang]);
   assert.equal(target.adapter,framework);assert.equal(target.language,lang.toLowerCase());
  }
 });
}
test('prompt parser handles revision, ambiguity, negation and unsupported frameworks',()=>{
 assert.deepEqual(promptTargetIntent('React to an incoming order and notify the owner'),{adapter:undefined,language:undefined});
 assert.equal(promptTargetIntent('not for React; build for Vue').adapter,'vue');
 assert.equal(promptTargetIntent('Generate in the context of react.').adapter,'react');
 assert.equal(promptTargetIntent('Generate for React.js.').adapter,'react');
 assert.equal(promptTargetIntent('Write in TypeScript.').language,'typescript');
 assert.throws(()=>promptTargetIntent('Build for React and for Vue'),{code:'E2820'});
 assert.throws(()=>promptTargetIntent('Build for React and Vue'),{code:'E2820'});
 assert.throws(()=>promptTargetIntent('Generate in JavaScript or TypeScript'),{code:'E2820'});
 assert.throws(()=>promptTargetIntent('Generate in JavaScript and in TypeScript'),{code:'E2820'});
 assert.throws(()=>promptTargetIntent('Build in TSX'),{code:'E2820'});
 assert.throws(()=>resolvePromptTarget(defaultTarget(),detected,['Build for Angular']),{code:'E2821'});
 assert.equal(resolvePromptTarget(defaultTarget(),detected,['Build for React in JavaScript','Add validation','Use plain TypeScript']).adapter,null);
 const revision=resolvePromptTarget(defaultTarget(),detected,['Build for React in JavaScript','Generate for Vue']);
 assert.equal(revision.adapter,'vue');assert.equal(revision.language,'javascript');
});
test('workflow history routes the actual CLI build independently of selected repository',async t=>{
 const root=await mkdtemp(join(tmpdir(),'a8n-prompt-target-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const ws=new Workspace(root);await writeFile(join(root,'package.json'),JSON.stringify({type:'module',dependencies:{next:'1',react:'1'}}));
 for(const [file,prompt,expected] of [['one.json','In the context of React using JavaScript','react'],['two.json','Generate for Hono using TypeScript','hono']]){
  await cp(example,join(root,file));await ws.select(file);await ws.record(file,{prompt,workflowHash:'test',provider:'ollama',model:'test',teamSize:1});
  const target=JSON.parse(execFileSync(process.execPath,[cli,'workspace','target',file],{cwd:root,encoding:'utf8'}));assert.equal(target.effective.adapter,expected);
  const out=join(root,expected);
  const built=JSON.parse(execFileSync(process.execPath,[cli,'build',file,'--framework','auto','--out',out],{cwd:root,encoding:'utf8'}));
  assert.equal(built.manifest.framework,expected);
  assert.match(await readFile(join(out,'integration.mjs'),'utf8'),expected==='react'?/useCallback/:/context\.req\.json/);
 }
 const first=await ws.target(undefined,{file:'one.json',includeIndex:false});assert.equal(first.effective.adapter,'react');
});
test('all standalone frameworks emit parseable JS and strictly typechecked TS across formatting modes', {timeout:120000},async t=>{
 const root=await mkdtemp(join(tmpdir(),'a8n-framework-matrix-'));t.after(()=>rm(root,{recursive:true,force:true}));
 await writeFile(join(root,'package.json'),'{"type":"module"}');
 const modules=join(root,'node_modules');await mkdir(modules);
 const react=join(modules,'react');await mkdir(react);
 // Signature/runtime double, not real React. Real React browser coverage is separate.
 await writeFile(join(react,'package.json'),'{"name":"react","type":"module","exports":{".":{"types":"./index.d.ts","default":"./index.js"}}}');
 await writeFile(join(react,'index.d.ts'),'export declare function useCallback<T extends (...args: never[]) => unknown>(callback:T,deps:readonly unknown[]):T;');
 await writeFile(join(react,'index.js'),'export const useCallback=(callback)=>callback;');
 const prettier=fileURLToPath(new URL('../node_modules/prettier/',import.meta.url));
 let formatted=true;try{await access(prettier);}catch{assert.ok(!process.env.A8N_REQUIRE_PRETTIER_TEST,'CI must install Prettier');formatted=false;}
 if(formatted)await cp(prettier,join(modules,'prettier'),{recursive:true});
 const styles=[['none',null],...(formatted?[['prettier',{singleQuote:true,semi:false,tabWidth:4}],['prettier',{singleQuote:false,semi:true,tabWidth:2}]]:[])];
 const typeFiles=[];
 for(const [i,[mode,style]] of styles.entries()){
  if(style)await writeFile(join(root,'.prettierrc.json'),JSON.stringify(style));
  for(const framework of adapterFrameworks){
   const out=join(root,'style'+i,framework);
   const {manifest}=await buildFile(example,out,{framework,format:mode,formatRoot:root});
   assert.equal(manifest.framework,framework);
   for(const name of ['workflow.ts','workflow.mjs','integration.ts','integration.mjs']){
    const path=join(out,name),source=await readFile(path,'utf8');
    const ast=ts.createSourceFile(path,source,ts.ScriptTarget.ESNext,true,name.endsWith('.ts')?ts.ScriptKind.TS:ts.ScriptKind.JS);
    assert.deepEqual(ast.parseDiagnostics,[],framework+' '+name);
    if(name.endsWith('.ts'))typeFiles.push(path);
   }
   if(['react','vue','svelte'].includes(framework)){
    const source=await readFile(join(out,'integration.mjs'),'utf8');
    assert.doesNotMatch(source,/from\s+['"]\.\/workflow|process\.env|fetch\(/);
    const module=await import(pathToFileURL(join(out,'integration.mjs')).href);
    const make=framework==='svelte'?module.createWorkflowController:module.useWorkflow;
    const body={amount:1500};
    const callback=make(async input=>({status:200,body:input}));
    assert.deepEqual(await callback(body),{status:200,body});
    await assert.rejects(make(async()=>{throw Error('transport failed');})(body),/transport failed/);
   }else{
    const module=await import(pathToFileURL(join(out,'integration.mjs')).href);
    const invoke=async body=>{
     if(framework==='express')return module.handleWorkflow({body},{status:status=>({json:value=>({status,body:value})})});
     if(framework==='fastify')return module.handleWorkflow({body},{code:status=>({send:value=>({status,body:value})})});
     const response=await (framework==='next'?module.POST(new Request('http://localhost/',{method:'POST',body:JSON.stringify(body)})):module.handleWorkflow({req:{json:async()=>body}}));
     return {status:response.status,body:await response.json()};
    };
    assert.deepEqual(await invoke({amount:1500}),{status:200,body:{amount:1500,discount:150,total:1350}});
    assert.equal((await invoke(null)).status,400);
    assert.equal((await invoke({amount:'bad'})).status,422);
   }
  }
 }
 execFileSync(process.execPath,[tsc,'--strict','--noEmit','--target','ES2022','--module','NodeNext','--moduleResolution','NodeNext',...typeFiles],{cwd:root,stdio:'pipe'});
});
