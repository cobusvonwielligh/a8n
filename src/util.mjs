import { createHash, randomUUID } from 'node:crypto';
import { readFile, mkdir, rename, open, link, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';
export class NexusError extends Error {
    constructor(code, message, details = {}) { super(message); this.name = 'NexusError'; this.code = code; this.details = details; }
}
export function invariant(ok, code, message, details) { if (!ok)
    throw new NexusError(code, message, details); }
export const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
export const own = (x, k) => Object.hasOwn(x, k);
export const canonical = x => Array.isArray(x) ? x.map(canonical) : isObject(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, canonical(x[k])])) : x;
export const hash = x => createHash('sha256').update(typeof x === 'string' ? x : JSON.stringify(canonical(x))).digest('hex');
export const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
export async function writeAtomic(file, text, { exclusive = false } = {}) {
    await mkdir(dirname(file), { recursive: true });
    const tmp = `${file}.${randomUUID()}.tmp`;
    const handle = await open(tmp, 'wx', 0o600);
    try {
        try { await handle.writeFile(text); }
        finally { await handle.close(); }
        if (exclusive) await link(tmp, file);
        else await rename(tmp, file);
    } finally {
        await unlink(tmp).catch(e => { if (e.code !== 'ENOENT') throw e; });
    }
}
export const writeJson = (file, data, options) => writeAtomic(file, JSON.stringify(data, null, 2) + '\n', options);
export function keys(obj, allowed, label) { invariant(isObject(obj), 'E1000', `${label} must be an object`); for (const k of Object.keys(obj))
    invariant(allowed.includes(k), 'E1101', `Unsupported ${label} field: ${k}`); }
export function safeKey(k) { invariant(typeof k === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(k) && !['__proto__', 'prototype', 'constructor'].includes(k), 'E1201', `Unsupported property: ${k}`); return k; }
export async function requestJson(url, options = {}, fetcher = fetch) { const res = await fetcher(url, { ...options, redirect: 'error', signal: options.signal ?? AbortSignal.timeout(60000) }); if (!res.ok)
    throw new NexusError('E2000', `HTTP ${res.status} from ${new URL(url).origin}`); return res.json(); }
export function endpoint(value) { const u = new URL(value); invariant(!u.username && !u.password && !u.search && !u.hash, 'E2001', 'Endpoint must not contain credentials, query or fragment'); invariant(u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)), 'E2001', 'Use HTTPS or loopback HTTP'); return u.href.replace(/\/$/, ''); }
