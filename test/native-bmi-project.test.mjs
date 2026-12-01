import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {promptRoute,requireSupportedIntent,bmiMonitorIntent} from '../src/intent.mjs';
import {detectTechnologies,defaultTarget} from '../src/repo-target.mjs';
import {planNative,previewNative,applyNative,rollbackNative,sourceGraphNative} from '../src/native-integration.mjs';
import {graphToPlan} from '../src/native-graph.mjs';
const prompt='create new workflow for sending the BMI info to a database and using a store';
const cli=fileURLToPath(new URL('../bin/a8nexus.mjs',import.meta.url));
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'a8n-bmi-project-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 execFileSync('git',['init','-q',root]);
 return root;
}
async function put(root,path,contents){
 const parts=path.split('/');await mkdir(join(root,...parts.slice(0,-1)),{recursive:true});
 await writeFile(join(root,...parts),contents);
}
// Minimal independent reproduction of the publicly inspected fork at
// cedffe4cfd7b55f64632e27f4aca6d9cf5555f61: CRA + React 16 + TS 3.5,
// local state and generic localStorage helpers, no database or API.
test('BMI fork-shaped project detects React and routes exact request before any graph edit; missing DB is not fabricated',async t=>{
 const root=await fixture(t),target={...defaultTarget(),adapter:'react',language:'typescript'};
 await put(root,'package.json',JSON.stringify({dependencies:{react:'16.11.0','react-scripts':'3.1.1',typescript:'3.5.3'}}));
 await put(root,'tsconfig.json',JSON.stringify({compilerOptions:{strict:true,allowJs:true,jsx:'preserve',module:'esnext',moduleResolution:'node',noEmit:true},include:['src']}));
 await put(root,'src/types.ts','export interface BmiFormValues {weight:string;height:string;date:string}\nexport interface BmiEntry extends BmiFormValues {id:string;bmi:string}\n');
 await put(root,'src/helpers/localStorage.ts','export function storeData<T>(key:string,item:T):void {localStorage.setItem(key, JSON.stringify(item));}\nexport function getData<T>(key:string):T|null {return JSON.parse(localStorage.getItem(key) || "null");}\n');
 await put(root,'src/components/App/App.tsx','import React,{useState} from "react";import {BmiEntry} from "../../types";export default function App(){const [entries,setEntries]=useState<BmiEntry[]>([]);return null;}');
 await put(root,'.a8n/workspace.json',JSON.stringify({version:1,selected:'workflow.json',profile:null,features:{},target}));
 await put(root,'workflow.json','{"name":"A8Nexus Discount API","nodes":[],"connections":{}}\n');
 const before=await readFile(join(root,'workflow.json'));
 const detected=await detectTechnologies(root);
 assert.equal(detected.language,'typescript');assert.ok(detected.technologies.includes('react'));
 const route=JSON.parse(execFileSync(process.execPath,[cli,'workspace','prompt-route','--stdin'],{cwd:root,input:prompt,encoding:'utf8'}));
 assert.deepEqual(route,{mode:'native',framework:'react',effect:'persistence'});
 assert.throws(()=>requireSupportedIntent(prompt),{code:'E2931'});
 let requested=0;
 await assert.rejects(planNative({complete:async(system,user)=>{
  requested++;const req=JSON.parse(user);assert.equal(req.project.requiredTarget,'react-hook');assert.equal(req.requirements,prompt);
  assert.ok(req.context.items.some(f=>f.path==='src/helpers/localStorage.ts'));
  assert.ok(req.context.items.some(f=>f.path==='src/types.ts'));
  assert.match(system,/not a database or an API/);
  return '{"unsupported":true}';
 }},root,prompt,{target,requiredFramework:'react'}),error=>error.code==='E2940'&&error.details?.reason==='missing-native-contracts');
 assert.equal(requested,1);assert.deepEqual(await readFile(join(root,'workflow.json')),before);
});
// Real ESM JavaScript with no tsconfig, no TS sources or package conversions.
test('JavaScript BMI workflow emits checked runnable JS, preserves failure ordering and rolls back',async t=>{
 const root=await fixture(t);
 await put(root,'package.json','{"type":"module"}');
 await put(root,'src/bmi.js',[
  'export const inputShape={bmi:0};',
  'export const recordShape={id:"",bmi:0};',
  'export const api={',
  '  /** @param {typeof inputShape} input */',
  '  async saveBmi(input){return {id:"bmi1",bmi:input.bmi};}',
  '};',
  'export const store={',
  '  /** @param {typeof recordShape} record */',
  '  setRecord(record){void record;}',
  '};'
 ].join('\n'));
 const file='src/bmi.js',p={version:2,target:'function',name:'saveBmi',file:'src/save-bmi.js',input:{file,symbol:'inputShape'},output:{file,symbol:'recordShape'},services:[{name:'api',file,symbol:'api'},{name:'store',file,symbol:'store'}],steps:[{id:'saved',service:'api',method:'saveBmi',args:[{ref:'input',path:[]}]},{id:'stored',service:'store',method:'setRecord',args:[{ref:'saved',path:[]}]}],returns:{ref:'saved',path:[]}};
 assert.deepEqual(promptRoute(prompt,defaultTarget(),await detectTechnologies(root)),{mode:'native',framework:'none',effect:'persistence'});
 const preview=await previewNative(root,p);
 assert.equal(preview.verification.passed,true,JSON.stringify({verification:preview.verification,diagnostics:preview.diagnostics}));
 assert.match(preview.code,/export async function saveBmi\(input, services\)/);
 await assert.rejects(access(join(root,p.file)),{code:'ENOENT'});
 const checkedGraph=await graphToPlan(preview.graph,root);
 assert.deepEqual(checkedGraph.diagnostics,[]);
 const applied=await applyNative(root,p,preview.revision);
 const {saveBmi}=await import(pathToFileURL(join(root,p.file)).href);
 const events=[],record={id:'bmi1',bmi:23.4},input={bmi:23.4},services={api:{saveBmi:async value=>(events.push(['api',value]),record)},store:{setRecord:value=>events.push(['store',value])}};
 assert.deepEqual(await saveBmi(input,services),record);
 assert.deepEqual(events,[['api',input],['store',record]]);
 events.length=0;services.api.saveBmi=async()=>{throw Error('database unavailable');};
 await assert.rejects(saveBmi(input,services),/database unavailable/);
 assert.deepEqual(events,[]);
 const recovered=await sourceGraphNative(root,p.file);assert.deepEqual(recovered.diagnostics,[]);
 await rollbackNative(root,applied.revision);
 await assert.rejects(access(join(root,p.file)),{code:'ENOENT'});
 await assert.rejects(access(join(root,'tsconfig.json')),{code:'ENOENT'});
 // A comment in an unattached position must not turn an any-typed parameter
 // into a verified contract. Preserve the negative guard from the failed run.
 const source=await readFile(join(root,file),'utf8');
 await writeFile(join(root,file),source.replace(/\/\*\* @param[^\n]+\n/g,''));
 const invalid=await previewNative(root,p);
 assert.equal(invalid.verification.passed,false);
 assert.ok(invalid.diagnostics.some(d=>d.code==='UNTYPED_ARGUMENT'));
});

test('composer planner offers reviewed local-only scaffold without inventing a hosted database',async t=>{
 const root=await fixture(t),target={...defaultTarget(),adapter:'react',language:'typescript'};
 await put(root,'package.json',JSON.stringify({dependencies:{react:'16.11.0','react-scripts':'3.1.1',typescript:'3.5.3'}}));
 await put(root,'tsconfig.json',JSON.stringify({compilerOptions:{target:'ES5',lib:['DOM','ES2015'],strict:true,types:[],module:'esnext'},include:['src']}));
 await put(root,'src/types.ts','export interface BmiEntry {id:string;bmi:string;weight:string;height:string;date:string;}');
 await put(root,'workflow.json','{"name":"unchanged"}');
 const scaffold={version:1,kind:'indexeddb',anchor:'src/types.ts',language:'typescript',namespace:'bmi-calculator',collection:'entries'};
 let attempts=0;
 const provider={complete:async(system,user)=>{
  attempts++;const req=JSON.parse(user);
  assert.match(system,/explicit browser-local persistence only/);
  assert.ok(req.context.items.some(f=>f.path===scaffold.anchor));
  return JSON.stringify({scaffold});
 }};
 const p=await planNative(provider,root,prompt,{target,requiredFramework:'react',offerPersistence:true});
 assert.equal(attempts,1);
 assert.equal(p.kind,'persistence-scaffold');assert.equal(p.semantics.remote,false);
 assert.equal(p.verification.passed,true);
 assert.deepEqual(p.files.map(f=>f.path),['src/a8n-entries-store.ts']);
 await assert.rejects(access(join(root,p.files[0].path)),{code:'ENOENT'});
 const a=await import('../src/persistence-scaffold.mjs');
 await a.applyPersistenceScaffold(root,p.plan,p.revision);
 assert.equal(await readFile(join(root,p.files[0].path),'utf8'),p.files[0].after);
 assert.equal(await readFile(join(root,'workflow.json'),'utf8'),'{"name":"unchanged"}');
 await rollbackNative(root,p.revision);
 await assert.rejects(access(join(root,p.files[0].path)),{code:'ENOENT'});
 for(const requirement of [prompt+' on hosted PostgreSQL',prompt+' in a remote database']){
  await assert.rejects(planNative({complete:async(system)=>{
   assert.doesNotMatch(system,/explicit browser-local persistence only/);
   return JSON.stringify({scaffold});
  }},root,requirement,{target,requiredFramework:'react',offerPersistence:true}),{code:'E2940'});
 }
 await assert.rejects(planNative({complete:async()=>JSON.stringify({scaffold:{...scaffold,anchor:'src/unknown.ts'}})},root,prompt,{target,requiredFramework:'react',offerPersistence:true}),{code:'E2940'});
});

test('source wiring proposal cannot be injected into a merely BMI-shaped project',async t=>{
 const root=await fixture(t),target={...defaultTarget(),adapter:'react',language:'typescript'};
 await put(root,'package.json',JSON.stringify({dependencies:{react:'16.11.0',typescript:'3.5.3'}}));
 await put(root,'tsconfig.json',JSON.stringify({compilerOptions:{target:'ES5',lib:['DOM','ES2015'],strict:true,types:[],module:'esnext'},include:['src']}));
 await put(root,'src/types.ts','export interface BmiEntry {id:string;bmi:string;}');
 let calls=0;
 await assert.rejects(planNative({complete:async(system,user)=>{
  calls++;
  assert.doesNotMatch(system,/verified legacy BMI application/);
  assert.equal(JSON.parse(user).project.sourceWiring,undefined);
  return JSON.stringify({sourceWiring:{version:1,kind:'bmi-react-local'}});
 }},root,prompt,{target,requiredFramework:'react',offerPersistence:true}),{code:'E2940'});
 assert.equal(calls,3);
 await assert.rejects(access(join(root,'src/a8n-bmi-workflow.ts')),{code:'ENOENT'});
});


test('native fallback routes model-discovered external requirements without weakening the compiler guard',async t=>{
 const root=await fixture(t);
 await put(root,'package.json',JSON.stringify({dependencies:{react:'16.11.0',typescript:'3.5.3'}}));
 await put(root,'src/types.ts','export interface BmiEntry {id:string;bmi:string;}');
 const implicit='Orchestrate BMI persistence via BmiEntry';
 const detected=await detectTechnologies(root);
 assert.deepEqual(promptRoute(implicit,defaultTarget(),detected),{mode:'workflow'});
 assert.deepEqual(promptRoute(implicit,defaultTarget(),detected,{nativeFallback:true}),{mode:'native',framework:'react',effect:'standalone-refused'});
 const routed=JSON.parse(execFileSync(process.execPath,[cli,'workspace','prompt-route','--stdin','--native-fallback'],{cwd:root,input:implicit,encoding:'utf8'}));
 assert.deepEqual(routed,{mode:'native',framework:'react',effect:'standalone-refused'});
 assert.throws(()=>requireSupportedIntent(prompt),{code:'E2931'});
 const empty=await fixture(t);
 assert.equal(promptRoute(prompt,defaultTarget(),await detectTechnologies(empty)).mode,'native');
});

test('browser monitoring request takes the native route and never silently drops extra requirements',async t=>{
 const root=await fixture(t);await put(root,'package.json',JSON.stringify({dependencies:{react:'16.11.0',typescript:'3.5.3'}}));
 await put(root,'src/types.ts','export interface BmiEntry {id:string;bmi:string;}');
 const request='create new workflow for updating the bmi info every 5 minutes on a shedule and checks weather you are obese. if you are obese, an alert appear on the main page';
 assert.equal(bmiMonitorIntent(request),true);
 assert.equal(bmiMonitorIntent(request+' and send a text message'),false);
 assert.deepEqual(promptRoute(request,defaultTarget(),await detectTechnologies(root)),{mode:'native',framework:'react',effect:'browser-monitor'});
 assert.throws(()=>requireSupportedIntent(request),{code:'E2931'});
 let calls=0;
 await assert.rejects(planNative({complete:async()=>{calls++;throw Error('unexpected provider call');}},root,request,{requiredFramework:'react',offerPersistence:true}),e=>e.code==='E2940'&&e.details.reason==='browser-monitor-contract-missing');
 assert.equal(calls,0);
});
