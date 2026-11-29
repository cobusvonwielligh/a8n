import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile,mkdtemp,rm,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn,execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { buildFile,verifyFile,N8nBridge,WorkflowSync,compile } from '../src/index.mjs';
const cli=fileURLToPath(new URL('../bin/a8nexus.mjs',import.meta.url));
const example=new URL('../examples/discount/workflow.json',import.meta.url);
const fixture=new URL('../examples/discount/fixtures.json',import.meta.url);
const original=JSON.parse(await readFile(example,'utf8'));
const fixtures=JSON.parse(await readFile(fixture,'utf8'));
const exec=promisify(execFile);
async function temp(fn){const d=await mkdtemp(join(tmpdir(),'a8-proof-'));try{return await fn(d);}finally{await rm(d,{recursive:true,force:true});}}
async function startGenerated(dir){const child=spawn(process.execPath,[join(dir,'server.mjs')],{env:{...process.env,PORT:'0'},stdio:['ignore','pipe','pipe']});let err='';child.stderr.on('data',x=>err+=x);let data='';try{const ready=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Server startup timeout')),5000);child.on('error',e=>{clearTimeout(timer);reject(e);});child.on('exit',c=>{clearTimeout(timer);reject(new Error('Server exited: '+c+' '+err));});child.stdout.on('data',b=>{data+=b;if(data.includes('\n')){clearTimeout(timer);try{resolve(JSON.parse(data.split('\n')[0]));}catch(e){reject(e);}}});});return {child,url:`http://127.0.0.1:${ready.port}${ready.route}`};}catch(e){child.kill();throw e;}}
async function stop(child){if(child.exitCode===null&&child.signalCode===null){const done=once(child,'exit');child.kill();await done;}}
async function post(url,body){const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(5000)});return {status:r.status,body:await r.json()};}
test('real CLI build, standalone Node process, all 5 acceptance fixtures over TCP',()=>temp(async d=>{await exec(process.execPath,[cli,'build',fileURLToPath(example),'--out',d,'--preset','http']);const s=await startGenerated(d);try{for(const f of fixtures)assert.deepEqual(await post(s.url,f.body),f.expected);const report=await verifyFile(example,fixture,{referenceUrl:s.url});assert.ok(report.passed);assert.match(report.referenceProvenance,/not independently verified/);assert.equal((await post(s.url,{amount:'1000'})).status,422);assert.equal((await fetch(s.url)).status,405);assert.equal((await post(s.url+'/missing',{amount:1000})).status,404);const bad=await fetch(s.url,{method:'POST',headers:{'content-type':'application/json'},body:'{'});assert.equal(bad.status,400);const badType=await fetch(s.url,{method:'POST',body:'hello'});assert.equal(badType.status,415);}finally{await stop(s.child);}}));
test('2,001 independent threshold-oracle checks on actual compiled functions',async()=>{const {js}=compile(original);const {runWorkflow}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));for(let amount=0;amount<=2000;amount++){const discount=amount>=1000?amount*0.1:0;assert.deepEqual(runWorkflow({body:{amount}}),{status:200,body:{amount,discount,total:amount-discount}});}});
test('real HTTP transport for n8n-shaped mock API: edit, merge, push, compile and execute',()=>temp(async d=>{let remote={...structuredClone(original),id:'editor-demo',active:false};let writes=0;const server=createServer(async(req,res)=>{assert.equal(req.headers['x-n8n-api-key'],'fake');assert.equal(req.url,'/api/v1/workflows/editor-demo');if(req.method==='PUT'){const chunks=[];for await(const c of req)chunks.push(c);remote={...JSON.parse(Buffer.concat(chunks)),id:'editor-demo',active:false};writes++;}res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(remote));});server.listen(0,'127.0.0.1');await once(server,'listening');try{const b=new N8nBridge({url:`http://127.0.0.1:${server.address().port}`,apiKey:'fake'});const file=join(d,'workflow.json'),sync=new WorkflowSync(b,file);await sync.adopt('editor-demo');const local=JSON.parse(await readFile(file,'utf8'));local.name='local annotation';await writeFile(file,JSON.stringify(local));remote.nodes[1].parameters.conditions.conditions[0].rightValue=2000;assert.ok((await sync.merge()).clean);assert.equal(writes,0);await sync.merge({apply:true});await sync.push();assert.equal(writes,1);assert.equal(remote.name,'local annotation');assert.equal((await sync.status()).status,'synced');const out=join(d,'out');await buildFile(file,out,{preset:'http'});const s=await startGenerated(out);try{assert.deepEqual(await post(s.url,{amount:1500}),{status:200,body:{amount:1500,discount:0,total:1500}});assert.deepEqual(await post(s.url,{amount:2500}),{status:200,body:{amount:2500,discount:250,total:2250}});}finally{await stop(s.child);}}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}}));
test('HTTP artifact deterministic and protects modified user output',()=>temp(async d=>{const a=await buildFile(example,d,{preset:'http'}),b=await buildFile(example,d,{preset:'http'});assert.deepEqual(a.manifest,b.manifest);await writeFile(join(d,'server.mjs'),'// user edit');await assert.rejects(buildFile(example,d,{preset:'http'}),{code:'E2300'});}));
test('all fixtures validated before sending any external requests',()=>temp(async d=>{const f=join(d,'fixtures.json');await writeFile(f,JSON.stringify([...fixtures,{name:'invalid',body:{},expected:{status:200}}]));let requests=0;await assert.rejects(verifyFile(example,f,{referenceUrl:'http://localhost:5678/webhook/example',fetcher:async()=>{requests++;return Response.json({});}}),{code:'E2301'});assert.equal(requests,0);}));

test('custom workflow names can coincide with server imports, exports and request locals', () => temp(async dir => {
  for (const name of ['createServer', 'createWorkflowServer', 'body', 'reply', 'pathToFileURL']) {
    const output = join(dir, name);
    await buildFile(example, output, { preset:'http', functionName:name });
    const server = await startGenerated(output);
    try { assert.deepEqual(await post(server.url, fixtures[2].body), fixtures[2].expected); }
    finally { await stop(server.child); }
  }
}));
