import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {emitBmiSnapshotWorkflow,rewriteBmiSources} from '../src/bmi-source-wiring.mjs';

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
