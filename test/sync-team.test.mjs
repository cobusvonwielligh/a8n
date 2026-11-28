import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { compile, analyse, N8nBridge, WorkflowSync, diffDrafts, synthesizeTeam, buildFile, emitContextAdapter } from '../src/index.mjs';
const example = new URL('../examples/discount/workflow.json', import.meta.url);
const w = JSON.parse(await readFile(example, 'utf8'));
const fixtures = JSON.parse(await readFile(new URL('../examples/discount/fixtures.json', import.meta.url), 'utf8'));
const contract = JSON.parse(await readFile(new URL('../examples/contextual/contract.json', import.meta.url), 'utf8'));
const clone = () => structuredClone(w);
async function env(fn) { const dir = await mkdtemp(join(tmpdir(), 'a8n-')); try {
    await fn(dir);
}
finally {
    await rm(dir, { recursive: true, force: true });
} }
const json = async (f) => JSON.parse(await readFile(f, 'utf8'));
function fakeBridge() { let remote = { ...clone(), id: '7', active: false }; const b = new N8nBridge({ url: 'http://localhost:5678', apiKey: 'test', fetcher: async (url, opts) => { if (opts.method === 'PUT' || opts.method === 'POST') {
        remote = { ...JSON.parse(opts.body), id: '7', active: false };
    } return Response.json(structuredClone(remote)); } }); return { b, change: f => f(remote), get: () => remote }; }
test('visual notes do not change compiled source', () => { const x = clone(); x.nodes.push({ id: 'note', name: 'Design note', type: 'n8n-nodes-base.stickyNote', typeVersion: 1, position: [0, 200], parameters: { content: 'Documentation' } }); assert.equal(compile(x).ts, compile(w).ts); assert.notEqual(compile(x).manifest.workflowHash, compile(w).manifest.workflowHash); });
test('runtime static data rejected', () => assert.throws(() => analyse({ ...w, staticData: { counter: 1 } }), { code: 'E1101' }));
test('structural diff identifies parameter edit and layout change without values', () => { const x = clone(); x.nodes[1].position = [1, 2]; x.nodes[1].parameters.conditions.conditions[0].rightValue = 2000; assert.deepEqual(diffDrafts(w, x).modified[0].fields, ['parameters', 'position']); });
test('adopt then pull arbitrary editor additions; preserve backup and reject compilation', () => env(async (d) => { const f = join(d, 'workflow.json'), { b, change } = fakeBridge(), s = new WorkflowSync(b, f); await s.adopt('7'); change(r => r.nodes.push({ id: 'new', name: 'Unsupported', type: 'n8n-nodes-base.code', typeVersion: 2, position: [0, 0], parameters: {} })); assert.equal((await s.status()).status, 'remote-changed'); const report = await s.pull(); assert.equal(report.compilable, false); assert.equal((await json(f)).nodes.length, w.nodes.length + 1); assert.equal((await json(report.backup)).nodes.length, w.nodes.length); assert.equal((await s.status()).status, 'synced'); }));
test('explicit conflict resolution preserves both versions and leaves local change pending', () => env(async (d) => { const f = join(d, 'workflow.json'), { b, change, get } = fakeBridge(), s = new WorkflowSync(b, f); await s.adopt('7'); const local = clone(); local.name = 'local'; await writeFile(f, JSON.stringify(local)); change(r => r.name = 'remote'); assert.equal((await s.status()).status, 'conflict'); await assert.rejects(s.pull(), { code: 'E2103' }); await assert.rejects(s.push(), { code: 'E2103' }); const report = await s.keepLocal(); assert.equal((await json(report.backup)).name, 'remote'); assert.equal(get().name, 'remote'); assert.equal((await s.status()).status, 'local-changed'); await s.push(); assert.equal(get().name, 'local'); }));
test('take remote retains conflicting local backup', () => env(async (d) => { const f = join(d, 'workflow.json'), { b, change } = fakeBridge(), s = new WorkflowSync(b, f); await s.adopt('7'); await writeFile(f, JSON.stringify({ ...w, name: 'local' })); change(r => r.name = 'remote'); const report = await s.pull({ takeRemote: true }); assert.equal((await json(report.backup)).name, 'local'); assert.equal((await json(f)).name, 'remote'); }));
test('draft push explicitly separates editing from compiler support', () => env(async (d) => { const f = join(d, 'workflow.json'), { b } = fakeBridge(), s = new WorkflowSync(b, f); const x = clone(); x.nodes[0].typeVersion = 99; await writeFile(f, JSON.stringify(x)); await assert.rejects(s.push(), { code: 'E1100' }); assert.equal((await s.push({ draft: true })).compilable, false); }));
test('pinned data preserved in pull and refused on push', () => env(async (d) => { const f = join(d, 'workflow.json'), { b, change } = fakeBridge(), s = new WorkflowSync(b, f); await s.adopt('7'); change(r => r.pinData = { 'Order received': [{ json: { sample: 1 } }] }); await s.pull(); assert.ok((await json(f)).pinData); await assert.rejects(s.push({ draft: true }), { code: 'E2105' }); }));
test('five role synthesis runs deterministic fixture gate', async () => { const roles = []; const provider = { complete: async (system) => { if (system.startsWith('A8N architect.')) {
        roles.push('architect');
        return '{"plan":"discount"}';
    } if (system.includes('test-designer')) {
        roles.push('test-designer');
        return JSON.stringify(fixtures);
    } if (system.includes('workflow designer')) {
        roles.push('workflow-author');
        return JSON.stringify(w);
    } if (system.includes('workflow-reviewer'))
        roles.push('workflow-reviewer');
    else if (system.includes('integration-reviewer'))
        roles.push('integration-reviewer');
    else
        throw Error('Unexpected role'); return '{"approved":true,"findings":[]}'; } }; const report = await synthesizeTeam(provider, { prompt: 'discount', example: w }); assert.equal(report.passed, true); assert.equal(roles.length, 5); assert.equal(report.acceptance.length, fixtures.length); });
test('team rejects incorrect model-authored acceptance', async () => { const tests = structuredClone(fixtures); tests[0].expected.status = 400; const p = { complete: async (s) => s.startsWith('A8N architect.') ? '{}' : s.includes('test-designer') ? JSON.stringify(tests) : s.includes('workflow designer') ? JSON.stringify(w) : '{"approved":true,"findings":[]}' }; assert.equal((await synthesizeTeam(p, { prompt: 'discount', example: w })).passed, false); });
test('edited generated file protected even with header intact', () => env(async (d) => { await buildFile(example, d); const f = join(d, 'workflow.ts'); await writeFile(f, (await readFile(f, 'utf8')) + '// handwritten change\n'); await assert.rejects(buildFile(example, d), { code: 'E2300' }); }));
test('explicit context adapter is deterministic and cast-free', () => { const text = emitContextAdapter(contract); assert.equal(text, emitContextAdapter(structuredClone(contract))); assert.match(text, /import type \{ OrderInput, OrderQuote \}/); assert.match(text, /amount: input.amountCents/); assert.match(text, /payableCents: field2/); assert.doesNotMatch(text, /\bas\b/); });
test('context build includes adapter hash', () => env(async (d) => { const report = await buildFile(example, d, { contract }); assert.ok(report.manifest.contextHash); assert.ok(report.manifest.artifacts['context.ts']); assert.match(await readFile(join(d, 'context.ts'), 'utf8'), /calculateOrderQuote/); }));
test('remote snapshot does not replace local draft or sync state', () => env(async (d) => { const f = join(d, 'workflow.json'), { b, change } = fakeBridge(), s = new WorkflowSync(b, f); await s.adopt('7'); change(r => r.name = 'remote'); const snapshot = join(d, 'remote.json'); await s.snapshot(snapshot); assert.equal((await json(snapshot)).name, 'remote'); assert.equal((await json(f)).name, w.name); assert.equal((await s.status()).status, 'remote-changed'); await assert.rejects(s.snapshot(snapshot), { code: 'E2401' }); }));
test('graph inspection omits workflow values and preserves positions', async () => { const { inspectDraft } = await import('../src/index.mjs'); const graph = inspectDraft(w); assert.equal(graph.nodes.length, w.nodes.length); assert.equal(graph.edges.length, 5); assert.deepEqual(graph.nodes[0].position, w.nodes[0].position); assert.equal(Object.hasOwn(graph.nodes[0], 'parameters'), false); });
test('extension preview escapes untrusted workflow text', async () => { const { createRequire } = await import('node:module'); const require = createRequire(import.meta.url); const { renderPreview } = require('../extensions/vscode/preview.cjs'); const html = renderPreview({ name: '<script>alert(1)</script>', compilable: true, nodes: [{ name: '<img onerror=evil>', type: 'n8n-nodes-base.set', position: [0, 0] }], edges: [] }); assert.match(html, /&lt;script&gt;/); assert.doesNotMatch(html, /<img onerror=evil>/); assert.match(html, /Content-Security-Policy/); });

for (const operation of ['snapshot', 'adopt']) {
    test(`${operation} preserves a destination created while fetching the remote workflow`, () => env(async dir => {
        const source = join(dir, 'source.json');
        const destination = join(dir, 'destination.json');
        const { b } = fakeBridge();
        const sync = new WorkflowSync(b, operation === 'adopt' ? destination : source);
        if (operation === 'snapshot') await sync.adopt('7');

        const get = b.get.bind(b);
        b.get = async id => {
            await writeFile(destination, 'created by the editor', { flag: 'wx' });
            return get(id);
        };

        const pending = operation === 'adopt' ? sync.adopt('7') : sync.snapshot(destination);
        await assert.rejects(pending, { code: 'E2401' });
        assert.equal(await readFile(destination, 'utf8'), 'created by the editor');
        await assert.rejects(readFile(destination + '.a8nexus-sync.json'), { code: 'ENOENT' });
    }));
}

test('pull backs up local-only metadata even when synchronization revisions match', () => env(async dir => {
  const file = join(dir, 'workflow.json');
  const { b } = fakeBridge();
  const sync = new WorkflowSync(b, file);
  await sync.adopt('7');
  const local = { ...await json(file), description: 'Local notes', metadata: { owner: 'local' } };
  await writeFile(file, JSON.stringify(local));
  assert.equal((await sync.status()).status, 'synced');
  assert.deepEqual(await json((await sync.pull()).backup), local);
  assert.equal((await sync.pull()).backup, null);
}));
