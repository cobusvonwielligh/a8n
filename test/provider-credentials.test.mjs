import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createProvider, providerNames } from '../src/providers.mjs';

const secret = 'disposable-test-credential-74631';
const other = 'disposable-n8n-credential-51209';
const escaped = value => [...value].map(c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
const rejectsSecret = error => error.code === 'E2204' && !error.message.includes(secret) && !error.message.includes(other);

for (const provider of providerNames) test(provider + ' rejects known credentials before HTTP and after model reply', async t => {
    let reply = '{"ok":true}';
    const requests = [];
    const server = createServer(async (req, res) => {
        const chunks = [];
        for await (const part of req) chunks.push(part);
        requests.push({headers: req.headers, body: Buffer.concat(chunks).toString()});
        const data = provider === 'anthropic' ? {content:[{type:'text',text:reply}]} :
            provider === 'gemini' ? {candidates:[{content:{parts:[{text:reply}]}}]} :
            {choices:[{message:{content:reply}}]};
        res.writeHead(200, {'content-type':'application/json'});
        res.end(JSON.stringify(data));
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    const p = createProvider({provider, model:'proof-model', apiKey:secret,
        baseUrl:'http://127.0.0.1:' + server.address().port + '/v1', env:{N8N_API_KEY:other}});
    for (const [system, user] of [
        ['system ' + secret, 'user'],
        ['system', JSON.stringify({context:{previousDiagnostic:secret}})],
        ['system', JSON.stringify({history:[{requirements:other}]})],
        ['system', '{"context":"' + escaped(secret) + '"}'],
        ['system', JSON.stringify({context:'{"nested":"' + escaped(other) + '"}'})]
    ]) await assert.rejects(p.complete(system, user), rejectsSecret);
    assert.equal(requests.length, 0);
    assert.equal(await p.complete('system', 'Map the fields apiKey and credentials without values'), '{"ok":true}');
    assert.equal(requests.length, 1);
    const header = provider === 'anthropic' ? 'x-api-key' : provider === 'gemini' ? 'x-goog-api-key' : 'authorization';
    assert.equal(requests[0].headers[header], header === 'authorization' ? 'Bearer ' + secret : secret);
    assert.ok(!requests[0].body.includes(secret) && !requests[0].body.includes(other));
    let validated = 0;
    for (const value of [secret, other, escaped(secret), escaped(other)]) {
        reply = '{"echo":"' + value + '"}';
        await assert.rejects(p.complete('system', 'user', {validate: () => { validated++; }}), rejectsSecret);
    }
    assert.equal(validated, 0);
});

test('a cached credential echo is ignored, and a fresh echo is never cached', async t => {
    const root = await mkdtemp(join(tmpdir(), 'a8n-secret-cache-'));
    t.after(() => rm(root, {recursive:true, force:true}));
    let calls = 0, reply = '{"ok":true}';
    const p = createProvider({provider:'openai', model:'proof-model', apiKey:secret, workspace:root,
        env:{A8N_MODEL_CACHE:'on', XDG_CACHE_HOME:root},
        fetcher:async () => { calls++; return Response.json({choices:[{message:{content:reply}}]}); }});
    const options = {validate:JSON.parse};
    assert.equal(await p.complete('system', 'user', options), reply);
    const cache = join(root, 'a8nexus', 'model-v1');
    const [bucket] = await readdir(cache);
    const dir = join(cache, bucket);
    const [slot] = await readdir(dir);
    const file = join(dir, slot);
    const record = JSON.parse(await readFile(file, 'utf8'));
    await writeFile(file, JSON.stringify({...record, text:JSON.stringify({echo:secret})}));
    assert.equal(await p.complete('system', 'user', options), reply);
    assert.equal(calls, 2);
    reply = JSON.stringify({echo:secret});
    await assert.rejects(p.complete('system', 'new user', options), rejectsSecret);
    for (const name of await readdir(dir)) assert.ok(!(await readFile(join(dir, name), 'utf8')).includes(secret));
});


for (const provider of providerNames) test(provider + ' rejects non-string model content before side effects', async t => {
    const root = await mkdtemp(join(tmpdir(), 'a8n-content-type-'));
    t.after(() => rm(root, {recursive:true, force:true}));
    let requests = 0, validated = 0, serialized = 0, cacheHits = 0;
    const progress = [];
    const server = createServer((req, res) => {
        requests++;
        req.resume();
        res.writeHead(500);
        res.end('{}');
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    const p = createProvider({provider, model:'proof-model', apiKey:secret, workspace:root,
        baseUrl:'http://127.0.0.1:' + server.address().port + '/v1',
        env:{A8N_MODEL_CACHE:'on', XDG_CACHE_HOME:root, N8N_API_KEY:other},
        onCacheHit:() => { cacheHits++; }, onProgress:event => progress.push(event)});
    const invalid = [{requirements:secret}, [other], new String(secret), null, undefined, 7,
        {toJSON(){serialized++;return {secret};}},
        {get requirements(){serialized++;return other;}}];
    const options = {validate:() => { validated++; }};
    const rejectsType = error => error.code === 'E2200' && !error.message.includes(secret) && !error.message.includes(other);
    for (const value of invalid) {
        await assert.rejects(p.complete(value, 'user', options), rejectsType);
        await assert.rejects(p.complete('system', value, options), rejectsType);
    }
    assert.deepEqual([requests, validated, serialized, cacheHits], [0, 0, 0, 0]);
    assert.deepEqual(progress, []);
    assert.deepEqual(await readdir(root), []);
});
