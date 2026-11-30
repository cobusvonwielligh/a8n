import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,realpath,access,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {previewPersistenceScaffold as preview,applyPersistenceScaffold as apply} from '../src/persistence-scaffold.mjs';
import {rollbackNative} from '../src/native-integration.mjs';

async function fixture(t,language='typescript'){
 const root=await realpath(await mkdtemp(join(tmpdir(),'a8n-persistence-')));
 t.after(()=>rm(root,{recursive:true,force:true}));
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
