import test from 'node:test';
import assert from 'node:assert/strict';
import privacy from '../extensions/vscode/cli-environment.cjs';

test('n8n keys follow both workspace and instance, with paired environment fallback', async () => {
  const a = 'https://a.example', b = 'https://b.example';
  const secrets = new Map([[privacy.secretName('/one', a), 'key-a'], ['n8nKey', 'legacy']]);
  const env = { N8N_URL: b, N8N_API_KEY: 'key-b' };
  const select = (cmd, root, url) => privacy.cliEnvironment(cmd, root, url, secrets, env);
  assert.equal((await select('n8n', '/one', a + '/')).N8N_API_KEY, 'key-a');
  assert.equal((await select('n8n', '/two', a)).N8N_API_KEY, undefined);
  assert.equal((await select('n8n', '/two', b)).N8N_API_KEY, 'key-b');
  assert.equal((await select('editor', '/one', a)).N8N_API_KEY, undefined);
});
test('command diagnostics contain a code without workflow or request values', () => {
  assert.equal(privacy.commandFailure('editor', '{"error":"E2810","message":"private node value"}'), 'A8N editor failed (E2810). Check node parameters, coordinates and connection settings.');
});

test('structured HTTP errors provide safe recovery hints even after progress output', () => {
  for (const [status, hint] of [[401,/credentials/],[403,/permissions/],[429,/quota/],[503,/unavailable/]]) {
    const stderr = 'Working privately\n' + JSON.stringify({error:'E2000',message:'private-token',details:{status}},null,2);
    const d = privacy.commandDiagnostic('prompt',stderr);
    assert.equal(d.code,'E2000');
    assert.match(d.message,hint);
    assert.doesNotMatch(d.message,/private/);
  }
});
test('unknown stderr and subprocess signals never expose raw diagnostics', () => {
  assert.doesNotMatch(privacy.commandFailure('prompt','private-token'),/private/);
  assert.match(privacy.commandDiagnostic('prompt','private-token','SIGTERM').message,/stopped unexpectedly/);
  assert.match(privacy.commandDiagnostic('editor','{"error":"E2811"}').message,/Refresh the canvas/);
});

test('unlinked n8n and native errors give actionable safe hints',()=>{for(const [code,hint] of [['E2402',/local only/],['E2901',/file or directory/],['E2902',/permissions/],['E2905',/JSON/]]){const d=privacy.commandDiagnostic('prompt',JSON.stringify({error:code,message:'private-token'}));assert.equal(d.code,code);assert.match(d.message,hint);assert.doesNotMatch(d.message,/private-token/);}assert.equal(privacy.commandDiagnostic('prompt','unknown').code,'E2900');});

test('build diagnostics provide safe conflict recovery without exposing raw paths or messages',()=>{for(const [code,reason] of [['E2300','artifact-conflict'],['E2300','manifest-conflict'],['E2300','previous-http'],['E2600','previous-context'],['E2821','previous-framework']]){const d=privacy.commandDiagnostic('build',JSON.stringify({error:code,message:'private-token',details:{reason,artifact:'private-token'}}));assert.equal(d.recovery,'new-output');assert.match(d.message,/new folder/);assert.doesNotMatch(d.message,/private-token/);}assert.equal(privacy.commandDiagnostic('build',JSON.stringify({error:'E2821',details:{reason:'unrecognised'}})).recovery,undefined);});

test('explicit target diagnostics explain ambiguity and unsupported component formats safely',()=>{
 for(const [code,reason,pattern] of [['E2820','ambiguous-framework',/one output framework/],['E2820','ambiguous-language',/not both/],['E2820','unsupported-component',/JSX and TSX/],['E2821','unsupported-framework',/no standalone adapter/]]){
  const d=privacy.commandDiagnostic('prompt',JSON.stringify({error:code,message:'private-token',details:{reason}}));
  assert.match(d.message,pattern);assert.doesNotMatch(d.message,/private-token/);
 }
});

test('missing native application contracts have an actionable diagnostic without source leakage',()=>{const d=privacy.commandDiagnostic('integrate',JSON.stringify({error:'E2940',details:{reason:'missing-native-contracts',secret:'private-token'}}));assert.match(d.message,/cannot create a missing database\/API/);assert.match(d.message,/No project files changed/);assert.doesNotMatch(d.message,/private-token/);});


test('standalone refusal recovers once, without retrying unrelated errors or cancellation', async()=>{
 const calls=[];
 const rejected=Object.assign(new Error('unsupported'),{code:'E2931'});
 const generate=async()=>{calls.push('standalone');throw rejected;};
 const recover=async()=>{calls.push('native');};
 assert.deepEqual(await privacy.generateWithRecovery({generate,recover}),{kind:'native'});
 assert.deepEqual(calls,['standalone','native']);calls.length=0;
 assert.deepEqual(await privacy.generateWithRecovery({generate,recover,isCancelled:()=>true}),{kind:'cancelled'});
 assert.deepEqual(calls,['standalone']);calls.length=0;
 assert.deepEqual(await privacy.generateWithRecovery({generate:async()=>false,recover}),{kind:'workflow',completed:false});
 assert.deepEqual(calls,[]);
 const missing=Object.assign(new Error('missing contracts'),{code:'E2940'});
 await assert.rejects(privacy.generateWithRecovery({generate,recover:async()=>{calls.push('native');throw missing;}}),e=>e===missing);
 assert.deepEqual(calls,['standalone','native']);calls.length=0;
 for(const code of ['E2000','E2204','E2202','E2501','E2403']){
  const failure=Object.assign(new Error('failure'),{code});
  await assert.rejects(privacy.generateWithRecovery({generate:async()=>{throw failure;},recover}),e=>e===failure);
 }
 assert.deepEqual(calls,[]);
});
