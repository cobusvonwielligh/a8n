import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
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


test('BMI persistence and store update route to typed React integration, with failure propagation',async t=>{
 const {promptRoute,requireSupportedIntent}=await import('../src/intent.mjs');
 const root=await fixture(t,'react','hooks');
 const prompt='create new workflow for sending the BMI info to a database and using a store';
 const detected=await detectTechnologies(root);
 assert.deepEqual(promptRoute(prompt,defaultTarget(),detected),{mode:'native',framework:'react',effect:'persistence'});
 assert.throws(()=>requireSupportedIntent(prompt),{code:'E2931'});
 const cli=fileURLToPath(new URL('../bin/a8nexus.mjs',import.meta.url));
 assert.deepEqual(JSON.parse(execFileSync(process.execPath,[cli,'workspace','prompt-route','--stdin'],{cwd:root,input:prompt,encoding:'utf8'})),{mode:'native',framework:'react',effect:'persistence'});
 assert.deepEqual(promptRoute('Calculate BMI',defaultTarget(),detected),{mode:'workflow'});
 assert.deepEqual(promptRoute(prompt,defaultTarget(),{...detected,technologies:[...detected.technologies,'next']}),{mode:'native',framework:'react',effect:'persistence'});
 assert.throws(()=>promptRoute(prompt,defaultTarget(),{...detected,technologies:[...detected.technologies,'vue']}),{code:'E2820'});
 assert.deepEqual(promptRoute(prompt,{...defaultTarget(),adapter:'none'},detected),{mode:'native',framework:'none',effect:'persistence'});
 assert.deepEqual(promptRoute('Update BMI in the state store',defaultTarget(),detected),{mode:'native',framework:'react',effect:'state'});
 for(const framework of ['vue','svelte'])assert.deepEqual(promptRoute(prompt,defaultTarget(),{...detected,technologies:['typescript',framework]}),{mode:'native',framework,effect:'persistence'});
 assert.deepEqual(promptRoute(prompt,defaultTarget(),{...detected,technologies:['typescript']}),{mode:'native',framework:'none',effect:'persistence'});
 assert.deepEqual(promptRoute(prompt+' using JavaScript',defaultTarget(),detected),{mode:'native',framework:'react',effect:'persistence'});
 await writeFile(join(root,'src/api/bmi.ts'),`export interface BmiInput { bmi: number }
export interface BmiRecord { id: string; bmi: number }
export interface BmiApi { saveBmi(input: BmiInput): Promise<BmiRecord> }
export interface BmiStore { setRecord(record: BmiRecord): void }`);
 const file='src/api/bmi.ts';
 const p={version:2,target:'react-hook',name:'useSaveBmi',file:'src/hooks/save-bmi.ts',input:{file,symbol:'BmiInput'},output:{file,symbol:'BmiRecord'},services:[{name:'api',file,symbol:'BmiApi'},{name:'store',file,symbol:'BmiStore'}],steps:[{id:'saved',service:'api',method:'saveBmi',args:[{ref:'input',path:[]}]},{id:'stored',service:'store',method:'setRecord',args:[{ref:'saved',path:[]}]}],returns:{ref:'saved',path:[]}};
 const provider={complete:async(system,user)=>{const req=JSON.parse(user);assert.equal(req.requirements,prompt);assert.equal(req.project.requiredTarget,'react-hook');assert.match(system,/await it before updating an existing store/);assert.ok(req.context.items.some(x=>x.path===file));return JSON.stringify(p);}};
 const preview=await planNative(provider,root,prompt,{requiredFramework:'react'});
 assert.equal(preview.verification.passed,true,JSON.stringify(preview.verification));
 assert.match(preview.code,/await services.api.saveBmi\(input\)/);
 assert.match(preview.code,/services.store.setRecord\(saved\)/);
 assert.doesNotMatch(preview.code,/fetch\(|process\.env/);
 const events=[],input={bmi:23.4},record={id:'bmi1',bmi:23.4};
 const fakes={api:{saveBmi:async data=>{events.push(['save',data]);return record;}},store:{setRecord:data=>{events.push(['store',data]);}}};
 assert.deepEqual(await fakeRun(preview,{input,fakes}),{result:record});
 assert.deepEqual(events,[['save',input],['store',record]]);
 events.length=0;fakes.api.saveBmi=async()=>{throw Error('database failed');};
 assert.match((await fakeRun(preview,{input,fakes})).error.message,/database failed/);
 assert.deepEqual(events,[]);
 await assert.rejects(access(join(root,p.file)),{code:'ENOENT'});
});

test('effect routing covers every catalog technology in a TypeScript project',async()=>{
 const {promptRoute,requireSupportedIntent}=await import('../src/intent.mjs');
 const {technologyCatalog}=await import('../src/repo-target.mjs');
 const prompt='Save BMI to a database';
 for(const tech of technologyCatalog){
  const detected={technologies:[...new Set(['typescript',tech.id])],language:'typescript',moduleSystem:'esm'};
  const framework=['frontend','framework'].includes(tech.category)?tech.id:'none';
  assert.deepEqual(promptRoute(prompt,defaultTarget(),detected),{mode:'native',framework,effect:'persistence'},tech.id);
 }
 const detected={technologies:['typescript','angular','rxjs'],language:'typescript',moduleSystem:'esm'};
 assert.deepEqual(promptRoute('Save BMI to a database using Angular',defaultTarget(),detected),{mode:'native',framework:'angular',effect:'persistence'});
 assert.throws(()=>promptRoute('Save BMI to a database using React',defaultTarget(),detected),{code:'E2940'});
 assert.deepEqual(promptRoute(prompt,defaultTarget(),{technologies:['javascript','express'],language:'javascript'}),{mode:'native',framework:'express',effect:'persistence'});
 for(const input of ['Update BMI in the Redux store','Enqueue a BullMQ job','Save BMI using Prisma'])assert.throws(()=>requireSupportedIntent(input),{code:'E2931'});
 assert.doesNotThrow(()=>requireSupportedIntent('Only prepare a database payload'));
});

test('frameworks without dedicated emitters use verified service functions, never invented adapters',async t=>{
 const root=await fixture(t,'@angular/core','hooks');
 const prompt='Send checkout to the database using Angular';
 const p=plan('function','completeCheckout','hooks');
 const result=await planNative({complete:async(system,user)=>{const req=JSON.parse(user);assert.equal(req.project.requiredTarget,'function');assert.deepEqual(req.project.availableTargets,['function']);assert.ok(req.project.technologies.includes('angular'));assert.match(system,/framework-neutral typed service function/);return JSON.stringify(p);}},root,prompt,{requiredFramework:'angular'});
 assert.equal(result.verification.passed,true,JSON.stringify(result.verification));
 assert.equal(result.plan.target,'function');
 assert.match(result.code,/services.checkout.submit/);
 assert.doesNotMatch(result.code,/from ['"]@angular|useCallback/);
});
