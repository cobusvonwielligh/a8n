import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {emitLocalPersistence} from '../src/local-persistence.mjs';

const options={namespace:'bmi-calculator',collection:'entries'};
test('deterministic local persistence emits TS and runnable ESM with matching declarations',async t=>{
  const typed=emitLocalPersistence({...options,language:'typescript'});
  const js=emitLocalPersistence({...options,language:'javascript'});
  assert.deepEqual(typed,emitLocalPersistence({...options,language:'typescript'}));
  assert.deepEqual(js,emitLocalPersistence({...options,language:'javascript'}));
  assert.deepEqual(js.semantics,typed.semantics);
  assert.deepEqual(js.semantics,{kind:'indexeddb',scope:'browser-origin',remote:false,database:'a8n:bmi-calculator:entries',ordered:true,transactional:true});
  assert.match(js.code,/export function createLocalRecordStore/);
  assert.match(js.declaration,/createLocalRecordStore<T extends LocalRecord>/);
  assert.match(js.declaration,/initialize\(records: ReadonlyArray<T>\)/);
  assert.match(js.declaration,/initializeFrom\(readLegacy: \(\) => ReadonlyArray<T>\)/);
  assert.match(js.declaration,/replaceIfUnchanged\(expected: ReadonlyArray<T>/);
  const dir=await mkdtemp(join(tmpdir(),'a8n-local-db-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const tsFile=join(dir,'store.ts'),jsFile=join(dir,'store.mjs'),decl=join(dir,'store.d.mts'),consumer=join(dir,'consumer.mts');
  await writeFile(tsFile,typed.code);await writeFile(jsFile,js.code);await writeFile(decl,js.declaration);
  await writeFile(consumer,'import {createLocalRecordStore} from "./store.mjs";\nconst s=createLocalRecordStore((value:unknown)=>value as {id:string;bmi:number});\nconst r:Promise<{id:string;bmi:number}>=s.save({id:"a",bmi:23});\nconst initial:Promise<ReadonlyArray<{id:string;bmi:number}>>=s.initialize([{id:"a",bmi:23}]);\nconst migrated:Promise<ReadonlyArray<{id:string;bmi:number}>>=s.initializeFrom(()=>[{id:"a",bmi:23}]);\n// @ts-expect-error wrong lazy migration record\ns.initializeFrom(()=>[{id:"a",bmi:"bad"}]);\nconst replaced:Promise<ReadonlyArray<{id:string;bmi:number}>>=s.replaceIfUnchanged([], [{id:"a",bmi:23}]);\n// @ts-expect-error wrong migration record\ns.initialize([{id:"a",bmi:"bad"}]);\n// @ts-expect-error wrong replacement record\ns.replaceIfUnchanged([], [{id:"a",bmi:"bad"}]);\n// @ts-expect-error wrong record shape\ns.save({id:"a",bmi:"bad"});\n');
  const program=ts.createProgram([tsFile,consumer],{strict:true,noEmit:true,target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.NodeNext,moduleResolution:ts.ModuleResolutionKind.NodeNext,types:[]});
  assert.deepEqual(ts.getPreEmitDiagnostics(program).map(d=>ts.flattenDiagnosticMessageText(d.messageText,'\n')),[]);
  const module=await import(new URL('data:text/javascript;base64,'+Buffer.from(js.code).toString('base64')));
  assert.equal(typeof module.createLocalRecordStore,'function');
});
test('scaffold rejects unsupported languages, raw code and unsafe database namespaces',()=>{
  for(const input of [{language:'python'},{namespace:'../secret'},{collection:'x";fetch("evil")'},{code:'return arbitraryCode()'}]){
    assert.throws(()=>emitLocalPersistence({...options,language:'javascript',...input}));
  }
});
