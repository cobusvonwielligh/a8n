// Real TCP/HTTP transport, deterministic model responses. No credentials or
// cloud provider calls. Every supported wire protocol is tested through CLI,
// synthesis, compilation, strict TypeScript checking and execution.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, readFile, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createProvider, providerNames } from '../src/providers.mjs';
import { adapterFrameworks } from '../src/framework-target.mjs';
const exec=promisify(execFile);
const cli=fileURLToPath(new URL('../bin/a8nexus.mjs',import.meta.url));
const tsc=fileURLToPath(new URL('../node_modules/typescript/bin/tsc',import.meta.url));
const draft=JSON.parse(await readFile(new URL('../examples/discount/workflow.json',import.meta.url),'utf8'));
const protocols={
 openai:{path:'/v1/chat/completions',auth:'authorization',value:'Bearer proof-token'},
 anthropic:{path:'/v1/messages',auth:'x-api-key',value:'proof-token'},
 gemini:{path:'/v1/models/proof-model:generateContent',auth:'x-goog-api-key',value:'proof-token'},
 openrouter:{path:'/v1/chat/completions',auth:'authorization',value:'Bearer proof-token'},
 ollama:{path:'/v1/chat/completions'},
 compatible:{path:'/v1/chat/completions',auth:'authorization',value:'Bearer proof-token'},
};
const keys={openai:'OPENAI_API_KEY',anthropic:'ANTHROPIC_API_KEY',gemini:'GEMINI_API_KEY',openrouter:'OPENROUTER_API_KEY',compatible:'A8NEXUS_API_KEY'};
function response(provider,content){
 return provider==='anthropic'?{content:[{type:'text',text:content}]}:provider==='gemini'?{candidates:[{content:{parts:[{text:content}]}}]}:{choices:[{message:{content}}]};
}
async function sandbox(t,provider){
 let mode='valid',requests=[],failures=[],workflow=structuredClone(draft);
 const server=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);
  try{
   const body=JSON.parse(Buffer.concat(chunks).toString()),p=protocols[provider];
   assert.equal(req.method,'POST');assert.equal(req.url,p.path);
   if(p.auth)assert.equal(req.headers[p.auth],p.value);else assert.equal(req.headers.authorization,undefined);
   if(provider==='anthropic')assert.equal(req.headers['anthropic-version'],'2023-06-01');
   const system=provider==='anthropic'?body.system:provider==='gemini'?body.systemInstruction.parts[0].text:body.messages[0].content;
   const user=provider==='anthropic'?body.messages[0].content:provider==='gemini'?body.contents[0].parts[0].text:body.messages[1].content;
   assert.equal(typeof system,'string');assert.equal(typeof user,'string');
   if(provider!=='gemini')assert.equal(body.model,'proof-model');
   requests.push({system,user});
   res.setHeader('Content-Type','application/json');
   if(typeof mode==='number'){res.statusCode=mode;res.end(JSON.stringify({error:'proof-token must not leak'}));}
   else if(mode==='bad-json')res.end('invalid-json');
   else if(mode==='no-text')res.end('{}');
   else if(mode==='redirect'){res.statusCode=302;res.setHeader('Location','/must-not-follow');res.end();}
   else if(mode==='timeout'){/* Keep response pending until client aborts. */}
   else if(mode==='repair'&&requests.length===1)res.end(JSON.stringify(response(provider,'not workflow JSON')));
   else res.end(JSON.stringify(response(provider,JSON.stringify(workflow))));
  }catch(e){failures.push(e.message);res.statusCode=500;res.end('{}');}
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
 return {url:'http://127.0.0.1:'+server.address().port+'/v1',requests,failures,setMode:value=>mode=value};
}
test('protocol fixture coverage cannot silently omit a supported provider',()=>assert.deepEqual(Object.keys(protocols).sort(),[...providerNames].sort()));
for(const provider of providerNames)test(provider+' over real HTTP: error contracts, CLI generation, compilation and runtime',async t=>{
 const s=await sandbox(t,provider);
 const env={A8N_MODEL_TIMEOUT_MS:'10000',...(keys[provider]?{[keys[provider]]:'proof-token'}:{})};
 const config={provider,model:'proof-model',baseUrl:s.url,env};
 const p=createProvider(config);
 for(const status of [401,403,404,429,500,503]){
  s.setMode(status);
  await assert.rejects(p.complete('test','test'),e=>e.code==='E2000'&&e.details.status===status&&!e.message.includes('proof-token'));
 }
 for(const [mode,code] of [['bad-json','E2003'],['no-text','E2201'],['redirect','E2002']]){
  s.setMode(mode);await assert.rejects(p.complete('test','test'),{code});
 }
 s.setMode('timeout');
 await assert.rejects(createProvider({...config,env:{...env,A8N_MODEL_TIMEOUT_MS:'100'}}).complete('test','test'),{name:'TimeoutError'});
 s.requests.length=0;s.setMode('repair');
 const root=await mkdtemp(join(tmpdir(),'a8n-provider-http-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const input=join(root,'workflow.json');await writeFile(input,JSON.stringify(draft));
 const childEnv={...process.env,...env};delete childEnv.A8N_MODEL_CACHE;delete childEnv.A8N_CACHE_DIR;
 await exec(process.execPath,[cli,'generate',input,'--provider',provider,'--model','proof-model','--base-url',s.url,'--prompt','Preserve the discount workflow','--yes'],{cwd:root,env:childEnv,timeout:45000});
 assert.equal(s.requests.length,2,'malformed response must be repaired once');
 assert.match(s.requests[1].user,/previousDiagnostic/);
 assert.deepEqual(s.failures,[]);
 const output=join(root,'generated');
 await exec(process.execPath,[cli,'build',input,'--out',output],{cwd:root,timeout:30000});
 await exec(process.execPath,[tsc,'--strict','--noEmit','--target','ES2022',join(output,'workflow.ts')],{cwd:root,timeout:30000});
 const {runWorkflow}=await import(pathToFileURL(join(output,'workflow.mjs')).href);
 assert.deepEqual(runWorkflow({body:{amount:1500}}),{status:200,body:{amount:1500,discount:150,total:1350}});
 assert.deepEqual(runWorkflow({body:{amount:999}}),{status:200,body:{amount:999,discount:0,total:999}});
});
