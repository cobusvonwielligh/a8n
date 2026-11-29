import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bindPlan, createProject } from '../src/native-check.mjs';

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
  format(value: string): TextResult;
  format(value: string): CountResult;
  format(value: string): TextResult | CountResult { throw new Error(value); }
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
  const {diagnostics,facts}=bindPlan(program,root,plan('Formatter','format',input(field),output));
  assert.deepEqual(diagnostics,[]);
  assert.equal(facts.steps.get('result').thenable,thenable);
  assert.equal(facts.steps.get('result').returns,output);
 }
});

test('uses the declared workflow output to resolve otherwise identical overload inputs',async t=>{
 const {root,program}=await setup(t);
 const {diagnostics,facts}=bindPlan(program,root,plan('AmbiguousFormatter','format',input('text'),'TextResult'));
 assert.deepEqual(diagnostics,[]);
 assert.equal(facts.steps.get('result').returns,'TextResult');
});

test('uses a consuming method parameter as evidence for an overloaded output type',async t=>{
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
 assert.deepEqual(diagnostics,[]);
 assert.equal(facts.steps.get('result').returns,'TextResult');
 assert.equal(facts.steps.get('accepted').returns,'string');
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
