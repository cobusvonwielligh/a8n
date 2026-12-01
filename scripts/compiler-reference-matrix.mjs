// Independent, bounded acceptance matrix. No n8n implementation code is reused.
import assert from 'node:assert/strict';
import { conditionCatalog } from '../src/node-capabilities.mjs';

// Explicit expected outcomes in the order of the shared differential fixture inputs.
// Do not derive these from the emitter or execute the compiler to generate the oracle.
const outcomes = Object.freeze({
    'number.equals': [false, true, false],
    'number.notEquals': [true, false, true],
    'number.gt': [false, false, true],
    'number.gte': [false, true, true],
    'number.lt': [true, false, false],
    'number.lte': [true, true, false],
    'string.equals': [true, false],
    'string.notEquals': [false, true],
    'string.contains': [true, true, false, false, false],
    'string.notContains': [false, false, true, true, true],
    'string.startsWith': [true, true, false, false, false],
    'string.endsWith': [true, true, false, false, false],
    'string.contains.empty': [true, true],
    'string.startsWith.empty': [true, true],
    'string.endsWith.empty': [true, true],
    'boolean.equals': [false, true],
    'boolean.notEquals': [true, false]
});

export function comparisonReferenceMatrix(scenarios) {
    assert.deepEqual(scenarios.map(s => s.name).sort(), Object.keys(outcomes).sort());
    const covered = new Set(scenarios.map(s => s.type + '.' + s.operation));
    const advertised = Object.entries(conditionCatalog).flatMap(([type, ops]) =>
        Object.keys(ops).map(op => type + '.' + op));
    assert.deepEqual([...covered].sort(), advertised.sort(), 'every advertised comparator must have a live reference case');

    const nodes = [], connections = {}, fixtures = [];
    function add(name, type, typeVersion, parameters) {
        const id = 'a8a00000-0000-4000-8000-' + String(nodes.length + 1).padStart(12, '0');
        nodes.push({ id, name, type: 'n8n-nodes-base.' + type, typeVersion,
            position: [nodes.length * 240, 0], parameters });
        return name;
    }
    function connect(from, ...targets) {
        connections[from] = { main: targets.map(node => [{ node, type: 'main', index: 0 }]) };
    }
    function condition(name, leftValue, rightValue, type, operation) {
        return add(name, 'if', 2.2, {
            conditions: {
                options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
                conditions: [{ id: name, leftValue, rightValue, operator: { type, operation } }],
                combinator: 'and'
            }, options: {}
        });
    }
    function terminal(label, matched, status) {
        const map = add(label + ' mapping', 'set', 3.4, {
            assignments: { assignments: [{ id: label, name: 'matched', type: 'boolean', value: matched }] },
            options: {}
        });
        const response = add(label + ' response', 'respondToWebhook', 1.4, {
            respondWith: 'json', responseBody: '={{ $json }}', options: { responseCode: status }
        });
        connect(map, response);
        return map;
    }
    const entry = add('Comparison request', 'webhook', 2, {
        httpMethod: 'POST', path: 'a8n-comparison-matrix', responseMode: 'responseNode', options: {}
    });
    nodes[0].webhookId = 'a8a00000-0000-4000-8000-999999999999';
    const routes = scenarios.map((scenario, index) => {
        const expected = outcomes[scenario.name];
        assert.equal(expected.length, scenario.inputs.length, scenario.name);
        const dispatch = condition('Select ' + index, '={{ $json.body.scenario }}', scenario.name, 'string', 'equals');
        const compare = condition('Compare ' + index, '={{ $json.body.value }}', scenario.right, scenario.type, scenario.operation);
        connect(compare, terminal('Match ' + index, true, 201), terminal('Miss ' + index, false, 202));
        for (const [i, value] of scenario.inputs.entries()) {
            fixtures.push({ name: scenario.name + '-' + i, body: { scenario: scenario.name, value },
                expected: { status: expected[i] ? 201 : 202, body: { matched: expected[i] } } });
        }
        return { dispatch, compare };
    });
    const unknown = terminal('Unknown scenario', false, 422);
    fixtures.push({ name: 'unknown-scenario', body: { scenario: 'unknown', value: null },
        expected: { status: 422, body: { matched: false } } });
    connect(entry, routes[0].dispatch);
    routes.forEach((route, index) => connect(route.dispatch, route.compare, routes[index + 1]?.dispatch ?? unknown));
    return { workflow: { name: 'A8N comparison reference matrix', nodes, connections, settings: {} }, fixtures };
}
