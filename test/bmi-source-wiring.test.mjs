import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {emitBmiSnapshotWorkflow,rewriteBmiSources,emitBmiMonitor,rewriteBmiMonitor} from '../src/bmi-source-wiring.mjs';

const code=ts.transpileModule(emitBmiSnapshotWorkflow(),{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext},reportDiagnostics:true});
const workflow=await import('data:text/javascript;base64,'+Buffer.from(code.outputText).toString('base64'));
const entry=(id)=>({id,weight:'70',height:'175',date:'2026-11-30',bmi:'22.86'});
test('BMI adapter refuses source outside the verified legacy contract',()=>{
 assert.throws(()=>rewriteBmiSources('const App = () => null;',''),{code:'E2941'});
});
test('BMI workflow preserves legacy entries, retention, deletion and repeated undo',()=>{
 const initial=Array.from({length:7},(_,i)=>entry(String(i)));
 const legacy={data:JSON.stringify(initial),lastState:JSON.stringify([entry('old')])};
 const [snapshot]=workflow.readBmiLegacy({getItem:key=>legacy[key]??null});
 const added=workflow.addBmi(snapshot,{weight:'80',height:'180',date:'today'},'new');
 assert.equal(added.entries.length,7);assert.equal(added.entries[0].id,'1');
 assert.equal(added.entries[6].bmi,'24.69');
 assert.deepEqual(added.undo,[entry('old')]);
 const deleted=workflow.deleteBmi(added,'2');
 assert.equal(deleted.entries.length,6);
 assert.deepEqual(deleted.undo,added.entries);
 assert.deepEqual(workflow.undoBmi(deleted).entries,added.entries);
 assert.deepEqual(workflow.undoBmi(workflow.undoBmi(deleted)).entries,added.entries);
 assert.equal(legacy.data,JSON.stringify(initial));
 assert.equal(legacy.lastState,JSON.stringify([entry('old')]));
 assert.deepEqual(workflow.decodeBmiSnapshot(deleted),deleted);
});
test('BMI migration rejects corrupt or duplicate data without guessing or mutating the source',()=>{
 for(const raw of ['{broken','{}',JSON.stringify([entry('x'),entry('x')]),JSON.stringify([{id:'x',weight:1}])]){
  assert.throws(()=>workflow.readBmiLegacy({getItem:key=>key==='data'?raw:null}));
 }
 assert.throws(()=>workflow.readBmiLegacy({getItem:()=>{throw Error('storage denied');}}),/storage denied/);
 assert.deepEqual(workflow.readBmiLegacy({getItem:()=>null}),[workflow.EMPTY_BMI_SNAPSHOT]);
 assert.throws(()=>workflow.decodeBmiSnapshot({id:'wrong',entries:[],undo:null}));
});

test('BMI monitor reads actual latest measurements and uses a cleaned-up five-minute timer',async()=>{
 const compiled=ts.transpileModule(emitBmiMonitor(),{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext},reportDiagnostics:true});
 assert.deepEqual(compiled.diagnostics,[]);
 const runtime=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputText).toString('base64'));
 assert.equal(runtime.latestBmi([]),null);
 assert.equal(runtime.latestBmi([{...entry('x'),height:'0'}]),null);
 assert.equal(runtime.latestBmi([{...entry('x'),weight:'120',height:'200'}]),30);
 assert.equal(runtime.latestBmi([entry('x'),{...entry('y'),weight:'100',height:'200'}]),25);
 let tick,cleared;const prior=globalThis.window;
 globalThis.window={setInterval(fn,ms){assert.equal(ms,300000);tick=fn;return 17;},clearInterval(id){cleared=id;}};
 try{
  const readings=[],stop=runtime.startBmiMonitor([{...entry('x'),weight:'120',height:'200'}],v=>readings.push(v));
  assert.deepEqual(readings,[30]);tick();assert.deepEqual(readings,[30,30]);stop();assert.equal(cleared,17);
 }finally{if(prior===undefined)delete globalThis.window;else globalThis.window=prior;}
 assert.throws(()=>rewriteBmiMonitor('const App = () => null;'),{code:'E2941'});
});
