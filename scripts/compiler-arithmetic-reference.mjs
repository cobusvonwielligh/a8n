// Independent fixtures for the existing numeric grammar and OR routing.
export function arithmeticReferenceMatrix() {
    const nodes = [], connections = {};
    const add = (name, type, typeVersion, parameters) => {
        const id = 'a8a10000-0000-4000-8000-' + String(nodes.length + 1).padStart(12, '0');
        nodes.push({ id, name, type: 'n8n-nodes-base.' + type, typeVersion,
            position: [nodes.length * 240, 0], parameters });
        return name;
    };
    const connect = (from, ...targets) => {
        connections[from] = { main: targets.map(node => [{ node, type: 'main', index: 0 }]) };
    };
    const entry = add('Arithmetic request', 'webhook', 2, {
        httpMethod: 'POST', path: 'a8n-arithmetic-matrix', responseMode: 'responseNode', options: {}
    });
    nodes[0].webhookId = 'a8a10000-0000-4000-8000-999999999999';
    const choose = add('Eligibility or threshold', 'if', 2.2, { conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        combinator: 'or', conditions: [
            { id: 'eligible', leftValue: '={{ $json.body.eligible }}', rightValue: true,
                operator: { type: 'boolean', operation: 'equals' } },
            { id: 'threshold', leftValue: '={{ $json.body.amount }}', rightValue: 5,
                operator: { type: 'number', operation: 'gte' } }
        ]
    }, options: {} });
    const fields = {
        sum: '$json.body.amount + $json.body.divisor',
        difference: '$json.body.amount - $json.body.divisor',
        product: '$json.body.amount * $json.body.divisor',
        quotient: '$json.body.amount / $json.body.divisor',
        remainder: '$json.body.amount % $json.body.divisor',
        negative: '-$json.body.amount',
        round: 'Math.round($json.body.amount)',
        floor: 'Math.floor($json.body.amount)',
        ceil: 'Math.ceil($json.body.amount)',
        absolute: 'Math.abs($json.body.amount)',
        nested: '($json.body.amount + $json.body.divisor) * 2',
        precedence: '$json.body.amount + $json.body.divisor * 2',
        subtractNegative: '$json.body.amount - -$json.body.divisor'
    };
    function terminal(label, status, eligible) {
        const mapping = add(label + ' mapping', 'set', 3.4, { assignments: { assignments: [
            { id: label + '-eligible', name: 'eligible', type: 'boolean', value: eligible },
            ...Object.entries(fields).map(([name, expression]) => ({ id: label + '-' + name, name,
                type: 'number', value: '={{ ' + expression + ' }}' }))
        ] }, options: {} });
        const response = add(label + ' response', 'respondToWebhook', 1.4, {
            respondWith: 'json', responseBody: '={{ $json }}', options: { responseCode: status }
        });
        connect(mapping, response);
        return mapping;
    }
    connect(entry, choose);
    connect(choose, terminal('Match', 201, true), terminal('Miss', 202, false));
    // Explicit arithmetic outcomes, not calculated by the compiler or a shared evaluator.
    const samples = [
        ['both-true', 7.5, 2.5, true, 201, [10, 5, 18.75, 3, 0, -7.5, 8, 7, 8, 7.5, 20, 12.5, 10]],
        ['threshold-only', 6.5, 2, false, 201, [8.5, 4.5, 13, 3.25, 0.5, -6.5, 7, 6, 7, 6.5, 17, 10.5, 8.5]],
        ['eligible-only-negative-half', -3.5, 2, true, 201, [-1.5, -5.5, -7, -1.75, -1.5, 3.5, -3, -4, -3, 3.5, -3, 0.5, -1.5]],
        ['both-false-negative-divisor', 3, -2, false, 202, [1, 5, -6, -1.5, 1, -3, 3, 3, 3, 3, 2, -1, 1]]
    ];
    const fixtures = samples.map(([name, amount, divisor, eligible, status, values]) => ({
        name, body: { amount, divisor, eligible }, expected: { status, body: {
            eligible: status === 201, ...Object.fromEntries(Object.keys(fields).map((field, i) => [field, values[i]]))
        } }
    }));
    return { workflow: { name: 'A8N arithmetic reference matrix', nodes, connections, settings: {} }, fixtures };
}
