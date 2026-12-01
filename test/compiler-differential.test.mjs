import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { capabilities, compile } from '../src/index.mjs';

const fixtures = JSON.parse(await readFile(new URL('../fixtures/compiler-differential/scenarios.json', import.meta.url), 'utf8'));
const expression = path => `={{ $json.${path} }}`;
const node = (name, type, typeVersion, parameters = {}) => ({
    id: name.toLowerCase().replaceAll(' ', '-'),
    name,
    type: `n8n-nodes-base.${type}`,
    typeVersion,
    position: [0, 0],
    parameters
});
const edge = name => ({ node: name, type: 'main', index: 0 });
const connect = (...names) => names.map(name => [edge(name)]);

function assignmentNode(name, typeVersion) {
    return node(name, 'set', typeVersion, {
        assignments: {
            assignments: [
                { id: `${name}-amount`, name: 'amount', type: 'number', value: expression('body.amount') },
                { id: `${name}-label`, name: 'label', type: 'string', value: expression('body.label') },
                { id: `${name}-active`, name: 'active', type: 'boolean', value: expression('body.active') },
                { id: `${name}-rounded`, name: 'rounded', type: 'number', value: '={{ Math.round(($json.body.amount + 0.5) / 2) }}' },
                { id: `${name}-difference`, name: 'difference', type: 'number', value: '={{ $json.body.amount - 3 }}' },
                { id: `${name}-product`, name: 'product', type: 'number', value: '={{ $json.body.amount * 2 }}' },
                { id: `${name}-square`, name: 'square', type: 'number', value: '={{ $json.body.amount * $json.body.amount }}' },
                { id: `${name}-remainder`, name: 'remainder', type: 'number', value: '={{ $json.body.amount % 7 }}' },
                { id: `${name}-floor`, name: 'floor', type: 'number', value: '={{ Math.floor($json.body.amount / 2) }}' },
                { id: `${name}-ceil`, name: 'ceil', type: 'number', value: '={{ Math.ceil($json.body.amount / 2) }}' },
                { id: `${name}-absolute`, name: 'absolute', type: 'number', value: '={{ Math.abs(-$json.body.amount) }}' },
                { id: `${name}-constant-string`, name: 'constantString', type: 'string', value: 'fixed' },
                { id: `${name}-constant-boolean`, name: 'constantBoolean', type: 'boolean', value: true },
                { id: `${name}-constant-number`, name: 'constantNumber', type: 'number', value: 17 }
            ]
        },
        options: {}
    });
}

function workflow(versionSet, { combinator = 'and', conditions } = {}) {
    const [webhookVersion] = versionSet.webhook;
    const [setVersion] = versionSet.set;
    const [ifVersion] = versionSet.if;
    const [respondVersion] = versionSet.respondToWebhook;
    const [noOpVersion] = versionSet.noOp;
    const webhook = node('Entry', 'webhook', webhookVersion, {
        httpMethod: 'POST',
        path: 'compiler-differential',
        responseMode: 'responseNode',
        options: {}
    });
    const preserve = node('Preserve input', 'noOp', noOpVersion);
    const condition = node('Choose branch', 'if', ifVersion, {
        conditions: {
            options: { caseSensitive: true, typeValidation: 'strict', version: 2 },
            conditions: conditions ?? [
                { id: 'amount-threshold', leftValue: expression('body.amount'), rightValue: fixtures.threshold, operator: { type: 'number', operation: 'gte' } },
                { id: 'active-flag', leftValue: expression('body.active'), rightValue: true, operator: { type: 'boolean', operation: 'equals' } }
            ],
            combinator
        },
        options: {}
    });
    const yes = assignmentNode('Matched mapping', setVersion);
    const no = assignmentNode('Other mapping', setVersion);
    const yesPass = node('Preserve matched output', 'noOp', noOpVersion);
    const noPass = node('Preserve other output', 'noOp', noOpVersion);
    const yesResponse = node('Matched response', 'respondToWebhook', respondVersion, {
        respondWith: 'json', responseBody: '={{ $json }}', options: { responseCode: 201 }
    });
    const noResponse = node('Other response', 'respondToWebhook', respondVersion, {
        respondWith: 'json', responseBody: '={{ $json }}', options: { responseCode: 202 }
    });
    return {
        name: 'Compiler differential',
        nodes: [webhook, preserve, condition, yes, no, yesPass, noPass, yesResponse, noResponse],
        connections: {
            Entry: { main: connect('Preserve input') },
            'Preserve input': { main: connect('Choose branch') },
            'Choose branch': { main: connect('Matched mapping', 'Other mapping') },
            'Matched mapping': { main: connect('Preserve matched output') },
            'Other mapping': { main: connect('Preserve other output') },
            'Preserve matched output': { main: connect('Matched response') },
            'Preserve other output': { main: connect('Other response') }
        },
        settings: {}
    };
}

function versionsFor(typeVersionSets, index = 0, current = {}) {
    if (index === typeVersionSets.length) return [current];
    const [type, versions] = typeVersionSets[index];
    return versions.flatMap(version => versionsFor(typeVersionSets, index + 1, { ...current, [type]: [version] }));
}

function referenceBody(input) {
    const amount = input.body.amount;
    return {
        amount,
        label: input.body.label,
        active: input.body.active,
        rounded: Math.round((amount + 0.5) / 2),
        difference: amount - 3,
        product: amount * 2,
        square: amount * amount,
        remainder: amount % 7,
        floor: Math.floor(amount / 2),
        ceil: Math.ceil(amount / 2),
        absolute: Math.abs(-amount),
        constantString: 'fixed',
        constantBoolean: true,
        constantNumber: 17
    };
}

function referenceMatch(input, mode) {
    const amountEligible = input.body.amount >= fixtures.threshold;
    const active = input.body.active === true;
    return mode === 'and' ? amountEligible && active : amountEligible || active;
}

const referenceOperators = {
    number: {
        equals: (left, right) => left === right,
        notEquals: (left, right) => left !== right,
        gt: (left, right) => left > right,
        gte: (left, right) => left >= right,
        lt: (left, right) => left < right,
        lte: (left, right) => left <= right
    },
    string: {
        equals: (left, right) => left === right,
        notEquals: (left, right) => left !== right,
        contains: (left, right) => left.indexOf(right) !== -1,
        notContains: (left, right) => left.indexOf(right) === -1,
        startsWith: (left, right) => left.slice(0,right.length) === right,
        endsWith: (left, right) => right.length===0||left.slice(-right.length) === right
    },
    boolean: {
        equals: (left, right) => left === right,
        notEquals: (left, right) => left !== right
    }
};

function comparisonWorkflow(versionSet, scenario, mode) {
    const leftField = { number: 'amount', string: 'label', boolean: 'active' }[scenario.type];
    const target = {
        id: 'target-comparison',
        leftValue: expression(`body.${leftField}`),
        rightValue: scenario.right,
        operator: { type: scenario.type, operation: scenario.operation }
    };
    const neutral = {
        id: 'neutral-comparison',
        leftValue: expression('body.gate'),
        rightValue: mode === 'and' ? 1 : 2,
        operator: { type: 'number', operation: 'equals' }
    };
    return workflow(versionSet, { combinator: mode, conditions: [target, neutral] });
}

async function loadJavaScript(js, label) {
    return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}#${encodeURIComponent(label)}`);
}

function compileStrictTypeScriptBatch(sources) {
    const records = sources.map(({ label, source }) => {
        const sourcePath = join(tmpdir(), `a8n-differential-${process.pid}-${label}.ts`);
        return { label, source, sourcePath, outputPath: sourcePath.replace(/\.ts$/, '.js') };
    });
    // TypeScript calls the host with normalized forward-slash paths, even on Windows.
    const canonical = file => {
        const normalized = file.replaceAll('\\', '/');
        return ts.sys.useCaseSensitiveFileNames ? normalized : normalized.toLowerCase();
    };
    const sourceFiles = new Map(records.map(record => [canonical(record.sourcePath), record.source]));
    const options = {
        strict: true,
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ES2022,
        skipLibCheck: true,
        noEmitOnError: true
    };
    const host = ts.createCompilerHost(options);
    const originalFileExists = host.fileExists.bind(host);
    const originalReadFile = host.readFile.bind(host);
    const originalGetSourceFile = host.getSourceFile.bind(host);
    const outputs = new Map();
    host.fileExists = file => sourceFiles.has(canonical(file)) || originalFileExists(file);
    host.readFile = file => sourceFiles.get(canonical(file)) ?? originalReadFile(file);
    host.getSourceFile = (file, languageVersion, onError, shouldCreateNewSourceFile) => sourceFiles.has(canonical(file))
        ? ts.createSourceFile(file, sourceFiles.get(canonical(file)), languageVersion, true)
        : originalGetSourceFile(file, languageVersion, onError, shouldCreateNewSourceFile);
    host.writeFile = (file, content) => outputs.set(canonical(file), content);
    const program = ts.createProgram(records.map(record => record.sourcePath), options, host);
    const diagnostics = ts.getPreEmitDiagnostics(program);
    assert.equal(diagnostics.length, 0, ts.formatDiagnosticsWithColorAndContext(diagnostics, {
        getCurrentDirectory: () => process.cwd(),
        getCanonicalFileName: file => file,
        getNewLine: () => '\n'
    }));
    const emitted = program.emit();
    assert.equal(emitted.emitSkipped, false, 'strict TypeScript emit');
    return new Map(records.map(record => {
        const js = outputs.get(canonical(record.outputPath));
        assert.ok(js, `strict TypeScript output for ${record.label}`);
        return [record.label, js];
    }));
}

async function implementations(compiled, label, strictJs) {
    const js = await loadJavaScript(compiled.js, `${label}-js`);
    const strictTs = await loadJavaScript(strictJs, `${label}-ts`);
    return [js.runWorkflow, strictTs.runWorkflow];
}

function seededInputs() {
    let state = fixtures.seed >>> 0;
    const random = () => {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        return (state >>> 0) / 0x100000000;
    };
    return Array.from({ length: fixtures.generatedSamples }, (_, index) => ({
        name: `seed-${index}`,
        input: {
            body: {
                amount: Math.floor(random() * 2001) - 1000 + random(),
                label: ['alpha', 'beta', 'gamma'][Math.floor(random() * 3)],
                active: random() >= 0.5
            }
        }
    }));
}

test('seeded supported-node workflows agree with independent results in JavaScript and strict TypeScript', async () => {
    const capabilityEntries = Object.entries(capabilities);
    const supportedSets = versionsFor(capabilityEntries);
    const used = new Set();
    const inputs = [...fixtures.boundaries, ...seededInputs()];
    const compiledCases = [];
    let cases = 0;

    for (const [setIndex, versionSet] of supportedSets.entries()) {
        for (const mode of ['and', 'or']) {
            const source = workflow(versionSet, { combinator: mode });
            const result = compile(source);
            for (const n of source.nodes) {
                used.add(`${n.type.slice('n8n-nodes-base.'.length)}@${n.typeVersion}`);
            }
            compiledCases.push({ label: `capability-${setIndex}-${mode}`, compiled: result, mode });
        }
    }
    const strictOutputs = compileStrictTypeScriptBatch(compiledCases.map(({ label, compiled }) => ({ label, source: compiled.ts })));
    for (const { label, compiled, mode } of compiledCases) {
        const [runJs, runTs] = await implementations(compiled, label, strictOutputs.get(label));
        for (const sample of inputs) {
            const matches = sample[mode] ?? referenceMatch(sample.input, mode);
            const expected = {
                status: matches ? 201 : 202,
                body: referenceBody(sample.input)
            };
            assert.deepEqual(runJs(sample.input), expected, `${sample.name} ${mode} JavaScript`);
            assert.deepEqual(runTs(sample.input), expected, `${sample.name} ${mode} strict TypeScript`);
            cases += 1;
        }
    }

    const expectedCapabilities = capabilityEntries.flatMap(([type, versions]) => versions.map(version => `${type}@${version}`)).sort();
    assert.deepEqual([...used].sort(), expectedCapabilities, 'every exported node/version capability must be exercised');
    console.log(`compiler differential: seed=${fixtures.seed}, node-version combinations=${supportedSets.length}, runtime cases=${cases}, capabilities=${expectedCapabilities.join(',')}`);
});

test('strict comparisons and AND/OR operators agree with reference semantics', async () => {
    const versionSet = Object.fromEntries(Object.entries(capabilities).map(([type, versions]) => [type, [versions[0]]]));
    const compiledCases = [];
    let cases = 0;
    for (const scenario of fixtures.comparisons) {
        for (const mode of ['and', 'or']) {
            const label = `comparison-${scenario.name}-${mode}`;
            compiledCases.push({ label, scenario, mode, compiled: compile(comparisonWorkflow(versionSet, scenario, mode)) });
        }
    }
    const strictOutputs = compileStrictTypeScriptBatch(compiledCases.map(({ label, compiled }) => ({ label, source: compiled.ts })));
    for (const { label, scenario, mode, compiled } of compiledCases) {
        const [runJs, runTs] = await implementations(compiled, label, strictOutputs.get(label));
        for (const value of scenario.inputs) {
            const input = {
                body: {
                    amount: scenario.type === 'number' ? value : 10,
                    label: scenario.type === 'string' ? value : 'alpha',
                    active: scenario.type === 'boolean' ? value : true,
                    gate: 1
                }
            };
            const targetValue = input.body[{ number: 'amount', string: 'label', boolean: 'active' }[scenario.type]];
            const primary = referenceOperators[scenario.type][scenario.operation](targetValue, scenario.right);
            const neutral = mode === 'and';
            const expectedMatch = mode === 'and' ? primary && neutral : primary || neutral;
            const expected = { status: expectedMatch ? 201 : 202, body: referenceBody(input) };
            assert.deepEqual(runJs(input), expected, `${scenario.name} ${mode} JavaScript`);
            assert.deepEqual(runTs(input), expected, `${scenario.name} ${mode} strict TypeScript`);
            cases += 1;
        }
    }
    console.log(`comparison differential: cases=${cases}, operators=${fixtures.comparisons.map(item => item.name).join(',')}`);
});

test('runtime failures match reference rejection semantics in JavaScript and strict TypeScript', async () => {
    const versionSet = Object.fromEntries(Object.entries(capabilities).map(([type, versions]) => [type, [versions[0]]]));
    const compiledCases = [];
    for (const mode of ['and', 'or']) {
        const label = `rejection-${mode}`;
        compiledCases.push({ label, mode, compiled: compile(workflow(versionSet, { combinator: mode })) });
    }
    const strictOutputs = compileStrictTypeScriptBatch(compiledCases.map(({ label, compiled }) => ({ label, source: compiled.ts })));
    for (const { label, mode, compiled } of compiledCases) {
        const [runJs, runTs] = await implementations(compiled, label, strictOutputs.get(label));
        const failures = [
            [{ body: { label: 'alpha', active: true } }, 'Missing property: amount'],
            [{ body: { amount: '100', label: 'alpha', active: true } }, 'Expected number'],
            [{ body: { amount: 100, label: 9, active: true } }, 'Expected string'],
            [{ body: { amount: 100, label: 'alpha', active: 'true' } }, 'Expected boolean'],
            [{ body: { amount: 1e200, label: 'alpha', active: true } }, 'Expected finite number']
        ];
        for (const [input, message] of failures) {
            for (const run of [runJs, runTs]) {
                assert.throws(() => run(input), error => error.constructor.name === 'WorkflowInputError' && error.message === message);
            }
        }
    }
});
