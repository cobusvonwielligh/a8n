import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compile, analyse, N8nBridge, syncState, syncStatus, createProvider, synthesize, buildFile, verifyFile, scanContext } from '../src/index.mjs';
const example = new URL('../examples/discount/workflow.json', import.meta.url);
const fixture = new URL('../examples/discount/fixtures.json', import.meta.url);
const w = JSON.parse(await readFile(example, 'utf8'));
const clone = () => structuredClone(w);
const execute = async (source) => (await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))).runWorkflow;
test('native output deterministic', () => assert.deepEqual(compile(w), compile(clone())));
test('five independent acceptance fixtures', async () => { const r = await verifyFile(example, fixture); assert.equal(r.mode, 'native-acceptance-only'); assert.equal(r.passed, true); assert.equal(r.results.length, 5); });
test('editor modification changes generated semantics', async () => { const x = clone(); x.nodes.find(n => n.type.endsWith('.if')).parameters.conditions.conditions[0].rightValue = 2000; const run = await execute(compile(x).js); assert.equal(run({ body: { amount: 1500 } }).body.discount, 0); assert.equal(run({ body: { amount: 2500 } }).body.discount, 250); });
test('unknown node version fails', () => { const x = clone(); x.nodes[0].typeVersion = 99; assert.throws(() => compile(x), { code: 'E1100' }); });
test('arbitrary expression rejected', () => { const x = clone(); x.nodes[1].parameters.conditions.conditions[0].leftValue = '={{ process.exit(1) }}'; assert.throws(() => compile(x), { code: 'E1200' }); });
test('non-body webhook access rejected', () => { const x = clone(); x.nodes[1].parameters.conditions.conditions[0].leftValue = '={{ $json.headers.foo }}'; assert.throws(() => analyse(x), { code: 'E1202' }); });
test('unknown config fails closed', () => { const x = clone(); x.nodes[2].parameters.includeOtherFields = true; assert.throws(() => compile(x), { code: 'E1101' }); });
test('cycle rejected', () => { const x = clone(); x.connections['Return Apply discount'] = { main: [[{ node: 'Order received', type: 'main', index: 0 }]] }; assert.throws(() => compile(x), { code: 'E1400' }); });
test('missing data fails explicitly', async () => { const run = await execute(compile(w).js); assert.throws(() => run({ body: {} }), /Missing property/); });
test('unrelated output protected', async () => { const dir = await mkdtemp(join(tmpdir(), 'nexus-')); try {
    await writeFile(join(dir, 'workflow.ts'), 'handwritten');
    await assert.rejects(buildFile(example, dir), { code: 'E2300' });
}
finally {
    await rm(dir, { recursive: true, force: true });
} });
test('sync detects concurrent local and editor changes', () => { const b = { url: 'http://localhost:5678', editor: id => `http://localhost:5678/workflow/${id}` }; const r = { ...clone(), id: '7' }; const s = syncState(b, w, r); const l = clone(); l.name = 'local'; r.name = 'remote'; assert.equal(syncStatus(l, r, s), 'conflict'); assert.equal(syncStatus(w, r, s), 'remote-changed'); assert.equal(syncStatus(l, { ...w, id: '7' }, s), 'local-changed'); });
test('public n8n API create and round trip', async () => { const calls = []; let remote; const bridge = new N8nBridge({ url: 'http://localhost:5678', apiKey: 'fake', fetcher: async (url, opts) => { calls.push([url, opts]); assert.equal(opts.headers['X-N8N-API-KEY'], 'fake'); if (opts.method === 'POST') {
        remote = { ...JSON.parse(opts.body), id: '123', active: false };
        return Response.json({ id: '123' });
    } return Response.json(remote); } }); const r = await bridge.create(w); assert.equal(r.id, '123'); assert.equal(calls.length, 2); assert.equal(bridge.editor(r.id), 'http://localhost:5678/workflow/123'); });
test('active workflow protected', async () => { const bridge = new N8nBridge({ url: 'http://localhost:5678', apiKey: 'fake', fetcher: async () => Response.json({ ...w, id: '1', active: true }) }); await assert.rejects(bridge.update('1', w, 'hash'), { code: 'E2102' }); });
test('stale revision protected', async () => { const bridge = new N8nBridge({ url: 'http://localhost:5678', apiKey: 'fake', fetcher: async () => Response.json({ ...w, id: '1', active: false }) }); await assert.rejects(bridge.update('1', w, 'hash'), { code: 'E2103' }); });
for (const provider of ['openai', 'anthropic', 'gemini', 'openrouter', 'ollama', 'compatible'])
    test(`${provider} adapter request/response`, async () => { const p = createProvider({ provider, model: 'test', apiKey: 'fake', ...(provider === 'compatible' ? { baseUrl: 'https://example.com/v1' } : {}), fetcher: async (url, opts) => { assert.equal(opts.method, 'POST'); const payload = JSON.parse(opts.body); if (provider === 'anthropic') {
            assert.equal(opts.headers['x-api-key'], 'fake');
            return Response.json({ content: [{ type: 'text', text: 'ok' }] });
        } if (provider === 'gemini') {
            assert.equal(opts.headers['x-goog-api-key'], 'fake');
            return Response.json({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] });
        } assert.equal(payload.model, 'test'); return Response.json({ choices: [{ message: { content: 'ok' } }] }); } }); assert.equal(await p.complete('sys', 'user'), 'ok'); });
test('synthesis retries invalid JSON then returns compatible graph', async () => { let n = 0; const p = { complete: async () => ++n === 1 ? 'bad' : JSON.stringify(w) }; assert.deepEqual(await synthesize(p, { prompt: 'discount', example: w }), w); assert.equal(n, 2); });
test('reference comparator rejects differences', async () => { const r = await verifyFile(example, fixture, { referenceUrl: 'http://localhost:5678/webhook/demo', fetcher: async () => Response.json({ bad: true }) }); assert.equal(r.passed, false); assert.equal(r.mode, 'live-reference-and-acceptance'); });
test('metadata context scan', async () => { const c = await scanContext(process.cwd()); assert.equal(c.name, 'a8nexus'); assert.ok(c.sourcePaths.includes('src/compiler.mjs')); });
