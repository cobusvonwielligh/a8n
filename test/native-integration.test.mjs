import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,readFile,rm,access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';
import { previewNative,applyNative,planNative } from '../src/native-integration.mjs';
import { resolveImports } from '../src/architecture.mjs';
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'a8n-native-'));t.after(()=>rm(root,{recursive:true,force:true}));execFileSync('git',['init','-q',root]);await mkdir(join(root,'src'));
 await writeFile(join(root,'tsconfig.json'),JSON.stringify({compilerOptions:{strict:true,target:'ES2022',module:'NodeNext',moduleResolution:'NodeNext'},include:['src/**/*.ts']}));
 await writeFile(join(root,'src/input.ts'),'export interface SendInput { phoneNumber: string; text: string; }');
 await writeFile(join(root,'src/whatsapp.service.ts'),'export class WhatsAppService { async sendMessage(phoneNumber:string,text:string):Promise<{id:string}>{return {id:phoneNumber+text};} }');
 const plan={version:1,name:'sendWhatsApp',file:'src/send.workflow.ts',input:{file:'src/input.ts',symbol:'SendInput'},services:[{name:'whatsapp',file:'src/whatsapp.service.ts',symbol:'WhatsAppService'}],steps:[{id:'sent',service:'whatsapp',method:'sendMessage',args:[{ref:'input',path:['phoneNumber']},{ref:'input',path:['text']}]}],returns:{ref:'sent',path:[]}};
 return {root,plan};
}
test('native plan calls real service and typechecks before exclusive apply',async t=>{
 const {root,plan}=await fixture(t);const preview=await previewNative(root,plan);assert.equal(preview.verification.passed,true,JSON.stringify(preview.verification));assert.match(preview.code,/await services.whatsapp.sendMessage\(input.phoneNumber, input.text\)/);await assert.rejects(access(join(root,plan.file)),{code:'ENOENT'});
 const emitted=ts.transpileModule(preview.code,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;const {sendWhatsApp}=await import('data:text/javascript;base64,'+Buffer.from(emitted).toString('base64'));const calls=[];const result=await sendWhatsApp({phoneNumber:'123',text:'hello'},{whatsapp:{sendMessage:async(...args)=>{calls.push(args);return {id:'receipt'};}}});assert.deepEqual(calls,[['123','hello']]);assert.deepEqual(result,{id:'receipt'});
 await applyNative(root,plan,preview.revision);assert.equal(await readFile(join(root,plan.file),'utf8'),preview.code);await assert.rejects(applyNative(root,plan,preview.revision),{code:'E2940'});
});
test('invalid method and stale plan are rejected; wrong input fields fail typecheck',async t=>{
 const {root,plan}=await fixture(t);const bad=structuredClone(plan);bad.steps[0].method='invented';await assert.rejects(previewNative(root,bad),{code:'E2940'});
 bad.steps[0].method='sendMessage';bad.steps[0].args[0].path=['missing'];assert.equal((await previewNative(root,bad)).verification.passed,false);
 const p=await previewNative(root,plan);await writeFile(join(root,'src/input.ts'),'export interface SendInput { phoneNumber: string; text: string; extra?: number; }');await assert.rejects(applyNative(root,plan,p.revision),{code:'E2940'});
});
test('native AI plans are grounded in retrieved file evidence',async t=>{
 const {root,plan}=await fixture(t);const provider={complete:async(system,user)=>{const data=JSON.parse(user);assert.ok(data.context.items.some(x=>x.path==='src/whatsapp.service.ts'));return JSON.stringify(plan);}};
 // Include SendInput in retrieval, as it is part of the actual request.
 const result=await planNative(provider,root,'send WhatsApp message using SendInput');assert.equal(result.verification.passed,true);
});
test('TypeScript resolver supports configured paths',()=>{const files=[{path:'src/orders.ts',architecture:{imports:[{module:'@/payments'}]}},{path:'src/payments.ts'}];assert.deepEqual(resolveImports(files,{paths:{'@/*':['src/*']}})[0].dependencies,['src/payments.ts']);});

test('native planner repairs malformed JSON and type errors within three attempts',async t=>{
 const {root,plan}=await fixture(t);let calls=0;
 const provider={complete:async(_system,user)=>{calls++;const d=JSON.parse(user);if(calls===1)return 'not JSON';if(calls===2){assert.equal(d.diagnostic.code,'INVALID_JSON');const bad=structuredClone(plan);bad.steps[0].args[0].path=['missing'];return JSON.stringify(bad);}assert.equal(d.diagnostic.code,'TYPECHECK');return JSON.stringify(plan);}};
 const result=await planNative(provider,root,'send WhatsApp message using SendInput');assert.equal(result.verification.passed,true);assert.equal(calls,3);
});
test('changed tsconfig invalidates a previously verified preview',async t=>{const {root,plan}=await fixture(t);const p=await previewNative(root,plan);const config=JSON.parse(await readFile(join(root,'tsconfig.json'),'utf8'));config.compilerOptions.noUnusedLocals=true;await writeFile(join(root,'tsconfig.json'),JSON.stringify(config));await assert.rejects(applyNative(root,plan,p.revision),{code:'E2940'});});

test('native planner honors explicit project framework and system guidance without sending source bodies',async t=>{
 const {root,plan}=await fixture(t);
 await writeFile(join(root,'package.json'),JSON.stringify({type:'module',dependencies:{express:'5.0.0',zod:'4.0.0'}}));
 const provider={complete:async(system,user)=>{
   const data=JSON.parse(user);
   assert.equal(data.project.preferredTarget,'express-handler');
   assert.deepEqual(data.project.availableTargets,['function','express-handler']);
   assert.equal(data.project.moduleSystem,'esm');
   assert.ok(data.project.technologies.includes('zod'));
   assert.ok(data.project.structure.existingDirectories.includes('src'));
   assert.equal(data.project.structure.relativeImports.value,null);
   assert.match(system,/Match the measured repository structure/);
   assert.match(system,/Prefer existing application services over wrappers/);
   assert.match(system,/subordinate to all A8N schema/);
   assert.match(system,/generate HTTP handlers only when required/);
   assert.doesNotMatch(user,/return \{id:phoneNumber\+text\}/);
   return JSON.stringify(plan);
 }};
 const result=await planNative(provider,root,'send WhatsApp message using SendInput',{
   target:{mode:'manual',language:'typescript',adapter:'express',technologies:['express','zod'],systemPrompt:'Prefer existing application services over wrappers'}
 });
 assert.equal(result.verification.passed,true);
});
test('automatic native target selection does not guess in a multi-framework repository',async t=>{
 const {root,plan}=await fixture(t);
 await writeFile(join(root,'package.json'),JSON.stringify({dependencies:{express:'5.0.0','@nestjs/core':'11.0.0'}}));
 const provider={complete:async(_system,user)=>{
   const {project}=JSON.parse(user);
   assert.equal(project.preferredTarget,null);
   assert.ok(project.availableTargets.includes('nestjs-provider'));
   assert.ok(project.availableTargets.includes('express-handler'));
   return JSON.stringify(plan);
 }};
 assert.equal((await planNative(provider,root,'send WhatsApp message using SendInput')).verification.passed,true);
});
