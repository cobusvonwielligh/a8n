import pkg from '../package.json' with { type: 'json' };
import { invariant, isObject, keys, safeKey, hash, canonical } from './util.mjs';
import { parseValue, emitTypedExpr, expressionKey } from './expressions.mjs';
const prefix = 'n8n-nodes-base.';
import { capabilities, conditionCatalog } from './node-capabilities.mjs';
export { capabilities };
function checkNode(n) {
    invariant(isObject(n) && typeof n.name === 'string' && n.name && typeof n.id === 'string', 'E1000', 'Node requires id and name');
    const type = typeof n.type === 'string' && n.type.startsWith(prefix) ? n.type.slice(prefix.length) : '';
    invariant(Object.hasOwn(capabilities,type)&&capabilities[type].includes(n.typeVersion), 'E1100', `Unsupported node/version: ${n.type}@${n.typeVersion}`, { node: n.name });
    for (const k of ['disabled', 'executeOnce', 'alwaysOutputData', 'retryOnFail', 'continueOnFail', 'credentials', 'onError', 'webhookId']) {
        if (k === 'webhookId')
            continue;
        invariant(!n[k] || (k === 'onError' && n[k] === 'stopWorkflow') || (k === 'credentials' && isObject(n[k]) && Object.keys(n[k]).length === 0), 'E1101', `Unsupported node setting ${k}`, { node: n.name });
    }
    return type;
}
const empty = (x, label) => keys(x ?? {}, [], label);
function lower(n, type) {
    const p = n.parameters ?? {};
    if (type === 'webhook') {
        keys(p, ['httpMethod', 'path', 'responseMode', 'options', 'authentication'], 'Webhook');
        empty(p.options, 'Webhook options');
        invariant((p.httpMethod ?? 'GET') === 'POST' && p.responseMode === 'responseNode' && (!p.authentication || p.authentication === 'none'), 'E1101', 'Only POST webhook with Respond to Webhook and no authentication is supported');
        invariant(typeof p.path === 'string' && /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(p.path), 'E1101', 'Webhook path must be static');
        return { kind: 'entry', path: p.path };
    }
    if (type === 'noOp') {
        empty(p, 'No Operation parameters');
        return { kind: 'identity' };
    }
    if (type === 'set') {
        keys(p, ['mode', 'assignments', 'includeOtherFields', 'options'], 'Edit Fields');
        empty(p.options, 'Edit Fields options');
        invariant((p.mode ?? 'manual') === 'manual' && !p.includeOtherFields, 'E1101', 'Only manual mapping without other fields is supported');
        keys(p.assignments, ['assignments'], 'assignments');
        invariant(Array.isArray(p.assignments.assignments), 'E1101', 'Assignments array required');
        const seen = new Set();
        const fields = p.assignments.assignments.map(a => { keys(a, ['id', 'name', 'type', 'value'], 'assignment'); const name = safeKey(a.name); invariant(!seen.has(name), 'E1101', `Duplicate field ${name}`); seen.add(name); invariant(['number', 'string', 'boolean'].includes(a.type), 'E1101', 'Only scalar assignment types supported'); return { name, type: a.type, expr: parseValue(a.value) }; });
        return { kind: 'assign', fields };
    }
    if (type === 'if') {
        keys(p, ['conditions', 'options'], 'If');
        empty(p.options, 'If options');
        const c = p.conditions;
        keys(c, ['options', 'conditions', 'combinator'], 'conditions');
        keys(c.options ?? {}, ['caseSensitive', 'leftValue', 'typeValidation', 'version'], 'condition options');
        invariant(c.options?.caseSensitive === true && c.options?.typeValidation === 'strict' && [2].includes(c.options?.version), 'E1101', 'If requires case-sensitive strict version 2 conditions');
        invariant(['and','or'].includes(c.combinator)&&Array.isArray(c.conditions)&&c.conditions.length>=1&&c.conditions.length<=16,'E1101','If requires 1–16 AND/OR conditions');
        const conditions=c.conditions.map(q=>{
        keys(q, ['id', 'leftValue', 'rightValue', 'operator'], 'condition');
        keys(q.operator, ['type', 'operation'], 'operator');
        const { type: t, operation: o } = q.operator;
        invariant(Object.hasOwn(conditionCatalog,t)&&Object.hasOwn(conditionCatalog[t],o), 'E1101', `Unsupported condition ${t}.${o}`);
        return {type:t,op:conditionCatalog[t][o].operator,left:parseValue(q.leftValue),right:parseValue(q.rightValue)};
        });
        return conditions.length===1?{kind:'branch',...conditions[0]}:{kind:'branch',combinator:c.combinator,conditions};
    }
    if (type === 'respondToWebhook') {
        keys(p, ['respondWith', 'responseBody', 'options'], 'Respond');
        keys(p.options ?? {}, ['responseCode'], 'Respond options');
        const status = p.options?.responseCode ?? 200;
        invariant(p.respondWith === 'json' && Number.isInteger(status) && status >= 200 && status <= 599 && ![204, 205, 304].includes(status), 'E1101', 'Only JSON responses with a literal body-compatible status are supported');
        const body = parseValue(p.responseBody);
        invariant(body.kind === 'path' && body.path.length === 0, 'E1101', 'Response must be ={{ $json }}');
        return { kind: 'return', status };
    }
}
export function analyse(workflow) {
    invariant(isObject(workflow) && typeof workflow.name === 'string' && Array.isArray(workflow.nodes) && isObject(workflow.connections), 'E1000', 'Invalid workflow export');
    invariant(!workflow.pinData || Object.keys(workflow.pinData).length === 0, 'E1101', 'Pinned data is not supported; unpin before compiling');
    invariant(!Object.keys(workflow.staticData ?? {}).length, 'E1101', 'Runtime staticData is not supported');
    invariant(workflow.nodes.length <= 500, 'E1400', 'Workflow exceeds 500 nodes');
    const notes = workflow.nodes.filter(n => n?.type === 'n8n-nodes-base.stickyNote');
    const noteNames = new Set(notes.map(n => n.name));
    for (const [name, c] of Object.entries(workflow.connections)) {
        invariant(isObject(c), 'E1000', 'connections must be an object');
        invariant(!noteNames.has(name) && !Object.values(c).flat(2).some(e => noteNames.has(e?.node)), 'E1400', 'Sticky notes must be unconnected');
    }
    const settings = workflow.settings ?? {};
    for (const k of ['errorWorkflow', 'callerPolicy', 'timezone']) {
        if (k === 'timezone' || k === 'callerPolicy')
            continue;
        invariant(!settings[k], 'E1101', `Unsupported workflow setting ${k}`);
    }
    const nodes = new Map(), ids = new Set();
    for (const n of workflow.nodes) {
        if (n?.type === 'n8n-nodes-base.stickyNote')
            continue;
        const t = checkNode(n);
        invariant(!nodes.has(n.name) && !ids.has(n.id), 'E1000', 'Duplicate node name or id');
        ids.add(n.id);
        try {
            nodes.set(n.name, { name: n.name, id: n.id, ...lower(n, t) });
        }
        catch (e) {
            e.details = { ...e.details, node: n.name };
            throw e;
        }
    }
    const entries = [...nodes.values()].filter(n => n.kind === 'entry');
    invariant(entries.length === 1, 'E1400', 'Exactly one webhook entry required');
    const incoming = new Map(), edges = new Map();
    for (const [name, c] of Object.entries(workflow.connections)) {
        invariant(nodes.has(name), 'E1400', `Unknown source ${name}`);
        keys(c, ['main'], 'connections');
        invariant(Array.isArray(c.main), 'E1400', 'main connections must be an array');
        edges.set(name, c.main.map(out => { invariant(Array.isArray(out) && out.length <= 1, 'E1400', 'Fan-out is unsupported'); return out.map(e => { keys(e, ['node', 'type', 'index'], 'edge'); invariant(nodes.has(e.node) && e.type === 'main' && e.index === 0, 'E1400', 'Invalid edge'); incoming.set(e.node, (incoming.get(e.node) ?? 0) + 1); return e.node; })[0]; }));
    }
    const visited = new Set();
    function walk(name) { invariant(!visited.has(name), 'E1400', 'Cycles and joins are unsupported'); visited.add(name); const n = nodes.get(name), out = edges.get(name) ?? []; invariant((incoming.get(name) ?? 0) === (n.kind === 'entry' ? 0 : 1), 'E1400', 'Exactly one incoming edge required for non-entry nodes'); const count = n.kind === 'return' ? 0 : n.kind === 'branch' ? 2 : 1; invariant(out.filter(Boolean).length === count && out.length <= count, 'E1400', `Wrong number of outputs for ${name}`); if (n.kind === 'return')
        return n; if (n.kind === 'branch')
        return { ...n, yes: walk(out[0]), no: walk(out[1]) }; return { ...n, next: walk(out[0]) }; }
    const graph = walk(entries[0].name);
    invariant(visited.size === nodes.size, 'E1400', 'Unreachable nodes are unsupported');
    // Infer only what is actually known: webhook body is untyped, while Edit Fields
    // constructs a closed scalar record. Never guess the external request schema.
    function validateInput(n, fields = null) {
        function check(e) {
            if (e.kind === 'literal') return e.value === null ? 'null' : typeof e.value;
            if (e.kind === 'path') {
                if (fields === null) {
                    invariant(e.path[0] === 'body', 'E1202', 'Webhook expressions may only access body fields in this release');
                    return 'unknown';
                }
                invariant(e.path.length === 1 && fields.has(e.path[0]), 'E1202', `Unknown or non-scalar mapped field: ${e.path.join('.')}`);
                return fields.get(e.path[0]);
            }
            const args = e.kind === 'binary' ? [e.left, e.right] : [e.value];
            for (const arg of args) invariant(['number','unknown'].includes(check(arg)), 'E1301', 'Numeric expression requires numeric operands');
            return 'number';
        }
        const expect = (e, type) => invariant([type,'unknown'].includes(check(e)), 'E1301', `Expression does not match ${type} contract`, { node: n.name });
        if (n.kind === 'assign') for (const f of n.fields) expect(f.expr, f.type);
        if (n.kind === 'branch') for(const q of n.conditions??[n]){expect(q.left,q.type);expect(q.right,q.type);}
        if (n.kind === 'return') invariant(fields !== null, 'E1202', 'Respond requires a preceding Edit Fields node');
        if (n.next) validateInput(n.next, n.kind === 'assign' ? new Map(n.fields.map(f => [f.name,f.type])) : fields);
        if (n.yes) { validateInput(n.yes,fields); validateInput(n.no,fields); }
    }
    validateInput(graph);
    return { version: 1, name: workflow.name, graph };
}
const helperJS = `function read(value, path) {\n  let current = value;\n  for (const key of path) {\n    if (current === null || typeof current !== 'object' || Array.isArray(current) || !Object.hasOwn(current, key)) throw new WorkflowInputError('Missing property: ' + key);\n    const property = Object.getOwnPropertyDescriptor(current, key);\n    if (!property || !Object.hasOwn(property, 'value')) throw new WorkflowInputError('Expected JSON data property: ' + key);\n    current = property.value;\n  }\n  return current;\n}\nfunction finite(value) { if (!Number.isFinite(value)) throw new WorkflowInputError('Expected finite number'); return value; }\nfunction num(value) { if (typeof value !== 'number') throw new WorkflowInputError('Expected number'); return finite(value); }\nfunction str(value) { if (typeof value !== 'string') throw new WorkflowInputError('Expected string'); return value; }\nfunction bool(value) { if (typeof value !== 'boolean') throw new WorkflowInputError('Expected boolean'); return value; }`;
const helperTS = helperJS.replace('read(value, path)', 'read(value: unknown, path: string[]): unknown').replace('finite(value)', 'finite(value: number): number').replace('num(value)', 'num(value: unknown): number').replace('str(value)', 'str(value: unknown): string').replace('bool(value)', 'bool(value: unknown): boolean');
export function compile(workflow, { functionName = 'runWorkflow', trace = false } = {}) {
    safeKey(functionName);
    invariant(!['run', 'read', 'finite', 'num', 'str', 'bool', 'default', 'class', 'function', 'return', 'const', 'let', 'var', 'import', 'export', 'await', 'yield', 'new', 'if', 'else', 'switch', 'case', 'extends', 'this', 'super', 'delete', 'typeof', 'void', 'in', 'instanceof', 'throw', 'try', 'catch', 'finally', 'while', 'for', 'do', 'break', 'continue', 'with', 'debugger', 'enum', 'implements', 'interface', 'package', 'private', 'protected', 'public', 'static', 'null', 'true', 'false', 'arguments', 'eval', 'Object', 'Array', 'Reflect', 'Number', 'Math', 'Boolean', 'Error', 'Json', 'WorkflowResponse', 'WorkflowInputError'].includes(functionName), 'E1300', 'Reserved function name');
    const ir = analyse(workflow);
    const mappings = [];
    const lines = [], tsLines = [];
    const line = (depth, s, ts = s) => {
        const indent = '  '.repeat(depth);
        lines.push(indent + s);
        tsLines.push(indent + ts);
    };
    const reserved = new Set(['input', functionName, 'read', 'finite', 'num', 'str', 'bool', 'Object', 'Array', 'Number', 'Math', 'Boolean', 'Error', 'WorkflowInputError', 'arguments', 'eval', 'undefined', 'NaN', 'Infinity', 'await', 'yield', 'let', 'const', 'var', 'if', 'else', 'return', 'default', 'new', 'class', 'function', 'import', 'export', 'switch', 'case', 'try', 'catch', 'finally', 'throw', 'for', 'while', 'do', 'break', 'continue', 'with', 'debugger', 'delete', 'typeof', 'void', 'in', 'instanceof', 'this', 'super', 'extends', 'true', 'false', 'null', 'enum', 'implements', 'interface', 'package', 'private', 'protected', 'public', 'static', 'as', 'satisfies']);
    function allocate(preferred, names) {
        let base = /^[A-Za-z_][A-Za-z0-9_]*$/.test(preferred) && !reserved.has(preferred)
            ? preferred : 'value';
        let name = base, suffix = 2;
        while (names.has(name) || reserved.has(name)) name = base + suffix++;
        names.add(name);
        return name;
    }
    const mappedName = name => 'mapped' + name.split(/[^A-Za-z0-9]+/).filter(Boolean)
        .map(word => word[0].toUpperCase() + word.slice(1)).join('').slice(0, 60);
    const step = (node, state, depth) => { if (trace) line(depth, '$trace(' + JSON.stringify(node.id) + ', ' + JSON.stringify(state) + ');'); };
    function emit(n, input, depth, fields = null, inherited = new Map(), names = new Set()) {
        mappings.push({ nodeId: n.id, nodeName: n.name, bodyLine: lines.length + 1 });
        step(n, 'start', depth);
        if (n.kind === 'entry' || n.kind === 'identity') {
            if (n.kind === 'identity') line(depth, '// No Operation: preserve the current item.');
            step(n, 'success', depth);
            emit(n.next, input, depth, fields, inherited, names);
            return;
        }
        const bindings = new Map(inherited);
        const typed = (expr, type) => emitTypedExpr(expr, input, type, fields, bindings);
        const remember = (expr, type, variable) => bindings.set(expressionKey(expr, type), variable);
        if (n.kind === 'assign') {
            // Evaluate fields in their original order. Reuse only previously
            // computed expressions on this exact input record.
            if (n.next.kind === 'return') {
                const entries = [];
                for (const f of n.fields) {
                    const value = typed(f.expr, f.type);
                    let local = bindings.get(expressionKey(f.expr, f.type));
                    if (!local) {
                        local = allocate(f.name, names);
                        line(depth, 'const ' + local + ' = ' + value + ';');
                        remember(f.expr, f.type, local);
                    }
                    entries.push(f.name === local ? local : f.name + ': ' + local);
                }
                step(n, 'success', depth);
                mappings.push({nodeId:n.next.id,nodeName:n.next.name,bodyLine:lines.length+1});
                step(n.next, 'start', depth);
                step(n.next, 'success', depth);
                line(depth, 'return { status: ' + n.next.status + ', body: { ' + entries.join(', ') + ' } };');
                return;
            }
            const v = allocate(mappedName(n.name), names);
            line(depth, 'const ' + v + ' = {');
            for (const f of n.fields) line(depth + 1, f.name + ': ' + typed(f.expr, f.type) + ',');
            line(depth, '};');
            step(n, 'success', depth);
            emit(n.next, v, depth, new Map(n.fields.map(f => [f.name, f.type])), new Map(), names);
            return;
        }
        if (n.kind === 'branch') {
            // A single direct request operand dominates both branches, so its
            // validated value can be shared without evaluating an untaken branch.
            if (!fields && !n.conditions && n.left.kind === 'path') {
                const key = expressionKey(n.left, n.type);
                if (!bindings.has(key)) {
                    const local = allocate(n.left.path.at(-1), names);
                    line(depth, 'const ' + local + ' = ' + typed(n.left, n.type) + ';');
                    remember(n.left, n.type, local);
                }
            }
            const compare = (q, typescript = false) => {
                const left = typed(q.left, q.type), right = typed(q.right, q.type);
                // The method and negation are chosen from compiler-owned constants.
                if(q.op==='contains'||q.op==='notContains') return (q.op==='notContains'?'!':'')+'('+left+').includes('+right+')';
                if(q.op==='startsWith'||q.op==='endsWith') return '('+left+').'+q.op+'('+right+')';
                // The analyser has already proved both operands' scalar contracts.
                // TS may narrow a reused value in a nested branch or reject disjoint
                // literal types (TS2367); widen only the static type, not the value.
                const widen = typescript && ['===', '!=='].includes(q.op) &&
                    (depth > 1 || (q.left.kind === 'literal' && q.right.kind === 'literal' && q.left.value !== q.right.value));
                return (widen ? '(' + left + ' as ' + q.type + ')' : left) + ' ' + q.op + ' ' + right;
            };
            const condition = typescript => n.conditions ? '[' + n.conditions.map(q => compare(q, typescript)).join(', ') + '].'
                + (n.combinator === 'and' ? 'every' : 'some') + '(Boolean)' : compare(n, typescript);
            line(depth, 'if (' + condition(false) + ') {', 'if (' + condition(true) + ') {');
            step(n, 'success', depth + 1);
            emit(n.yes, input, depth + 1, fields, bindings, new Set(names));
            line(depth, '} else {');
            step(n, 'success', depth + 1);
            emit(n.no, input, depth + 1, fields, bindings, new Set(names));
            line(depth, '}');
            return;
        }
        step(n, 'success', depth);
        line(depth, 'return { status: ' + n.status + ', body: ' + input + ' };');
    }
    emit(ir.graph, 'input', 1);
    const header = `// Generated by A8N ${pkg.version}. Edit the n8n workflow, then rebuild.\n`;
    const body = lines.join('\n');
    // Only emit helpers actually referenced by the workflow. num depends on finite.
    const needed = new Set(['read', 'finite', 'num', 'str', 'bool'].filter(name =>
        new RegExp('\\b' + name + '\\(').test(body)));
    if (needed.has('num')) needed.add('finite');
    const selectHelpers = source => source.split(/(?=^function )/m)
        .filter(block => needed.has(/^function (\w+)/.exec(block)?.[1])).join('').trimEnd();
    const inputError = 'export class WorkflowInputError extends Error {}\n\n';
    const js = header + inputError + selectHelpers(helperJS) + `\n\nexport function ${functionName}(input${trace ? ', $trace' : ''}) {\n${body}\n}\n`;
    const ts = header + `export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };\nexport type WorkflowResponse = { status: number; body: Json };\n\n` + inputError + selectHelpers(helperTS) + `\n\nexport function ${functionName}(input: unknown${trace ? ', $trace: (id: string, state: "start" | "success") => void' : ''}): WorkflowResponse {\n${tsLines.join('\n')}\n}\n`;
    return { ir, js, ts, manifest: { version: 1, compiler: pkg.version, workflowHash: hash(canonical(workflow)), functionName, route: ir.graph.path, artifacts: { 'workflow.mjs': hash(js), 'workflow.ts': hash(ts) }, sourceMap: mappings.map(m => ({ ...m, jsLine: js.split('\n').findIndex(l => l.startsWith('export function ')) + 1 + m.bodyLine, tsLine: ts.split('\n').findIndex(l => l.startsWith('export function ')) + 1 + m.bodyLine })) } };
}
