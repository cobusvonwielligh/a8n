import test from 'node:test';
import assert from 'node:assert/strict';
import { replaceFile } from '../src/util.mjs';
const flaky=(failures,code)=>{let calls=0;return {move:async()=>{calls++;if(calls<=failures){const e=new Error(code);e.code=code;throw e;}return 'moved';},calls:()=>calls};};
test('Windows transient rename errors are retried a bounded number of times',async()=>{
 for(const code of ['EPERM','EACCES','EBUSY']){const f=flaky(3,code);assert.equal(await replaceFile('a','b',{platform:'win32',delay:0,move:f.move}),'moved');assert.equal(f.calls(),4);}
 const always=flaky(100,'EPERM');await assert.rejects(replaceFile('a','b',{platform:'win32',delay:0,attempts:5,move:always.move}),{code:'EPERM'});assert.equal(always.calls(),5);
});
test('other platforms and non-transient errors fail on the first attempt',async()=>{
 const linux=flaky(1,'EPERM');await assert.rejects(replaceFile('a','b',{platform:'linux',delay:0,move:linux.move}),{code:'EPERM'});assert.equal(linux.calls(),1);
 const missing=flaky(1,'ENOENT');await assert.rejects(replaceFile('a','b',{platform:'win32',delay:0,move:missing.move}),{code:'ENOENT'});assert.equal(missing.calls(),1);
});
