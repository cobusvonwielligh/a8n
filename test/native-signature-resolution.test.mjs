import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bindPlan, createProject, projectDiagnostics } from '../src/native-check.mjs';
import { previewNative } from '../src/native-integration.mjs';

const source=`export interface Input { text: string; count: number; }
export interface TextResult { kind: 'text'; value: string; }
export interface CountResult { kind: 'count'; value: number; }
export type StringResult = string;
export type EitherResult = TextResult | CountResult;
export class Formatter {
  format(value: string): Promise<TextResult>;
  format(value: number): CountResult;
  format(value: string | number): Promise<TextResult> | CountResult { throw new Error(String(value)); }
}
export class AmbiguousFormatter {
  format(value: string): CountResult;
  format(value: string): Promise<TextResult>;
  format(value: string): CountResult | Promise<TextResult> { throw new Error(value); }
}
export class Sink { accept(value: TextResult): string { return value.value; } }
export class GenericFormatter {
  format<T>(value: T): TextResult;
  format(value: string): CountResult;
  format(value: unknown): TextResult | CountResult { throw new Error(String(value)); }
}
export class RestFormatter {
  format(value: string, ...rest: string[]): TextResult;
  format(value: string): CountResult;
  format(value: string, ...rest: string[]): TextResult | CountResult { throw new Error(value + rest.join()); }
}`;

async function setup(t){
 const root=await mkdtemp(join(tmpdir(),'a8n-signatures-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 await mkdir(join(root,'src'));
 await writeFile(join(root,'tsconfig.json'),JSON.stringify({
  compilerOptions:{strict:true,noEmit:true,target:'ES2022',module:'NodeNext',moduleResolution:'NodeNext',skipLibCheck:true},
  include:['src/**/*.ts']
 }));
 await writeFile(join(root,'src/signatures.ts'),source);
 return {root,program:createProject(root)};
}

const plan=(symbol,method,arg,output)=>({
 version:2,target:'function',name:'resolveResult',file:'src/generated.ts',
 input:{file:'src/signatures.ts',symbol:'Input'},
 ...(output?{output:{file:'src/signatures.ts',symbol:output}}:{}),
 services:[{name:'worker',file:'src/signatures.ts',symbol}],
 steps:[{id:'result',service:'worker',method,args:[arg]}],
 returns:{ref:'result',path:[]}
});
const input=(path)=>({ref:'input',path:[path]});

test('selects overloads by real argument types and preserves async/sync return facts',async t=>{
 const {root,program}=await setup(t);
 for(const [field,output,thenable] of [
  ['text','TextResult',true],
  ['count','CountResult',false]
 ]){
  const p=plan('Formatter','format',input(field),output);
  const {diagnostics,facts}=bindPlan(program,root,p);
  assert.deepEqual(diagnostics,[]);
  assert.equal(facts.steps.get('result').thenable,thenable);
  assert.equal(facts.steps.get('result').returns,output);
  const preview=await previewNative(root,p);
  assert.equal(preview.verification.passed,true,JSON.stringify(preview.diagnostics));
  assert.equal(preview.code.includes('await services.worker.format('),thenable);
  const emitted=createProject(root,new Map([[join(root,'src/generated.ts'),preview.code]]));
  assert.equal(projectDiagnostics(emitted,root).passed,true);
 }
});

test('rejects identical argument signatures even with a requested output type',async t=>{
 const {root,program}=await setup(t);
 const {diagnostics,facts}=bindPlan(program,root,plan('AmbiguousFormatter','format',input('text'),'TextResult'));
 assert.deepEqual(diagnostics,[{code:'OVERLOADED_METHOD',step:'result',method:'format',count:2}]);
 assert.equal(facts.steps.has('result'),false);
});

test('rejects identical argument signatures even with downstream type evidence',async t=>{
 const {root,program}=await setup(t);
 const p={
  ...plan('AmbiguousFormatter','format',input('text'),'TextResult'),
  services:[
   {name:'worker',file:'src/signatures.ts',symbol:'AmbiguousFormatter'},
   {name:'sink',file:'src/signatures.ts',symbol:'Sink'}
  ],
  steps:[
   {id:'result',service:'worker',method:'format',args:[input('text')]},
   {id:'accepted',service:'sink',method:'accept',args:[{ref:'result',path:[]}]}
  ],
   output:{file:'src/signatures.ts',symbol:'StringResult'},
   returns:{ref:'accepted',path:[]}
  };
 const {diagnostics,facts}=bindPlan(program,root,p);
 assert.ok(diagnostics.some(d=>d.code==='OVERLOADED_METHOD'&&d.step==='result'));
 assert.equal(facts.steps.has('result'),false);
});

test('fails closed for ambiguous, inapplicable, generic and rest overloads',async t=>{
 const {root,program}=await setup(t);
 for(const [symbol,output] of [
  ['AmbiguousFormatter','EitherResult'],
  ['GenericFormatter','TextResult'],
  ['RestFormatter','TextResult']
 ]){
  const {diagnostics}=bindPlan(program,root,plan(symbol,'format',input('text'),output));
  assert.deepEqual(diagnostics,[{code:'OVERLOADED_METHOD',step:'result',method:'format',count:2}]);
 }
 const mismatch=plan('Formatter','format',{literal:true},'TextResult');
 const {diagnostics}=bindPlan(program,root,mismatch);
 assert.deepEqual(diagnostics,[{code:'OVERLOADED_METHOD',step:'result',method:'format',count:2}]);
});

test('actual emitted-call checker disagrees with output-driven selection',async t=>{
 const {root,program}=await setup(t);
 const p=plan('AmbiguousFormatter','format',input('text'),'TextResult');
 assert.equal(bindPlan(program,root,p).diagnostics[0].code,'OVERLOADED_METHOD');
 const bad=createProject(root,new Map([[join(root,'src/generated.ts'),`import type { Input, TextResult, AmbiguousFormatter } from './signatures.js';\nexport async function f(input:Input,services:{worker:AmbiguousFormatter}):Promise<TextResult>{return await services.worker.format(input.text);}`]]));
 assert.equal(projectDiagnostics(bad,root).passed,false);
});
