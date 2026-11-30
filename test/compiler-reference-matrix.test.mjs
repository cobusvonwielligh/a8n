import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { emitHttpTarget } from '../src/http-target.mjs';
import { compile } from '../src/compiler.mjs';
import { comparisonReferenceMatrix } from '../scripts/compiler-reference-matrix.mjs';

const scenarios = JSON.parse(await readFile(new URL('../fixtures/compiler-differential/scenarios.json', import.meta.url), 'utf8'));
const matrix = () => comparisonReferenceMatrix(scenarios.comparisons);
const load = source => import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

test('reference matrix executes every advertised comparison in JS and strict TS with independent expected responses', async () => {
    const { workflow, fixtures } = matrix();
    const compiled = compile(workflow);
    const directory = await mkdtemp(join(tmpdir(), 'a8n-reference-matrix-'));
    try {
        const source = join(directory, 'workflow.ts');
        await writeFile(source, compiled.ts);
        const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
        execFileSync(process.execPath, [tsc, '--strict', '--noEmitOnError', '--skipLibCheck',
            '--target', 'ES2022', '--module', 'ES2022', '--outDir', directory, source], { encoding: 'utf8' });
        const implementations = [
            (await load(compiled.js)).runWorkflow,
            (await load(await readFile(join(directory, 'workflow.js'), 'utf8'))).runWorkflow
        ];
        for (const fixture of fixtures) for (const run of implementations) {
            assert.deepEqual(run({ body: fixture.body }), fixture.expected, fixture.name);
        }
        for (const run of implementations) {
            assert.throws(() => run({ body: { scenario: 'number.equals', value: '7' } }), { message: 'Expected number' });
            assert.throws(() => run({ body: { scenario: 'string.contains' } }), { message: 'Missing property: value' });
            assert.throws(() => run({ body: { scenario: 'boolean.equals', value: 1 } }), { message: 'Expected boolean' });
            assert.deepEqual(run({ body: { scenario: 'unknown' } }), { status: 422, body: { matched: false } });
        }
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
});

test('malformed node types and connection records have structured diagnostics', () => {
    const malformedType = matrix().workflow;
    malformedType.nodes[0].type = 42;
    assert.throws(() => compile(malformedType), { code: 'E1100' });
    for (const value of [null, 42, []]) {
        const malformedConnection = matrix().workflow;
        malformedConnection.connections['Comparison request'] = value;
        assert.throws(() => compile(malformedConnection), { code: 'E1000' });
    }
});

test('invalid quoted expressions fail with E1200 rather than a JSON parser exception', () => {
    for (const expression of ['={{ "\\x" }}', '={{ "\\u123" }}', '={{ "a\nb" }}']) {
        const { workflow } = matrix();
        const condition = workflow.nodes.find(n => n.name === 'Select 0');
        condition.parameters.conditions.conditions[0].rightValue = expression;
        assert.throws(() => compile(workflow), error =>
            error.code === 'E1200' && error.details?.node === 'Select 0');
    }
    const { workflow } = matrix();
    const condition = workflow.nodes.find(n => n.name === 'Select 0');
    condition.parameters.conditions.conditions[0].rightValue = '={{ "number.\\u0065quals" }}';
    assert.doesNotThrow(() => compile(workflow));
});

test('actual generated HTTP server rejects malformed matrix operands and recovers after each rejection', async () => {
    const { workflow, fixtures } = matrix();
    const compiled = compile(workflow);
    const directory = await mkdtemp(join(tmpdir(), 'a8n-matrix-http-'));
    let server;
    try {
        await writeFile(join(directory, 'workflow.mjs'), compiled.js);
        await writeFile(join(directory, 'server.mjs'), emitHttpTarget(compiled.manifest.route, 'runWorkflow'));
        const { createWorkflowServer } = await import(pathToFileURL(join(directory, 'server.mjs')).href);
        server = createWorkflowServer();
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        const url = 'http://127.0.0.1:' + server.address().port + '/' + compiled.manifest.route;
        const post = async body => {
            const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
            return { status: response.status, body: await response.json() };
        };
        for (const body of [
            { scenario: 'number.equals', value: '7' },
            { scenario: 'string.contains', value: 7 },
            { scenario: 'boolean.equals', value: 1 },
            { scenario: 'string.contains' },
            { value: 7 }
        ]) {
            assert.deepEqual(await post(body), { status: 422, body: { error: 'Input violates workflow contract' } });
            assert.deepEqual(await post(fixtures[0].body), fixtures[0].expected);
        }
    } finally {
        if (server) {
            server.closeAllConnections();
            await new Promise(resolve => server.close(resolve));
        }
        await rm(directory, { recursive: true, force: true });
    }
});
