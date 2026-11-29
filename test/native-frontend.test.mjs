import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {previewNative,applyNative,sourceGraphNative,rollbackNative,planNative} from '../src/native-integration.mjs';
import {fakeRun} from '../src/native-verify.mjs';
import {detectTechnologies,nativeTargetPreferences,defaultTarget} from '../src/repo-target.mjs';

const targets=[['react','react-hook','useCheckout','hooks'],['vue','vue-composable','useCheckout','composables'],['svelte','svelte-controller','createCheckout','lib']];
async function fixture(t,framework,folder){
 const root=await mkdtemp(join(tmpdir(),'a8n-frontend-'));t.after(()=>rm(root,{recursive:true,force:true}));
 execFileSync('git',['init','-q',root]);
 await mkdir(join(root,'src',folder),{recursive:true});await mkdir(join(root,'src/api'),{recursive:true});await mkdir(join(root,'types'));
 await writeFile(join(root,'package.json'),JSON.stringify({type:'module',dependencies:{[framework]:'1.0.0'}}));
 await writeFile(join(root,'tsconfig.json'),JSON.stringify({compilerOptions:{strict:true,noUnusedLocals:true,noUnusedParameters:true,target:'ES2022',module:'NodeNext',moduleResolution:'NodeNext',paths:{react:['./types/react.d.ts']}},include:['src/**/*.ts','types/**/*.d.ts']}));
 // A signature fixture, not a real React runtime. The separate fake harness
 // verifies callback invocation and call order without loading project code.
 await writeFile(join(root,'types/react.d.ts'),'export declare function useCallback<T extends (...args: never[]) => unknown>(callback:T,deps:readonly unknown[]):T;');
 await writeFile(join(root,'src/api/checkout.ts'),`export interface CheckoutInput { amount: number; customerId: string }
export interface Receipt { id: string }
export interface CheckoutApi {
  quote: (amount: number) => number;
  submit(customerId: string, total: number): Promise<Receipt>;
}`);
 return root;
}
function plan(target,name,folder){return {version:2,target,name,file:'src/'+folder+'/checkout.ts',input:{file:'src/api/checkout.ts',symbol:'CheckoutInput'},output:{file:'src/api/checkout.ts',symbol:'Receipt'},services:[{name:'checkout',file:'src/api/checkout.ts',symbol:'CheckoutApi'}],steps:[{id:'total',service:'checkout',method:'quote',args:[{ref:'input',path:['amount']}]},{id:'receipt',service:'checkout',method:'submit',args:[{ref:'input',path:['customerId']},{ref:'total',path:[]}]}],returns:{ref:'receipt',path:[]}};}
for(const [framework,target,name,folder] of targets)test(framework+' native client operation binds existing interface and synchronizes source',async t=>{
 const root=await fixture(t,framework,folder),p=plan(target,name,folder);
 const prefs=nativeTargetPreferences(defaultTarget(),await detectTechnologies(root));
 assert.equal(prefs.preferredTarget,target);assert.ok(prefs.availableTargets.includes(target));
 const preview=await previewNative(root,p);
 assert.equal(preview.verification.passed,true,JSON.stringify({verification:preview.verification,diagnostics:preview.diagnostics}));
 assert.match(preview.code,/const total = services.checkout.quote\(input.amount\)/);
 assert.match(preview.code,/await services.checkout.submit\(input.customerId, total\)/);
 assert.match(preview.code,/import type .*CheckoutApi/);
 assert.doesNotMatch(preview.code,/fetch\(|new CheckoutApi|process.env/);
 if(framework==='react'){assert.match(preview.code,/import \{ useCallback \} from 'react'/);assert.match(preview.code,/\}, \[services\]\)/);}else assert.doesNotMatch(preview.code,/useCallback|from 'react'/);
 const calls=[],fakes={checkout:{quote:amount=>(calls.push(['quote',amount]),amount-1),submit:async(id,total)=>(calls.push(['submit',id,total]),{id})}};
 assert.deepEqual(await fakeRun(preview,{input:{amount:20,customerId:'c1'},fakes}),{result:{id:'c1'}});
 assert.deepEqual(calls,[['quote',20],['submit','c1',19]]);
 const invalid=structuredClone(p);invalid.steps[0].args[0].path=['customerId'];assert.equal((await previewNative(root,invalid)).verification.passed,false);
 const applied=await applyNative(root,p,preview.revision);
 assert.equal(await readFile(join(root,p.file),'utf8'),preview.code);
 const recovered=await sourceGraphNative(root,p.file);assert.deepEqual(recovered.diagnostics,[]);assert.equal(recovered.preview.plan.target,target);
 await rollbackNative(root,applied.revision);await assert.rejects(access(join(root,p.file)),{code:'ENOENT'});
});
test('frontend planner receives native target and keeps existing client contracts',async t=>{
 const root=await fixture(t,'vue','composables'),p=plan('vue-composable','useCheckout','composables');
 const provider={complete:async(system,user)=>{const request=JSON.parse(user);assert.equal(request.project.preferredTarget,'vue-composable');assert.ok(request.project.availableTargets.includes('vue-composable'));assert.match(system,/never invoke hooks inside async callbacks/i);assert.ok(request.context.items.some(i=>i.path==='src/api/checkout.ts'));return JSON.stringify(p);}};
 const result=await planNative(provider,root,'create a checkout composable using CheckoutApi and CheckoutInput');assert.equal(result.verification.passed,true);
});

test('explicit React context rejects a generic native plan then retries with a hook',async t=>{
 const root=await fixture(t,'react','hooks'),p=plan('react-hook','useCheckout','hooks');let calls=0;
 const provider={complete:async(system,user)=>{calls++;const request=JSON.parse(user);assert.equal(request.project.requiredTarget,'react-hook');if(calls===1)return 'not JSON';if(calls===2)return JSON.stringify({...p,target:'function',name:'checkout'});return '\x60\x60\x60json\n'+JSON.stringify(p)+'\n\x60\x60\x60';}};
 const result=await planNative(provider,root,'Create checkout in the context of React using TypeScript and CheckoutApi and CheckoutInput');
 assert.equal(calls,3);assert.equal(result.plan.target,'react-hook');assert.match(result.code,/useCallback/);
});
