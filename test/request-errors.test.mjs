import test from 'node:test';
import assert from 'node:assert/strict';
import { endpoint, requestJson } from '../src/util.mjs';
import { createProvider } from '../src/providers.mjs';

const url = 'https://example.invalid/v1?secret=private-query';
for (const [status, hint] of [[400,/request configuration/],[401,/credentials/],[403,/permissions/],[404,/resource or model/],[429,/Rate limit/],[500,/service unavailable/],[503,/service unavailable/]]) {
  test('HTTP '+status+' has safe actionable diagnostics without retries', async () => {
    let calls = 0;
    await assert.rejects(requestJson(url, {}, async () => {
      calls++;
      return new Response('private-response-body', { status });
    }), error => {
      assert.equal(error.code, 'E2000');
      assert.deepEqual(error.details, { status });
      assert.match(error.message, hint);
      assert.doesNotMatch(error.message, /private-query|private-response-body/);
      return true;
    });
    assert.equal(calls, 1);
  });
}
test('network failure does not reveal transport exception data', async () => {
  await assert.rejects(requestJson(url, {}, async () => { throw new Error('private-transport-token'); }), error => {
    assert.equal(error.code,'E2002');
    assert.match(error.message,/connection/);
    assert.doesNotMatch(error.message,/private-/);
    return true;
  });
});
test('non-JSON and aborted response bodies have distinct outcomes', async () => {
  await assert.rejects(requestJson(url, {}, async () => new Response('private-invalid-json')), {code:'E2003'});
  const controller = new AbortController();
  await assert.rejects(requestJson(url, {signal:controller.signal}, async () => ({
    ok:true, async json(){ controller.abort(); return {}; }
  })), {name:'AbortError'});
});
test('invalid endpoint does not echo URL or credentials', () => {
  assert.throws(() => endpoint('private-invalid-url'), error => error.code==='E2001' && !error.message.includes('private'));
});
for (const [provider, payload] of [['anthropic',{content:{}}],['gemini',{candidates:[{content:{parts:{}}}]}],['ollama',null],['ollama',{choices:[]}]]) {
  test(provider+' malformed response '+JSON.stringify(payload)+' returns a stable error', async () => {
    const p=createProvider({provider,model:'test',apiKey:'private-key',env:{},fetcher:async()=>Response.json(payload)});
    await assert.rejects(p.complete('system','user'), {code:'E2201'});
  });
}

test('Anthropic Messages request uses configured model and secure header, then reports response activity',async()=>{const events=[];const p=createProvider({provider:'anthropic',model:'fixture-haiku',apiKey:'fixture-secret',env:{},onProgress:s=>events.push(s),fetcher:async(url,opts)=>{assert.equal(url,'https://api.anthropic.com/v1/messages');assert.equal(opts.headers['x-api-key'],'fixture-secret');const body=JSON.parse(opts.body);assert.equal(body.model,'fixture-haiku');assert.equal(body.system,'system');assert.equal(body.messages[0].content,'user');return Response.json({content:[{type:'text',text:'OK'}]});}});assert.equal(await p.complete('system','user'),'OK');assert.deepEqual(events,['Sending model request; waiting for response','Provider responded; validating response']);});

test('Anthropic output truncation is distinguished from malformed JSON',async()=>{const p=createProvider({provider:'anthropic',model:'fixture',apiKey:'fixture-private-credential',env:{},fetcher:async()=>Response.json({stop_reason:'max_tokens',content:[{type:'text',text:'partial'}]})});await assert.rejects(p.complete('system','user'),{code:'E2203'});});
