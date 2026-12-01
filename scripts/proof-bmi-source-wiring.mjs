// Run only against an isolated checkout of the exact original BMI repository.
// Does not execute any user source until the explicit test command below.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,unlink,access} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {previewBmiSourceWiring as preview,applyBmiSourceWiring as apply} from '../src/bmi-source-wiring.mjs';
import {rollbackNative,planNative} from '../src/native-integration.mjs';
import {defaultTarget} from '../src/repo-target.mjs';

const root=resolve(process.argv[2]||'');
assert.ok(process.argv[2],'Pass an isolated BMI checkout');
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
assert.equal(git('rev-parse','HEAD'),'cedffe4cfd7b55f64632e27f4aca6d9cf5555f61');
assert.equal(git('status','--porcelain'),'');
// A8N's index/cache and transaction backups are legitimate metadata, not
// source changes. Reject every other untracked file and all tracked edits.
const applicationChanges=()=>git('status','--porcelain','--untracked-files=all').split('\n').filter(line=>line&&!line.startsWith('?? .a8n/'));
const plan={version:1,kind:'bmi-react-local'};
const prompt='create new workflow for sending the BMI info to a database and using a store';
const target={...defaultTarget(),adapter:'react',language:'typescript'};
const options={target,requiredFramework:'react',offerPersistence:true};
let modelCalls=0;
const p=await planNative({complete:async(system,user)=>{
 modelCalls++;
 assert.match(system,/verified legacy BMI application/);
 assert.deepEqual(JSON.parse(user).project.sourceWiring,{version:1,kind:'bmi-react-local',scope:'browser-origin',requiresReview:true});
 return JSON.stringify({sourceWiring:plan});
}},root,prompt,options);
assert.equal(modelCalls,1);
assert.equal(p.kind,'bmi-source-wiring');
assert.equal((await preview(root,plan)).revision,p.revision);
await assert.rejects(planNative({complete:async(system,user)=>{
 assert.equal(JSON.parse(user).project.sourceWiring,undefined);
 return JSON.stringify({sourceWiring:plan});
}},root,prompt+' using hosted PostgreSQL',options),{code:'E2940'});
assert.equal(p.verification.passed,true,JSON.stringify(p.verification));
assert.equal(p.files.filter(f=>f.status==='modified').length,2);
assert.equal(p.files.filter(f=>f.status==='new').length,3);
for(const f of p.files){
 if(f.status==='new')await assert.rejects(access(resolve(root,f.path)),{code:'ENOENT'});
 else assert.equal(await readFile(resolve(root,f.path),'utf8'),f.before);
}
assert.deepEqual(applicationChanges(),[]);
await assert.rejects(apply(root,plan,'0'.repeat(64)),{code:'E2943'});
const controller=new AbortController();
controller.abort();
await assert.rejects(apply(root,plan,p.revision,{signal:controller.signal}),{name:'AbortError'});
assert.deepEqual(applicationChanges(),[]);
// Stale source and existing output must fail closed without replacing data.
const changed=p.files.find(f=>f.status==='modified');
try{
 await writeFile(resolve(root,changed.path),changed.before+'\n// external edit\n');
 await assert.rejects(apply(root,plan,p.revision),{code:'E2941'});
 assert.equal(await readFile(resolve(root,changed.path),'utf8'),changed.before+'\n// external edit\n');
}finally{await writeFile(resolve(root,changed.path),changed.before);}
const collision=p.files.find(f=>f.status==='new');
try{
 await writeFile(resolve(root,collision.path),'// external file\n');
 await assert.rejects(preview(root,plan),{code:'E2945'});
 assert.equal(await readFile(resolve(root,collision.path),'utf8'),'// external file\n');
}finally{await unlink(resolve(root,collision.path));}
assert.deepEqual(applicationChanges(),[]);
await assert.rejects(apply(root,plan,p.revision,{onWritten:()=>{throw new Error('injected failure');}}),/injected failure/);
for(const f of p.files){
 if(f.status==='new')await assert.rejects(access(resolve(root,f.path)),{code:'ENOENT'});
 else assert.equal(await readFile(resolve(root,f.path),'utf8'),f.before);
}
assert.deepEqual(applicationChanges(),[]);
const midApply=new AbortController(),written=[];
await assert.rejects(apply(root,plan,p.revision,{signal:midApply.signal,onStage:stage=>{if(stage.startsWith('file:')){written.push(stage);midApply.abort();}}}),{name:'AbortError'});
assert.deepEqual(written,['file:0']);
assert.deepEqual(applicationChanges(),[]);
const a=await apply(root,plan,p.revision);
try{
 assert.equal(a.verification.passed,true,JSON.stringify(a.verification));
 for(const f of p.files)assert.equal(await readFile(resolve(root,f.path),'utf8'),f.after);
 execFileSync(process.execPath,['node_modules/typescript/bin/tsc','--noEmit'],{cwd:root,stdio:'inherit'});
 execFileSync('npm',['run','build'],{cwd:root,stdio:'inherit',env:{...process.env,NODE_OPTIONS:'--openssl-legacy-provider',PUBLIC_URL:'/'}});
 assert.ok(process.argv[3],'Pass a separate browser evidence directory');
 execFileSync('python',[fileURLToPath(new URL('./proof-bmi-wired.py',import.meta.url)),root,resolve(process.argv[3])],{stdio:'inherit'});
}finally{
 const result=await rollbackNative(root,p.revision);
 assert.equal(result.state,'rolled-back');
}
for(const f of p.files){
 if(f.status==='new')await assert.rejects(access(resolve(root,f.path)),{code:'ENOENT'});
 else assert.equal(await readFile(resolve(root,f.path),'utf8'),f.before);
}
git('diff','--exit-code');
assert.deepEqual(applicationChanges(),[]);
console.log('Exact BMI source preview, cancellation, failure rollback, apply, pinned compiler/build, browser journey and source rollback passed.');

const monitoringPrompt='create new workflow for updating the bmi info every 5 minutes on a shedule and checks weather you are obese. if you are obese, an alert appear on the main page';
const monitor=await planNative({complete:async()=>{throw Error('The verified monitor must not call a model');}},root,monitoringPrompt,options);
assert.equal(monitor.plan.kind,'bmi-react-monitor');
assert.equal(monitor.verification.passed,true,JSON.stringify(monitor.verification));
assert.equal(monitor.semantics.intervalMs,300000);
assert.equal(monitor.semantics.scope,'mounted-page');
assert.equal(monitor.files.length,2);
assert.deepEqual(applicationChanges(),[]);
await apply(root,monitor.plan,monitor.revision);
try{
 for(const f of monitor.files)assert.equal(await readFile(resolve(root,f.path),'utf8'),f.after);
 execFileSync(process.execPath,['node_modules/typescript/bin/tsc','--noEmit'],{cwd:root,stdio:'inherit'});
}finally{await rollbackNative(root,monitor.revision);}
assert.deepEqual(applicationChanges(),[]);
console.log('Exact BMI monitor route, two-file apply, legacy compiler and rollback passed.');
