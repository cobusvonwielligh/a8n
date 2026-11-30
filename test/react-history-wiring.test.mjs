import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,mkdir,rm,readFile,realpath,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import ts from 'typescript';
import {rewriteReactHistory,emitReactHistory} from '../src/react-history-wiring.mjs';
import {previewPersistenceScaffold as preview,applyPersistenceScaffold as apply} from '../src/persistence-scaffold.mjs';
import {rollbackNative} from '../src/native-integration.mjs';

const types='export interface Entry { id: string; bmi: string; }\n';
const storage=[
 'export const read = <T>(key: string): T | null | undefined => {',
 '  if (!localStorage) return;',
 '  try { return JSON.parse(localStorage.getItem(key) as string); } catch (err) { console.error(err); }',
 '};',
 'export const write = <T>(key: string, value: T): void => {',
 '  if (!localStorage) return;',
 '  try { return localStorage.setItem(key, JSON.stringify(value)); } catch (err) { console.error(err); }',
 '};',''
].join('\n');
const component=[
 'import * as React from "react";',
 'import { useState, useEffect } from "react";',
 'import { read, write } from "./storage";',
 'import { Entry } from "./types";',
 'export const Tracker = () => {',
 '  const initial = () => read<Entry[]>("data") || [];',
 '  const [entries, update] = useState<Entry[]>(initial);',
 '  const [chart, setChart] = useState<string[]>([]);',
 '  useEffect(() => {',
 '    write("data", entries);',
 '    setChart(entries.map(x => x.bmi));',
 '  }, [entries]);',
 '  const add = (entry: Entry) => {',
 '    const next = [...entries, entry].slice(-7);',
 '    update(next);',
 '  };',
 '  const remove = (id: string) => {',
 '    write("lastState", entries);',
 '    update(entries.filter(x => x.id !== id));',
 '  };',
 '  const undo = () => { update(read<Entry[]>("lastState") || []); };',
 '  return (<div><span>{chart.join(",")}</span><button onClick={() => add({id:"x",bmi:"24"})}>Add</button><button onClick={() => remove("x")}>Delete</button>{read("lastState") !== null ? <button onClick={undo}>Undo</button> : null}</div>);',
 '};',''
].join('\n');
const react=[
 'export function useState<T>(initial:T|(()=>T)):[T,(value:T|((previous:T)=>T))=>void];',
 'export function useRef<T>(value:T):{current:T};',
 'export function useEffect(action:()=>void|(()=>void),deps:ReadonlyArray<unknown>):void;',
 'export function createElement(...args:any[]):any;',
 'declare global { namespace JSX { interface IntrinsicElements { [name:string]:any } } }'
].join('\n');
const legacy={file:'src/types.ts',symbol:'Entry',key:'data'},wiring={component:'Tracker',state:'entries',undoKey:'lastState'};
async function fixture(t,source=component,helper=storage){
 const root=await realpath(await mkdtemp(join(tmpdir(),'a8n-history-wiring-')));
 t.after(()=>rm(root,{recursive:true,force:true}));
 execFileSync('git',['init','--quiet',root],{windowsHide:true});
 await mkdir(join(root,'src'));await mkdir(join(root,'node_modules/react'),{recursive:true});
 const app=join(root,'src/Tracker.tsx'),record=join(root,'src/types.ts'),history=join(root,'src/a8n-entries-history.ts');
 await writeFile(app,source);await writeFile(record,types);await writeFile(join(root,'src/storage.ts'),helper);
 await writeFile(join(root,'node_modules/react/package.json'),'{"types":"index.d.ts"}');await writeFile(join(root,'node_modules/react/index.d.ts'),react);
 await writeFile(join(root,'package.json'),'{"dependencies":{"react":"16.11.0"}}');
 await writeFile(join(root,'tsconfig.json'),JSON.stringify({compilerOptions:{target:'ES5',module:'ESNext',moduleResolution:'node',lib:['DOM','ES2015'],jsx:'react',strict:true,types:[]},include:['src']}));
 const options={target:ts.ScriptTarget.ES5,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Node10,lib:['lib.dom.d.ts','lib.es2015.d.ts'],jsx:ts.JsxEmit.React,strict:true,types:[]};
 return {root,app,record,history,program:ts.createProgram([app,record],options)};
}
test('bounded AST rewiring preserves chart and record retention; atomically replaces delete and undo calls',async t=>{
 const f=await fixture(t),p=rewriteReactHistory(f.program,f.app,f.record,legacy,wiring,f.history);
 assert.equal(p.before,component);
 assert.match(p.after,/const next = \[\.\.\.entries, entry\]\.slice\(-7\);/);
 assert.match(p.after,/setChart\(entries\.map\(x => x\.bmi\)\)/);
 assert.match(p.after,/return a8nHistory\.deleteRecords\(entries\.filter\(x => x\.id !== id\)\)/);
 assert.match(p.after,/return a8nHistory\.undo\(\)/);
 assert.match(p.after,/a8nHistory\.canUndo/);
 assert.doesNotMatch(p.after,/\b(read|write|update)\(/);
 assert.match(emitReactHistory('entries','lastState'),/records, undo: current\.records/);
});
test('unknown or indirect use sites and unrelated storage helpers are rejected',async t=>{
 for(const source of [component.replace('setChart(entries.map(x => x.bmi));','setChart(entries.map(x => x.bmi)); read("other");'),component.replace('update(next);','const setter = update; setter(next);'),component.replace('write("lastState", entries);','write("different", entries);')]){
   const f=await fixture(t,source);assert.throws(()=>rewriteReactHistory(f.program,f.app,f.record,legacy,wiring,f.history),{code:'E2941'});
 }
 const f=await fixture(t,component,storage.replace('JSON.stringify(value)','JSON.stringify("wrong")'));
 assert.throws(()=>rewriteReactHistory(f.program,f.app,f.record,legacy,wiring,f.history),{code:'E2941'});
});
test('application edit and generated history files participate in one reviewed transaction and rollback',async t=>{
 const {root,app}=await fixture(t);
 const request={version:1,kind:'indexeddb',anchor:'src/Tracker.tsx',language:'typescript',namespace:'bmi-test',collection:'entries',binding:'react',legacy,wiring};
 const p=await preview(root,request);
 assert.equal(p.verification.passed,true,JSON.stringify(p.verification));
 assert.equal(p.files.filter(x=>x.status==='modified').length,1);
 assert.equal(await readFile(app,'utf8'),component);
 for(const f of p.files.filter(x=>x.status==='new'))await assert.rejects(access(join(root,f.path)),{code:'ENOENT'});
 await writeFile(app,component+'// changed\n');
 await assert.rejects(apply(root,request,p.revision),{code:'E2943'});
 const fresh=await preview(root,request),result=await apply(root,request,fresh.revision);
 assert.equal(result.verification.passed,true);
 assert.match(await readFile(app,'utf8'),/useLocalRecordHistory/);
 await rollbackNative(root,result.revision);
 assert.equal(await readFile(app,'utf8'),component+'// changed\n');
 for(const f of fresh.files.filter(x=>x.status==='new'))await assert.rejects(access(join(root,f.path)),{code:'ENOENT'});
});
