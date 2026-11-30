import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,mkdir,rm,readFile,realpath,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import ts from 'typescript';
import {emitLegacyRecordReader,normalizeLegacyRecordReader} from '../src/legacy-record-reader.mjs';
import {previewPersistenceScaffold as preview,applyPersistenceScaffold as apply} from '../src/persistence-scaffold.mjs';
import {rollbackNative} from '../src/native-integration.mjs';

const original='export interface BmiFormValues { weight: string; height: string; date: string; }\nexport interface BmiEntry extends BmiFormValues { id: string; bmi: string; }\n';
const plan={file:'src/types.ts',symbol:'BmiEntry',key:'data'};
const value={id:'one',weight:'70',height:'170',date:'2026-11-30',bmi:'24.22'};
async function fixture(t,source=original){
 const root=await realpath(await mkdtemp(join(tmpdir(),'a8n-legacy-reader-')));
 t.after(()=>rm(root,{recursive:true,force:true}));
 await mkdir(join(root,'src'));
 const input=join(root,'src/types.ts'),output=join(root,'src/a8n-entries-legacy.ts');
 await writeFile(input,source);
 const options={target:ts.ScriptTarget.ES5,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Node10,lib:['lib.dom.d.ts','lib.es2015.d.ts'],strict:true,types:[],noEmit:true};
 const program=ts.createProgram([input],options);
 return {root,input,output,program,options};
}
test('inherits and validates actual BMI scalar fields without writing legacy storage',async t=>{
 const f=await fixture(t);
 const result=emitLegacyRecordReader(f.program,f.input,f.output,plan);
 assert.deepEqual(result.fields.map(x=>x.name),['bmi','date','height','id','weight']);
 await writeFile(f.output,result.code);
 const verification=ts.getPreEmitDiagnostics(ts.createProgram([f.input,f.output],f.options));
 assert.deepEqual(verification.map(d=>d.code),[]);
 const js=ts.transpileModule(result.code,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext}}).outputText;
 const reader=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
 let raw=JSON.stringify([{...value,extra:'preserve'}]),reads=0;
 const storage={getItem(key){assert.equal(key,'data');reads++;return raw;},setItem(){assert.fail('read-only');},removeItem(){assert.fail('read-only');}};
 assert.deepEqual(reader.readLegacyRecords(storage),[{...value,extra:'preserve'}]);
 assert.equal(reads,1);assert.equal(raw,JSON.stringify([{...value,extra:'preserve'}]));
 raw=null;assert.deepEqual(reader.readLegacyRecords(storage),[]);
 for(const invalid of ['null','{','{}',JSON.stringify([{...value,bmi:24}]),JSON.stringify([{...value,id:''}]),JSON.stringify([value,value]),JSON.stringify([{id:'one'}])]){
   raw=invalid;assert.throws(()=>reader.readLegacyRecords(storage));
 }
 assert.throws(()=>reader.readLegacyRecords({getItem(){throw Error('denied');}}),/denied/);
});
test('unsupported record shapes and arbitrary request fields are rejected',async t=>{
 for(const source of [
  'export interface BmiEntry { id: string; bmi?: string }',
  'export interface BmiEntry { id: number }',
  'export interface BmiEntry { id: string; bmi: string | number }',
  'export interface BmiEntry { id: string; child: { value: string } }',
  'export interface BmiEntry<T> { id: string; value: T }',
  'export interface BmiEntry { id: string; [name: string]: string }',
  'interface BmiEntry { id: string }'
 ]){
   const f=await fixture(t,source);
   assert.throws(()=>emitLegacyRecordReader(f.program,f.input,f.output,plan),{code:'E2941'});
 }
 for(const change of [{file:'../types.ts'},{symbol:'x;evil()'},{key:'x"y'},{code:'injected'}])assert.throws(()=>normalizeLegacyRecordReader({...plan,...change}));
});
test('legacy reader is part of reviewed create-only scaffold and rollback',async t=>{
 const {root,input}=await fixture(t);
 execFileSync('git',['init','--quiet',root],{windowsHide:true});
 await writeFile(join(root,'package.json'),JSON.stringify({dependencies:{react:'16.11.0'}}));
 await mkdir(join(root,'node_modules/react'),{recursive:true});
 await writeFile(join(root,'node_modules/react/package.json'),'{"types":"index.d.ts"}');
 await writeFile(join(root,'node_modules/react/index.d.ts'),[
 'export function useState<T>(initial:T|(()=>T)):[T,(value:T|((previous:T)=>T))=>void];',
 'export function useRef<T>(value:T):{current:T};',
 'export function useEffect(action:()=>void|(()=>void),deps:ReadonlyArray<unknown>):void;'
 ].join('\n'));
 await writeFile(join(root,'tsconfig.json'),JSON.stringify({compilerOptions:{target:'ES5',module:'ESNext',moduleResolution:'node',lib:['DOM','ES2015'],strict:true,types:[]},include:['src']}));
 const request={version:1,kind:'indexeddb',anchor:plan.file,language:'typescript',namespace:'bmi-calculator',collection:'entries',binding:'react',legacy:plan};
 const p=await preview(root,request);
 assert.equal(p.verification.passed,true,JSON.stringify(p.verification));
 assert.deepEqual(p.files.map(x=>x.path),['src/a8n-entries-store.ts','src/a8n-entries-react.ts','src/a8n-entries-legacy.ts']);
 for(const f of p.files)await assert.rejects(access(join(root,f.path)),{code:'ENOENT'});
 await writeFile(input,original+'// updated\n');
 await assert.rejects(apply(root,request,p.revision),{code:'E2943'});
 const fresh=await preview(root,request);
 const a=await apply(root,request,fresh.revision);
 assert.equal(a.verification.passed,true);
 assert.match(await readFile(join(root,'src/a8n-entries-legacy.ts'),'utf8'),/readLegacyRecords/);
 await rollbackNative(root,a.revision);
 for(const f of fresh.files)await assert.rejects(access(join(root,f.path)),{code:'ENOENT'});
 assert.equal(await readFile(input,'utf8'),original+'// updated\n');
});

test('number and boolean primitives are accepted but nonfinite values and coercions are rejected',async t=>{
 const f=await fixture(t,'export type BmiEntry = { id: string; active: boolean; total: number };');
 const result=emitLegacyRecordReader(f.program,f.input,f.output,plan);
 assert.deepEqual(result.fields,[{name:'active',kind:'boolean'},{name:'id',kind:'string'},{name:'total',kind:'number'}]);
 await writeFile(f.output,result.code);
 assert.deepEqual(ts.getPreEmitDiagnostics(ts.createProgram([f.input,f.output],f.options)).map(d=>d.code),[]);
 const js=ts.transpileModule(result.code,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext}}).outputText;
 const reader=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
 assert.deepEqual(reader.decodeLocalRecord({id:'one',active:false,total:0}),{id:'one',active:false,total:0});
 for(const invalid of [{id:'one',active:0,total:1},{id:'one',active:true,total:'1'},{id:'one',active:true,total:Infinity},{id:'one',active:true,total:NaN}])assert.throws(()=>reader.decodeLocalRecord(invalid));
});
