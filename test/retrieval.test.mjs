import test from 'node:test';
import assert from 'node:assert/strict';
import {rankRepository} from '../src/retrieval.mjs';
const file=(path,symbols=[],dependencies=[])=>({path,symbols,dependencies});
const fn=(name,parameters=[])=>({kind:'function',name,parameters});
test('rare intent and method signatures outrank unrelated high-volume files',()=>{
 // TransportInput shares no query term, so its only route into the result is the import edge.
 const files=[file('src/whatsapp.ts',[fn('sendMessage',[{name:'phoneNumber',type:'TransportInput'}])],['src/contracts.ts']),file('src/contracts.ts',[{name:'TransportInput',kind:'type'}]),...Array.from({length:40},(_,i)=>file('src/common'+i+'.ts',[fn('send')]))];
 const result=rankRepository(files,'send WhatsApp message', {limit:4});
 assert.equal(result.items[0].path,'src/whatsapp.ts');
 assert.ok(result.items.some(x=>x.path==='src/contracts.ts'));
 assert.equal(result.items.find(x=>x.path==='src/contracts.ts').reason,'dependency');
});
test('a dependency whose own declarations match the prompt is a direct intent match',()=>{
 const files=[file('src/whatsapp.ts',[fn('sendMessage',[{name:'phoneNumber',type:'SendInput'}])],['src/contracts.ts']),file('src/contracts.ts',[{name:'SendInput',kind:'type'}]),file('src/unrelated.ts',[fn('noise')])];
 const result=rankRepository(files,'send WhatsApp message',{limit:4});
 assert.equal(result.items[0].path,'src/whatsapp.ts');
 assert.equal(result.items.find(x=>x.path==='src/contracts.ts').reason,'intent-match');
 assert.ok(!result.items.some(x=>x.path==='src/unrelated.ts'));
});
test('graph ranking is deterministic, handles cycles, and enforces context budget',()=>{
 const files=[file('src/order.ts',[fn('order')],['src/payment.ts']),file('src/payment.ts',[fn('pay')],['src/order.ts']),file('src/unrelated.ts',[fn('noise')])];
 const a=rankRepository(files,'orders',{maxBytes:500});
 assert.equal(a.items[0].path,'src/order.ts');assert.ok(a.bytes<=500);
 assert.deepEqual(a,rankRepository(files,'orders',{maxBytes:500}));
 assert.equal(rankRepository(files,'unmatched').items.length,0);
});
test('inflected and base forms share a stem (cached/cache, priced/price)',()=>{
 const files=[file('src/cache.ts',[fn('cachePrice')]),file('src/other.ts',[fn('unrelated')])];
 assert.equal(rankRepository(files,'cached priced').items[0]?.path,'src/cache.ts');
 assert.equal(rankRepository(files,'caching').items[0]?.path,'src/cache.ts');
});
test('test-support files are damped below equally matching source files',()=>{
 const files=[file('tests/setup/user-request.helper.ts',[fn('createUserRequest')]),file('src/users/create-user.controller.ts',[fn('createUserRequest')])];
 assert.deepEqual(rankRepository(files,'create user request').items.map(i=>i.path),['src/users/create-user.controller.ts','tests/setup/user-request.helper.ts']);
 // Damping only lowers the lexical seed; an explicit boost still raises the file.
 const score=o=>rankRepository(files,'create user request',o).items.find(i=>i.path==='tests/setup/user-request.helper.ts').explain.score;
 assert.ok(score({boost:['tests/setup/user-request.helper.ts']})>score({}));
});
