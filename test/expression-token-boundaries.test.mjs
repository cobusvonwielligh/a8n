import test from 'node:test';
import assert from 'node:assert/strict';
import { parseValue } from '../src/expressions.mjs';
import { compile } from '../src/compiler.mjs';
import { arithmeticReferenceMatrix } from '../scripts/compiler-arithmetic-reference.mjs';

const expression = source => '={{ ' + source + ' }}';
function workflowWith(source) {
    const { workflow } = arithmeticReferenceMatrix();
    const mapping = workflow.nodes.find(node => node.name === 'Match mapping');
    mapping.parameters.assignments.assignments.find(field => field.name === 'sum').value = expression(source);
    return workflow;
}

test('ambiguous decrement tokens and leading-zero literals fail closed with node diagnostics', () => {
    for (const source of ['--$json.body.amount', '1--2', '---2', 'Math.abs(--$json.body.amount)',
        '010', '00.5', '-012', 'Math.floor(01)', '1 + 00']) {
        assert.throws(() => parseValue(expression(source)), { code: 'E1200' }, source);
        assert.throws(() => compile(workflowWith(source)), error =>
            error.code === 'E1200' && error.details?.node === 'Match mapping', source);
    }
});

test('pure subtraction and unary negation remain valid without mutating input', async () => {
    for (const [source, expected] of [['- -$json.body.amount', 7.5], ['1 - -2', 3], ['1- -2', 3],
        ['-(-2)', 2], ['0.5', 0.5], ['0', 0], ['10', 10]]) {
        const { js } = compile(workflowWith(source));
        const { runWorkflow } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
        const input = { body: { amount: 7.5, divisor: 2.5, eligible: true } };
        const original = structuredClone(input);
        assert.equal(runWorkflow(input).body.sum, expected, source);
        assert.deepEqual(input, original, source);
    }
    assert.deepEqual(parseValue(expression('"--010"')), { kind: 'literal', value: '--010' });
    assert.deepEqual(parseValue(expression('$json.body.amount010')), { kind: 'path', path: ['body', 'amount010'] });
    assert.deepEqual(parseValue('010'), { kind: 'literal', value: '010' });
});
