import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,realpath,access,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {previewPersistenceScaffold as preview,applyPersistenceScaffold as apply} from '../src/persistence-scaffold.mjs';
import {rollbackNative} from '../src/native-integration.mjs';

async function fixture(t,language='typescript',{git=true}={}){
 const root=await realpath(await mkdtemp(join(tmpdir(),'a8n-persistence-')));
 t.after(()=>rm(root,{recursive:true,force:true}));
 if(git)execFileSync('git',['init','--quiet',root],{windowsHide:true});
 await mkdir(join(root,'src'));
 const anchor=language==='typescript'?'src/types.ts':'src/types.mjs';
 const source=language==='typescript'?'export interface BmiEntry { id: string; bmi: string; }\n':'export const shape = {id:"",bmi:""};\n';
 await writeFile(join(root,anchor),source);
 if(language==='typescript')await writeFile(join(root,'tsconfig.json'),JSON.stringify({compilerOptions:{target:'ES5',module:'ESNext',lib:['DOM','ES2015'],strict:true,types:[]},include:['src']}));
 else await writeFile(join(root,'package.json'),JSON.stringify({type:'module'}));
 await writeFile(join(root,'workflow.json'),'{"unchanged":true}');
 return {root,anchor,source,plan:{version:1,kind:'indexeddb',anchor,language,namespace:'bmi-calculator',collection:'entries'}};
}
test('TS scaffold uses a reviewed create-only transaction and rolls back byte-exactly',async t=>{
 const {root,anchor,source,plan}=await fixture(t),p=await preview(root,plan);
 assert.equal(p.verification.passed,true,JSON.stringify(p.verification));
 assert.equal(p.semantics.remote,false);
 assert.deepEqual(p.files.map(f=>f.path),['src/a8n-entries-store.ts']);
 await assert.rejects(access(join(root,p.files[0].path)),{code:'ENOENT'});
 const result=await apply(root,plan,p.revision);
 assert.equal(result.verification.passed,true);
 assert.equal(await readFile(join(root,p.files[0].path),'utf8'),p.files[0].after);
 assert.equal(await readFile(join(root,anchor),'utf8'),source);
 assert.equal(await readFile(join(root,'workflow.json'),'utf8'),'{"unchanged":true}');
 const undone=await rollbackNative(root,result.revision);
 assert.deepEqual(undone.removed,[p.files[0].path]);
 await assert.rejects(access(join(root,p.files[0].path)),{code:'ENOENT'});
 assert.equal(await readFile(join(root,anchor),'utf8'),source);
});
test('JS scaffold creates both ESM and declaration without creating tsconfig',async t=>{
 const {root,plan}=await fixture(t,'javascript'),p=await preview(root,plan);
 assert.equal(p.verification.passed,true,JSON.stringify(p.verification));
 assert.deepEqual(p.files.map(f=>f.path),['src/a8n-entries-store.mjs','src/a8n-entries-store.d.mts']);
 const a=await apply(root,plan,p.revision);
 assert.equal(a.verification.passed,true);
 await assert.rejects(access(join(root,'tsconfig.json')),{code:'ENOENT'});
 const m=await import('data:text/javascript;base64,'+Buffer.from(await readFile(join(root,p.files[0].path),'utf8')).toString('base64'));
 assert.equal(typeof m.createLocalRecordStore,'function');
 await rollbackNative(root,p.revision);
 for(const f of p.files)await assert.rejects(access(join(root,f.path)),{code:'ENOENT'});
});
test('invalid storage mode, missing anchors, unsafe paths and language mismatches reject',async t=>{
 const {root,plan}=await fixture(t);
 for(const change of [{kind:'postgres'},{anchor:'../outside.ts'},{anchor:'src/missing.ts'},{language:'javascript'},{collection:'../outside'},{code:'arbitrary code'}])await assert.rejects(preview(root,{...plan,...change}));
});
test('stale revision, source modification and filename collisions cannot overwrite',async t=>{
 const {root,anchor,source,plan}=await fixture(t),p=await preview(root,plan);
 await assert.rejects(apply(root,plan,'0'.repeat(64)),{code:'E2943'});
 await writeFile(join(root,anchor),source+'// modified\n');
 await assert.rejects(apply(root,plan,p.revision),{code:'E2943'});
 const refreshed=await preview(root,plan);
 await writeFile(join(root,refreshed.files[0].path),'// existing code');
 await assert.rejects(apply(root,plan,refreshed.revision),{code:'E2945'});
 assert.equal(await readFile(join(root,refreshed.files[0].path),'utf8'),'// existing code');
});
test('post-apply project failure rolls back new scaffold files',async t=>{
 const {root,plan}=await fixture(t),p=await preview(root,plan);
 await assert.rejects(apply(root,plan,p.revision,{onWritten:()=>writeFile(join(root,'src','invalid.ts'),'const bad: number = "invalid";')}),{code:'E2944'});
 for(const f of p.files)await assert.rejects(access(join(root,f.path)),{code:'ENOENT'});
 assert.equal(await readFile(join(root,'src','invalid.ts'),'utf8'),'const bad: number = "invalid";');
});
test('cancelled multi-file JavaScript apply removes both outputs',async t=>{
 const {root,plan}=await fixture(t,'javascript'),p=await preview(root,plan),ctrl=new AbortController();
 await assert.rejects(apply(root,plan,p.revision,{signal:ctrl.signal,onWritten:()=>ctrl.abort()}),{name:'AbortError'});
 for(const f of p.files)await assert.rejects(access(join(root,f.path)),{code:'ENOENT'});
});
test('symlinked source anchor cannot redirect scaffold outside indexed source',async t=>{
 const {root,plan}=await fixture(t);
 await mkdir(join(root,'private'));
 await writeFile(join(root,'private','types.ts'),'export type X = string;');
 try{await symlink(join(root,'private'),join(root,'redirect'),process.platform==='win32'?'junction':'dir');}
 catch(e){if(['EPERM','EACCES','ENOSYS'].includes(e.code)){t.skip('Symlinks unavailable');return;}throw e;}
 await assert.rejects(preview(root,{...plan,anchor:'redirect/types.ts'}));
 await assert.rejects(access(join(root,'private','a8n-entries-store.ts')),{code:'ENOENT'});
});

test('Git scope is required and ignored source anchors are never accepted',async t=>{
 const {root,plan}=await fixture(t,'typescript',{git:false});
 await assert.rejects(preview(root,plan),{code:'E2945',message:/requires a Git project index/});
 execFileSync('git',['init','--quiet',root],{windowsHide:true});
 await writeFile(join(root,'.gitignore'),'src/types.ts\n');
 await assert.rejects(preview(root,plan),{code:'E2945',message:/unavailable in the project index/});
 await assert.rejects(access(join(root,'src','a8n-entries-store.ts')),{code:'ENOENT'});
 await writeFile(join(root,'.gitignore'),'');
 assert.equal((await preview(root,plan)).verification.passed,true);
});
test('CLI requires explicit approval and applies the reviewed scaffold revision',async t=>{
 const {root,plan}=await fixture(t,'javascript');
 const cli=fileURLToPath(new URL('../bin/a8nexus.mjs',import.meta.url));
 const run=(args,data)=>spawnSync(process.execPath,[cli,'integration',...args],{cwd:root,input:JSON.stringify(data),encoding:'utf8',timeout:60000,windowsHide:true});
 const previewed=run(['persistence-preview','--stdin'],plan);
 assert.equal(previewed.status,0,previewed.stderr);
 const p=JSON.parse(previewed.stdout);
 assert.equal(p.verification.passed,true,JSON.stringify(p.verification));
 const data={plan,revision:p.revision};
 const rejected=run(['persistence-apply','--stdin'],data);
 assert.notEqual(rejected.status,0);
 await assert.rejects(access(join(root,p.files[0].path)),{code:'ENOENT'});
 const applied=run(['persistence-apply','--stdin','--yes'],data);
 assert.equal(applied.status,0,applied.stderr);
 assert.equal(JSON.parse(applied.stdout).verification.passed,true);
 const rolled=run(['rollback','--stdin','--yes'],{revision:p.revision});
 assert.equal(rolled.status,0,rolled.stderr);
 for(const f of p.files)await assert.rejects(access(join(root,f.path)),{code:'ENOENT'});
});

test('optional React scaffold generates a typed binding in the same reviewed transaction',async t=>{
 const {root,plan}=await fixture(t);
 const request={...plan,binding:'react'};
 await assert.rejects(preview(root,request),{code:'E2941'});
 await writeFile(join(root,'package.json'),JSON.stringify({dependencies:{react:'16.11.0'}}));
 // Minimal declaration fixture for compile-time verification; real React and
 // IndexedDB execution are checked separately in the Chromium proof.
 await mkdir(join(root,'node_modules','react'),{recursive:true});
 await writeFile(join(root,'node_modules','react','package.json'),'{"types":"index.d.ts"}');
 await writeFile(join(root,'node_modules','react','index.d.ts'),[
 'export function useState<T>(initial:T|(()=>T)):[T,(value:T|((previous:T)=>T))=>void];',
 'export function useRef<T>(value:T):{current:T};',
 'export function useEffect(action:()=>void|(()=>void),deps:ReadonlyArray<unknown>):void;'
 ].join('\n'));
 await writeFile(join(root,'tsconfig.json'),JSON.stringify({compilerOptions:{target:'ES5',module:'ESNext',moduleResolution:'node',lib:['DOM','ES2015'],strict:true,types:[]},include:['src']}));
 const p=await preview(root,request);
 assert.equal(p.verification.passed,true,JSON.stringify(p.verification));
 assert.deepEqual(p.files.map(f=>f.path),['src/a8n-entries-store.ts','src/a8n-entries-react.ts']);
 assert.match(p.files[1].after,/useLocalRecords/);
 const a=await apply(root,request,p.revision);
 assert.equal(a.verification.passed,true);
 await rollbackNative(root,p.revision);
 for(const f of p.files)await assert.rejects(access(join(root,f.path)),{code:'ENOENT'});
});

for(const framework of ['vue','svelte'])test(framework+' binding is explicit, detected and rollback-safe',async t=>{
 const {root,plan}=await fixture(t);
 const request={...plan,binding:framework};
 await assert.rejects(preview(root,request),{code:'E2941'});
 await writeFile(join(root,'package.json'),JSON.stringify({dependencies:{[framework]:'1.0.0'}}));
 if(framework==='vue'){
  await mkdir(join(root,'node_modules','vue'),{recursive:true});
  await writeFile(join(root,'node_modules','vue','package.json'),'{"types":"index.d.ts"}');
  await writeFile(join(root,'node_modules','vue','index.d.ts'),[
   'export interface ShallowRef<T>{value:T}',
   'export function shallowRef<T>(value:T):ShallowRef<T>;',
   'export function onMounted(fn:()=>void):void;',
   'export function onUnmounted(fn:()=>void):void;'
  ].join('\n'));
 }
 await writeFile(join(root,'tsconfig.json'),JSON.stringify({compilerOptions:{target:'ES5',module:'ESNext',moduleResolution:'node',lib:['DOM','ES2015'],strict:true,types:[]},include:['src']}));
 const p=await preview(root,request);
 assert.equal(p.verification.passed,true,JSON.stringify(p.verification));
 assert.deepEqual(p.files.map(f=>f.path),['src/a8n-entries-store.ts','src/a8n-entries-'+framework+'.ts']);
 assert.match(p.files[1].after,/createLocalRecordsController/);
 await apply(root,request,p.revision);
 await rollbackNative(root,p.revision);
 for(const f of p.files)await assert.rejects(access(join(root,f.path)),{code:'ENOENT'});
});
