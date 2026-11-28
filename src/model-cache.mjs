import { mkdir, readFile, realpath, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { hash, invariant, writeAtomic } from './util.mjs';

const slots = 64;
const maxBytes = 128 * 1024;
const ttlMs = 24 * 60 * 60 * 1000;

// A fixed number of slots bounds retained data without a shared index or eviction lock.
// Every record carries the full key, so a collision only replaces the previous entry.
export function modelCache(env, workspace) {
  const mode = env.A8N_MODEL_CACHE ?? 'off';
  invariant(['on', 'off', 'bypass', 'clear'].includes(mode), 'E2200', 'A8N_MODEL_CACHE must be on, off, bypass or clear');
  if (mode === 'off' || mode === 'bypass') return null;

  const cacheRoot = resolve(env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'a8nexus', 'model-v1');
  let initialized;
  function directory() {
    initialized ??= realpath(workspace).then(async root => {
      const dir = join(cacheRoot, hash(root));
      if (mode === 'clear') {
        await Promise.all(Array.from({ length: slots }, (_, i) => unlink(join(dir, String(i))).catch(e => {
          if (e.code !== 'ENOENT') throw e;
        })));
      } else {
        await mkdir(dir, { recursive: true, mode: 0o700 });
      }
      return dir;
    });
    return initialized;
  }

  return async function lookup(request) {
    const dir = await directory();
    if (mode === 'clear') return null;
    const key = hash(request);
    const file = join(dir, String(parseInt(key.slice(0, 2), 16) % slots));
    return {
      async read() {
        let entry;
        try { entry = JSON.parse(await readFile(file, 'utf8')); }
        catch (e) { if (e.code === 'ENOENT' || e instanceof SyntaxError) return null; throw e; }
        const age = Date.now() - entry?.at;
        return entry?.key === key && Number.isSafeInteger(entry.at) && age >= 0 && age < ttlMs &&
          typeof entry.text === 'string' ? entry.text : null;
      },
      async write(text) {
        const record = JSON.stringify({ key, at: Date.now(), text });
        if (Buffer.byteLength(record) <= maxBytes) await writeAtomic(file, record);
      }
    };
  };
}
