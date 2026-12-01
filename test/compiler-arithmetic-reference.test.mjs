import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { compile } from '../src/compiler.mjs';
import { arithmeticReferenceMatrix } from '../scripts/compiler-arithmetic-reference.mjs';

const load = source => import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

test('all numeric operators, Math helpers and OR truth-table cases execute in JS and strict TS', async () => {
    const { workflow, fixtures } = arithmeticReferenceMatrix();
    const { js, ts } = compile(workflow);
    const directory = await mkdtemp(join(tmpdir(), 'a8n-arithmetic-reference-'));
    try {
        const file = join(directory, 'workflow.ts');
        await writeFile(file, ts);
        execFileSync(process.execPath, [createRequire(import.meta.url).resolve('typescript/bin/tsc'),
            '--strict', '--noEmitOnError', '--skipLibCheck', '--target', 'ES2022', '--module', 'ES2022',
            '--outDir', directory, file], { encoding: 'utf8' });
        for (const source of [js, await readFile(join(directory, 'workflow.js'), 'utf8')]) {
            const { runWorkflow } = await load(source);
            for (const fixture of fixtures) assert.deepEqual(runWorkflow({ body: fixture.body }), fixture.expected, fixture.name);
            for (const [body, message] of [
                [{ amount: 3, divisor: 0, eligible: true }, 'Expected finite number'],
                [{ amount: 3, divisor: '2', eligible: true }, 'Expected number'],
                [{ amount: 3, eligible: false }, 'Missing property: divisor'],
                [{ amount: Number.MAX_VALUE, divisor: 2, eligible: true }, 'Expected finite number'],
                [{ amount: 3, divisor: 2, eligible: 'true' }, 'Expected boolean']
            ]) assert.throws(() => runWorkflow({ body }), { message });
        }
    } finally { await rm(directory, { recursive: true, force: true }); }
});
