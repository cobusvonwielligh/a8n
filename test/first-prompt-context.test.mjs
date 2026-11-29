import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { Workspace } from '../src/workspace.mjs';
import { detectTechnologies, effectiveTarget, validateTarget } from '../src/repo-target.mjs';
import { buildFile } from '../src/project.mjs';
const example=await readFile(new URL('../examples/discount/workflow.json',import.meta.url));
async function project(t){const dir=await mkdtemp(join(tmpdir(),'a8n-first-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir;}
test('detector recognises multiple packages in a monorepo without exposing dependency values',async t=>{
 const dir=await project(t);await mkdir(join(dir,'apps','api'),{recursive:true});await mkdir(join(dir,'node_modules','noise'),{recursive:true});
 await writeFile(join(dir,'package.json'),JSON.stringify({type:'module',dependencies:{next:'private-token',react:'x',zod:'x'},devDependencies:{typescript:'x'}}));
 await writeFile(join(dir,'apps/api/package.json'),JSON.stringify({dependencies:{fastify:'x',prisma:'x'}}));
 await writeFile(join(dir,'node_modules/noise/package.json'),JSON.stringify({dependencies:{express:'x'}}));
 const detected=await detectTechnologies(dir);
 for(const id of ['next','react','zod','typescript','fastify','prisma'])assert.ok(detected.technologies.includes(id),id);
 assert.ok(!detected.technologies.includes('express'));assert.ok(!JSON.stringify(detected).includes('private-token'));
 const auto=effectiveTarget({mode:'auto',language:'auto',technologies:[],systemPrompt:''},detected);assert.equal(auto.adapter,null);
 const manual=effectiveTarget({mode:'manual',language:'javascript',adapter:'hono',technologies:['zod'],systemPrompt:''},detected);assert.equal(manual.adapter,'hono');assert.equal(manual.language,'javascript');assert.ok(manual.technologies.includes('hono'));
 assert.throws(()=>validateTarget({mode:'auto',language:'auto',technologies:['not-known'],systemPrompt:''}),{code:'E2820'});
});
test('workspace saves target guidance separately from provider settings',async t=>{
 const dir=await project(t),ws=new Workspace(dir);
 const config={mode:'manual',language:'typescript',adapter:'express',technologies:['express','zod'],systemPrompt:'Validate amounts.'};
 await ws.target(config);assert.deepEqual((await new Workspace(dir).target()).config,config);
 assert.equal((await ws.status()).profile,null);
});
for(const framework of ['express','fastify','next','hono'])test('generated '+framework+' adapter executes real compiled workflow',async t=>{
 const dir=await project(t),file=join(dir,'workflow.json'),out=join(dir,'generated');await writeFile(file,example);
 const {manifest}=await buildFile(file,out,{framework});assert.equal(manifest.framework,framework);
 const adapter=await import(pathToFileURL(join(out,'integration.mjs')).href);
 const input={amount:1200};let result;
 if(framework==='express')result=adapter.handleWorkflow({body:input},{status:status=>({json:body=>({status,body})})});
 else if(framework==='fastify')result=adapter.handleWorkflow({body:input},{code:status=>({send:body=>({status,body})})});
 else {const response=await (framework==='next'?adapter.POST(new Request('http://localhost/',{method:'POST',body:JSON.stringify(input)})):adapter.handleWorkflow({req:{json:async()=>input}}));result={status:response.status,body:await response.json()};}
 assert.deepEqual(result,{status:200,body:{amount:1200,discount:120,total:1080}});
 await assert.rejects(buildFile(file,out),{code:'E2821'});
});
function run(cwd,args,env={}){
 return new Promise((resolve,reject)=>{const p=spawn(process.execPath,[fileURLToPath(new URL('../bin/a8nexus.mjs',import.meta.url)),...args],{cwd,env:{...process.env,...env},stdio:['ignore','pipe','pipe']});let stdout='',stderr='';p.stdout.on('data',b=>stdout+=b);p.stderr.on('data',b=>stderr+=b);p.on('error',reject);p.on('close',code=>resolve({code,stdout,stderr}));});
}
for(const scenario of ['success','401','429','timeout','malformed'])test('first prompt '+scenario+' preserves state on failure', {timeout:15000},async t=>{
 const dir=await project(t),file=join(dir,'workflow.json'),ws=new Workspace(dir);await writeFile(file,example);await ws.select(file);
 await ws.target({mode:'manual',language:'typescript',adapter:'express',technologies:['express','zod'],systemPrompt:'Keep amount validation explicit.'});
 const draft=JSON.parse(example);draft.name='First successful prompt';let requests=[];
 const server=createServer(async(req,res)=>{let body='';for await(const chunk of req)body+=chunk;requests.push(JSON.parse(body));if(scenario==='timeout')return;if(scenario==='401'||scenario==='429'){res.statusCode=Number(scenario);res.end('{}');return;}if(scenario==='malformed'){res.end('not json');return;}res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(draft)}}]}));});
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();server.close();});
 const result=await run(dir,['prompt','--yes','--prompt','Revise order','--provider','ollama','--model','test-model','--team-size','1','--base-url','http://127.0.0.1:'+server.address().port],{A8N_MODEL_TIMEOUT_MS:scenario==='timeout'?'2000':'10000',A8N_MODEL_CACHE:'off'});
 assert.equal(requests.length,1);
 assert.match(requests[0].messages[0].content,/Keep amount validation explicit/);
 assert.equal(JSON.parse(requests[0].messages[1].content).context.project.adapter,'express');
 if(scenario==='success'){assert.equal(result.code,0,result.stderr);assert.equal(JSON.parse(await readFile(file,'utf8')).name,draft.name);assert.equal((await ws.history()).length,1);}
 else {assert.notEqual(result.code,0);assert.deepEqual(await readFile(file),example);assert.deepEqual(await ws.history(),[]);assert.match(result.stderr,new RegExp(scenario==='timeout'?'E2004':scenario==='malformed'?'E2003':'E2000'));}
});

for(const good of [true,false])test('Anthropic-shaped example generation test '+(good?'passes acceptance':'rejects wrong behavior'),{timeout:15000},async t=>{
 const dir=await project(t);
 const draft=JSON.parse(example);
 if(good)draft.nodes[1].parameters.conditions.conditions[0].rightValue=1500;
 const received=[];
 const server=createServer(async(req,res)=>{
  let raw='';for await(const chunk of req)raw+=chunk;
  received.push({path:req.url,body:JSON.parse(raw),key:req.headers['x-api-key']});
  res.end(JSON.stringify({content:[{type:'text',text:JSON.stringify(draft)}],stop_reason:'end_turn'}));
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();server.close();});
 const result=await run(dir,['provider-test','--workflow-test','--yes','--provider','anthropic','--model','fixture-haiku','--base-url','http://127.0.0.1:'+server.address().port],{ANTHROPIC_API_KEY:'test-only',A8N_MODEL_TIMEOUT_MS:'5000',A8N_MODEL_CACHE:'off'});
 assert.equal(received.length,1);
 assert.equal(received[0].path,'/messages');assert.equal(received[0].key,'test-only');
 assert.equal(received[0].body.model,'fixture-haiku');
 if(good){assert.equal(result.code,0,result.stderr);assert.equal(JSON.parse(result.stdout).exampleVerified,true);}
 else{assert.notEqual(result.code,0);assert.match(result.stderr,/E2204/);}
});

test('actual prompt request and subsequent auto build honor React and JavaScript over repository defaults',async t=>{
 const dir=await project(t),file=join(dir,'workflow.json'),ws=new Workspace(dir);await writeFile(file,example);await ws.select(file);
 await ws.target({mode:'manual',language:'typescript',adapter:'express',technologies:['express'],systemPrompt:''});
 const draft=JSON.parse(example);draft.name='React workflow';let requests=[];
 const server=createServer(async(req,res)=>{let body='';for await(const chunk of req)body+=chunk;requests.push(JSON.parse(body));res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(draft)}}]}));});
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();server.close();});
 const result=await run(dir,['prompt','--yes','--prompt','Generate a discount workflow in the context of React using JavaScript','--provider','ollama','--model','test-model','--team-size','1','--base-url','http://127.0.0.1:'+server.address().port],{A8N_MODEL_CACHE:'off'});
 assert.equal(result.code,0,result.stderr);
 const target=JSON.parse(requests[0].messages[1].content).context.project;
 assert.equal(target.adapter,'react');assert.equal(target.language,'javascript');
 const saved=await ws.target(undefined,{file,includeIndex:false});assert.equal(saved.effective.adapter,'react');assert.equal(saved.effective.language,'javascript');
 const built=await run(dir,['build',file,'--framework','auto','--out',join(dir,'generated')]);assert.equal(built.code,0,built.stderr);
 assert.equal(JSON.parse(built.stdout).manifest.framework,'react');
 assert.match(await readFile(join(dir,'generated/integration.mjs'),'utf8'),/useCallback/);
 assert.equal((await ws.target(undefined,{includeIndex:false})).effective.adapter,'express');
 const direct=await run(dir,['generate','direct.json','--yes','--prompt','Generate a discount workflow for Hono using TypeScript','--provider','ollama','--model','test-model','--base-url','http://127.0.0.1:'+server.address().port],{A8N_MODEL_CACHE:'off'});
 assert.equal(direct.code,0,direct.stderr);
 assert.equal(JSON.parse(requests.at(-1).messages[1].content).context.project.adapter,'hono');
 const directBuild=await run(dir,['build','direct.json','--out',join(dir,'direct-output')]);assert.equal(directBuild.code,0,directBuild.stderr);assert.equal(JSON.parse(directBuild.stdout).manifest.framework,'hono');
 const core=await run(dir,['build','direct.json','--framework','none','--out',join(dir,'core-output')]);assert.equal(core.code,0,core.stderr);assert.equal(JSON.parse(core.stdout).manifest.framework,undefined);
});
