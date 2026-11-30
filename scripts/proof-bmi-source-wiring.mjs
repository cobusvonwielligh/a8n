// Run only against an isolated checkout of the exact original BMI repository.
// Does not execute any user source until the explicit test command below.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,access} from 'node:fs/promises';
import {resolve} from 'node:path';
import {previewBmiSourceWiring as preview,applyBmiSourceWiring as apply} from '../src/bmi-source-wiring.mjs';
import {rollbackNative} from '../src/native-integration.mjs';

const root=resolve(process.argv[2]||'');
assert.ok(process.argv[2],'Pass an isolated BMI checkout');
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
assert.equal(git('rev-parse','HEAD'),'cedffe4cfd7b55f64632e27f4aca6d9cf5555f61');
assert.equal(git('status','--porcelain'),'');
const plan={version:1,kind:'bmi-react-local'};
const p=await preview(root,plan);
assert.equal(p.verification.passed,true,JSON.stringify(p.verification));
assert.equal(p.files.filter(f=>f.status==='modified').length,2);
assert.equal(p.files.filter(f=>f.status==='new').length,3);
for(const f of p.files){
 if(f.status==='new')await assert.rejects(access(resolve(root,f.path)),{code:'ENOENT'});
 else assert.equal(await readFile(resolve(root,f.path),'utf8'),f.before);
}
assert.equal(git('status','--porcelain'),'');
await assert.rejects(apply(root,plan,'0'.repeat(64)),{code:'E2943'});
const controller=new AbortController();
controller.abort();
await assert.rejects(apply(root,plan,p.revision,{signal:controller.signal}),{name:'AbortError'});
assert.equal(git('status','--porcelain'),'');
await assert.rejects(apply(root,plan,p.revision,{onWritten:()=>{throw new Error('injected failure');}}),/injected failure/);
for(const f of p.files){
 if(f.status==='new')await assert.rejects(access(resolve(root,f.path)),{code:'ENOENT'});
 else assert.equal(await readFile(resolve(root,f.path),'utf8'),f.before);
}
const a=await apply(root,plan,p.revision);
try{
 assert.equal(a.verification.passed,true,JSON.stringify(a.verification));
 for(const f of p.files)assert.equal(await readFile(resolve(root,f.path),'utf8'),f.after);
 execFileSync(process.execPath,['node_modules/typescript/bin/tsc','--noEmit'],{cwd:root,stdio:'inherit'});
 execFileSync('npm',['run','build'],{cwd:root,stdio:'inherit',env:{...process.env,NODE_OPTIONS:'--openssl-legacy-provider',PUBLIC_URL:'/'}});
}finally{
 const result=await rollbackNative(root,p.revision);
 assert.equal(result.state,'rolled-back');
}
for(const f of p.files){
 if(f.status==='new')await assert.rejects(access(resolve(root,f.path)),{code:'ENOENT'});
 else assert.equal(await readFile(resolve(root,f.path),'utf8'),f.before);
}
git('diff','--exit-code');
console.log('Exact BMI source preview, cancellation, failure rollback, apply, pinned compiler/build and source rollback passed.');
