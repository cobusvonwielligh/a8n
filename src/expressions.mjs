import { invariant, safeKey } from './util.mjs';
// Intentionally small grammar: literal, $json paths, parentheses and numeric arithmetic.
// No eval, arbitrary calls, dynamic keys, globals, or interpolated strings.
const tokenPattern = /\s*(?:(\$json\b)|([A-Za-z_][A-Za-z0-9_]*)|(\d+(?:\.\d+)?)|("(?:[^"\\]|\\.)*")|([()+*/%.\-]))/y;
export function parseValue(value) {
    if (typeof value !== 'string' || !value.startsWith('=')) {
        invariant(value === null || ['string', 'number', 'boolean'].includes(typeof value), 'E1200', 'Only scalar literals are supported');
        invariant(typeof value !== 'number' || Number.isFinite(value), 'E1200', 'Non-finite literal');
        invariant(typeof value !== 'string' || !value.includes('{{'), 'E1200', 'Mixed template interpolation is unsupported');
        return { kind: 'literal', value };
    }
    const match = /^=\{\{([\s\S]*)\}\}$/.exec(value);
    invariant(match, 'E1200', 'Expected a full n8n expression ={{ ... }}');
    const s = match[1].trim(), ts = [];
    invariant(s.length <= 2048, 'E1200', 'Expression exceeds 2048 characters');
    let pos = 0;
    while (pos < s.length) {
        tokenPattern.lastIndex = pos;
        const m = tokenPattern.exec(s);
        invariant(m, 'E1200', `Unsupported expression at offset ${pos}`);
        pos = tokenPattern.lastIndex;
        // Adjacent minus characters form a JavaScript decrement token, not
        // two pure arithmetic operators. Do not reinterpret mutating syntax.
        invariant(m[5] !== '-' || s[pos] !== '-', 'E1200', 'Decrement is unsupported; separate arithmetic minus operators with whitespace');
        // Leading-zero numerals may have legacy octal semantics or be invalid
        // in JavaScript. Accept only unambiguous decimal literals.
        invariant(!m[3] || !/^0\d/.test(m[3]), 'E1200', 'Leading-zero numeric literals are unsupported');
        ts.push(m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5]);
    }
    invariant(ts.length <= 256, 'E1200', 'Expression exceeds 256 tokens');
    let i = 0;
    const peek = () => ts[i];
    const take = () => ts[i++];
    function atom() {
        const t = take();
        invariant(t !== undefined, 'E1200', 'Incomplete expression');
        if (t === '(') {
            const a = expr(0);
            invariant(take() === ')', 'E1200', 'Expected closing parenthesis');
            return a;
        }
        if (t === '-')
            return { kind: 'unary', op: '-', value: atom() };
        if (t === 'Math') {
            invariant(take() === '.', 'E1200', 'Expected Math method');
            const method=take();
            invariant(['round','floor','ceil','abs'].includes(method)&&take()==='(', 'E1200', 'Only Math.round/floor/ceil/abs are supported');
            const value=expr(0);
            invariant(take()===')','E1200','Expected closing parenthesis');
            return method==='round'?{kind:'round',value}:{kind:'math',method,value};
        }
        if (t === '$json') {
            const path = [];
            while (peek() === '.') {
                take();
                path.push(safeKey(take()));
            }
            return { kind: 'path', path };
        }
        if (['true', 'false', 'null'].includes(t))
            return { kind: 'literal', value: JSON.parse(t) };
        if (/^\d/.test(t)) {
            const value = Number(t);
            invariant(Number.isFinite(value), 'E1200', 'Non-finite number');
            return { kind: 'literal', value };
        }
        if (t.startsWith('"')) {
            try { return { kind: 'literal', value: JSON.parse(t) }; }
            catch { invariant(false, 'E1200', 'Invalid JSON string literal in expression'); }
        }
        invariant(false, 'E1200', `Unsupported expression token: ${t}`);
    }
    const prec = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2 };
    function expr(min) { let left = atom(); while (Object.hasOwn(prec, peek()) && prec[peek()] >= min) {
        const op = take();
        left = { kind: 'binary', op, left, right: expr(prec[op] + 1) };
    } return left; }
    const result = expr(0);
    invariant(i === ts.length, 'E1200', `Unexpected expression token: ${peek()}`);
    return result;
}
// The analysis pass proves mapped fields are closed scalar records. Avoid
// checking those values twice; external request fields still go through guards.
export function emitExpr(e, variable, fields = null, bindings = new Map()) {
    const numeric = value => emitTypedExpr(value, variable, 'number', fields, bindings);
    switch (e.kind) {
        case 'literal': return JSON.stringify(e.value);
        case 'path': return fields && e.path.length === 1
            ? variable + '.' + e.path[0]
            : e.path.length ? `read(${variable}, ${JSON.stringify(e.path)})` : variable;
        case 'unary': return `finite(-(${numeric(e.value)}))`;
        case 'math': return `finite(Math.${e.method}(${numeric(e.value)}))`;
        case 'round': return `finite(Math.round(${numeric(e.value)}))`;
        case 'binary': return `finite(${numeric(e.left)} ${e.op} ${numeric(e.right)})`;
        default: throw new Error('Invalid expression IR');
    }
}
export const expressionKey = (e, type) => JSON.stringify([type, e]);
export function emitTypedExpr(e, variable, type, fields = null, bindings = new Map()) {
    const existing = bindings.get(expressionKey(e, type));
    if (existing) return existing;
    const expression = emitExpr(e, variable, fields, bindings);
    const proven = e.kind === 'literal' ? typeof e.value
        : e.kind === 'path' ? fields?.get(e.path[0])
        : 'number';
    if (proven === type) return expression;
    const guard = { number: 'num', string: 'str', boolean: 'bool' }[type];
    return `${guard}(${expression})`;
}
