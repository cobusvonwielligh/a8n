import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { compile } from '../src/compiler.mjs';

function workflow(type, first, second, mapped, combinator) {
    const nodes = [], connections = {};
    const add = (name, type, typeVersion, parameters) => {
        nodes.push({ id: name, name, type: 'n8n-nodes-base.' + type, typeVersion, position: [0, 0], parameters });
        return name;
    };
    const connect = (from, ...targets) => {
        connections[from] = { main: targets.map(node => [{ node, type: 'main', index: 0 }]) };
    };
    const entry = add('Entry', 'webhook', 2, { httpMethod: 'POST', path: 'narrowing', responseMode: 'responseNode' });
    const map = (name, field, fieldType, value) => add(name, 'set', 3.4, {
        assignments: { assignments: [{ id: name, name: field, type: fieldType, value }] }
    });
    const terminal = (name, status) => {
        const m = map(name, 'route', 'string', name);
        const response = add(name + ' response', 'respondToWebhook', 1.4, {
            respondWith: 'json', responseBody: '={{ $json }}', options: { responseCode: status }
        });
        connect(m, response);
        return m;
    };
    const branch = (name, conditions, mode = 'and') => add(name, 'if', 2.2, { conditions: {
        options: { caseSensitive: true, typeValidation: 'strict', version: 2 },
        conditions: conditions.map(([leftValue, rightValue, operation], i) => ({
            id: name + i, leftValue, rightValue, operator: { type, operation }
        })), combinator: mode
    } });
    const outer = branch('Outer', [first]);
    const inner = branch('Inner', combinator ? [second, second] : [second], combinator);
    if (mapped) {
        const input = map('Map input', 'value', type, '={{ $json.body.value }}');
        connect(entry, input); connect(input, outer);
    } else connect(entry, outer);
    connect(outer, inner, terminal('outer-false', 203));
    connect(inner, terminal('inner-true', 201), terminal('inner-false', 202));
    return { name: 'Strict equality narrowing', nodes, connections };
}
const load = source => import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

test('constant and nested scalar equality compile in strict TS and preserve JS branch semantics', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'a8n-ts-narrowing-'));
    try {
        const cases = [];
        for (const [type, a, b] of [['number', 1, 2], ['string', 'a', 'b'], ['boolean', true, false]]) {
            for (const operation of ['equals', 'notEquals']) {
                cases.push({ source: workflow(type, [a, b, operation], [a, a, 'equals'], false),
                    input: {}, expected: operation === 'equals' ? 'outer-false' : 'inner-true' });
                for (const mapped of [false, true]) {
                    const path = mapped ? '={{ $json.value }}' : '={{ $json.body.value }}';
                    for (const combinator of [undefined, 'and', 'or']) {
                        const source = workflow(type, [path, a, 'equals'], [path, b, operation], mapped, combinator);
                        cases.push({ source, input: { body: { value: a } }, expected: operation === 'equals' ? 'inner-false' : 'inner-true' });
                        cases.push({ source, input: { body: { value: b } }, expected: 'outer-false' });
                    }
                }
            }
        }
        const compiled = cases.map(({ source }, index) => ({ ...compile(source), file: join(directory, `case-${index}.ts`) }));
        await Promise.all(compiled.map(c => writeFile(c.file, c.ts)));
        const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
        execFileSync(process.execPath, [tsc, '--strict', '--noEmitOnError', '--skipLibCheck', '--target', 'ES2022',
            '--module', 'ES2022', '--outDir', directory, ...compiled.map(c => c.file)], { encoding: 'utf8' });
        for (const [index, c] of compiled.entries()) {
            const { input, expected } = cases[index];
            const status = { 'inner-true': 201, 'inner-false': 202, 'outer-false': 203 }[expected];
            const ts = await readFile(c.file.replace(/\.ts$/, '.js'), 'utf8');
            for (const source of [c.js, ts]) {
                const { runWorkflow } = await load(source);
                assert.deepEqual(runWorkflow(input), { status, body: { route: expected } }, `case ${index}`);
            }
            for (const mapping of c.manifest.sourceMap) {
                assert.ok(c.js.split('\n')[mapping.jsLine - 1]);
                assert.ok(c.ts.split('\n')[mapping.tsLine - 1]);
            }
        }
    } finally { await rm(directory, { recursive: true, force: true }); }
});
