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
// On Windows, replacing a file fails with EPERM/EACCES/EBUSY while another
// process (an indexer, antivirus or a concurrent reader) briefly holds the
// target. Retry those transient errors a bounded number of times there; other
// platforms and other errors fail immediately, exactly as before.
const TRANSIENT = new Set(['EPERM', 'EACCES', 'EBUSY']);
export async function replaceFile(source, target, { platform = process.platform, attempts = 8, delay = 15, move = rename } = {}) {
    for (let i = 1; ; i++) {
        try { return await move(source, target); }
        catch (e) {
            if (platform !== 'win32' || !TRANSIENT.has(e?.code) || i >= attempts) throw e;
            await new Promise(r => setTimeout(r, delay * i));
        }
    }
}
export async function writeAtomic(file, text, { exclusive = false } = {}) {
    await mkdir(dirname(file), { recursive: true });
    const tmp = `${file}.${randomUUID()}.tmp`;
    const handle = await open(tmp, 'wx', 0o600);
    try {
        try { await handle.writeFile(text); }
        finally { await handle.close(); }
        if (exclusive) await link(tmp, file);
        else await replaceFile(tmp, file);
    } finally {
        await unlink(tmp).catch(e => { if (e.code !== 'ENOENT') throw e; });
    }
}
export const writeJson = (file, data, options) => writeAtomic(file, JSON.stringify(data, null, 2) + '\n', options);
export function keys(obj, allowed, label) { invariant(isObject(obj), 'E1000', `${label} must be an object`); for (const k of Object.keys(obj))
    invariant(allowed.includes(k), 'E1101', `Unsupported ${label} field: ${k}`); }
export function safeKey(k) { invariant(typeof k === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(k) && !['__proto__', 'prototype', 'constructor'].includes(k), 'E1201', `Unsupported property: ${k}`); return k; }
export async function requestJson(url, options = {}, fetcher = fetch) {
    const signal = options.signal ?? AbortSignal.timeout(60000);
    const origin = new URL(url).origin;
    let res;
    try {
        signal.throwIfAborted();
        res = await fetcher(url, { ...options, redirect: 'error', signal });
        signal.throwIfAborted();
    } catch {
        signal.throwIfAborted();
        throw new NexusError('E2002', 'Unable to reach ' + origin + '. Check the endpoint, connection and TLS configuration.');
    }
    if (!res.ok) {
        const status = res.status;
        const advice = status === 401 || status === 403 ? 'Check API credentials and permissions.'
            : status === 404 ? 'Check the endpoint and requested resource or model.'
            : status === 429 ? 'Rate limit or quota reached; check usage and try again later.'
            : status >= 500 ? 'Remote service unavailable; check service status before retrying.'
            : status === 400 || status === 422 ? 'Check the request configuration and supported options.'
            : 'Check the remote service configuration.';
        throw new NexusError('E2000', `HTTP ${status} from ${origin}. ${advice}`, { status });
    }
    try {
        const data = await res.json();
        signal.throwIfAborted();
        return data;
    } catch {
        signal.throwIfAborted();
        throw new NexusError('E2003', 'Invalid or unreadable JSON response from ' + origin + '. Check the endpoint and service response format.');
    }
}
export function endpoint(value) { let u; try { u = new URL(value); } catch { throw new NexusError('E2001', 'Enter a valid absolute endpoint URL.'); } invariant(!u.username && !u.password && !u.search && !u.hash, 'E2001', 'Endpoint must not contain credentials, query or fragment'); invariant(u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)), 'E2001', 'Use HTTPS or loopback HTTP'); return u.href.replace(/\/$/, ''); }
