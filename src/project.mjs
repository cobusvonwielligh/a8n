import { readFile, readdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { emitHttpTarget } from './http-target.mjs';
import { compile } from './compiler.mjs';
import { emitContextAdapter } from './context-contract.mjs';
import { readJson, writeJson, writeAtomic, invariant, hash, canonical, endpoint } from './util.mjs';
export async function scanContext(root = process.cwd()) { const pkg = await readJson(join(root, 'package.json')).catch(() => ({})); const tsconfig = await readFile(join(root, 'tsconfig.json'), 'utf8').catch(() => null); const files = []; async function walk(dir, depth) { if (depth > 4 || files.length >= 200)
    return; for (const entry of (await readdir(join(root, dir), { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    if (files.length >= 200)
        break;
    const path = join(dir, entry.name);
    if (entry.name.startsWith('.') || ['node_modules', 'dist', 'build', 'coverage', 'generated', 'vendor'].includes(entry.name) || entry.isSymbolicLink())
        continue;
    if (entry.isDirectory())
        await walk(path, depth + 1);
    else if (/\.(ts|tsx|js|mjs|cjs)$/.test(entry.name))
        files.push(path.split('\\').join('/'));
} } await walk('', 0); const deps = { ...pkg.dependencies, ...pkg.devDependencies }; const framework = ['@nestjs/core', 'fastify', 'express', 'next'].find(x => deps[x]) ?? null; return { version: 1, name: pkg.name ?? null, moduleSystem: pkg.type ?? 'commonjs', framework, dependencies: canonical(deps), tsconfigHash: tsconfig ? hash(tsconfig) : null, sourcePaths: files.sort(), scope: 'metadata only; no source contents or secrets' }; }
export async function buildFile(file, out, { functionName = 'runWorkflow', contract, preset = 'library' } = {}) { invariant(['library','http'].includes(preset), 'E2300', 'Unknown build preset'); const workflow = await readJson(file); const result = compile(workflow, { functionName }); const output = resolve(out); const previous = await readJson(join(output, 'manifest.json')).catch(e => { if (e.code === 'ENOENT')
    return null; throw e; }); const files = { 'workflow.ts': result.ts, 'workflow.mjs': result.js }; if (preset === 'http') { files['server.mjs'] = emitHttpTarget(result.manifest.route,functionName); result.manifest.artifacts['server.mjs'] = hash(files['server.mjs']); } else invariant(!previous?.artifacts?.['server.mjs'], 'E2300','Previous build contains an HTTP server; use --preset http or a new output directory'); if (contract) {
    files['context.ts'] = emitContextAdapter(contract, functionName);
    result.manifest.contextHash = hash(contract);
    result.manifest.artifacts['context.ts'] = hash(files['context.ts']);
}
else
    invariant(!previous?.artifacts?.['context.ts'], 'E2600', 'Previous build contains a context adapter; supply the contract or use a new output directory'); files['manifest.json'] = JSON.stringify(result.manifest, null, 2) + '\n'; for (const [name, data] of Object.entries(files)) {
    const path = join(output, name);
    const exists = await stat(path).catch(() => null);
    if (exists) {
        invariant(exists.isFile(), 'E2300', `Output is not a file: ${name}`);
        const old = await readFile(path, 'utf8');
        if (old !== data) {
            if (name === 'manifest.json') {
                let prev;
                try {
                    prev = JSON.parse(old);
                }
                catch { }
                invariant(['0.0.1','0.0.2'].includes(prev?.compiler), 'E2300', 'Refusing to replace unrelated manifest');
            }
            else
                invariant(previous?.artifacts?.[name] === hash(old), 'E2300', `Refusing to overwrite modified or non-generated ${name}`);
        }
    }
} for (const [name, data] of Object.entries(files))
    await writeAtomic(join(output, name), data); return { output, manifest: result.manifest }; }
export async function verifyFile(file, fixtures, { referenceUrl, fetcher = fetch } = {}) { const w = await readJson(file), tests = await readJson(fixtures); invariant(Array.isArray(tests) && tests.length > 0, 'E2301', 'Fixtures must be a nonempty array'); const { js, manifest } = compile(w); const { runWorkflow } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64')); invariant(tests.every(t => t && typeof t.name === 'string' && t.name.trim() && t.body && typeof t.body === 'object' && !Array.isArray(t.body) && t.expected && Number.isInteger(t.expected.status) && t.expected.status >= 200 && t.expected.status <= 599 && Object.hasOwn(t.expected,'body')), 'E2301','Invalid fixture; no requests sent'); invariant(new Set(tests.map(t=>t.name)).size===tests.length,'E2301','Duplicate fixture name'); const results = []; const ref = referenceUrl ? endpoint(referenceUrl) : null; for (const t of tests) {
    invariant(t && typeof t.name === 'string' && t.body && t.expected && Number.isInteger(t.expected.status), 'E2301', 'Invalid fixture');
    let native, reference = null, error = null;
    try {
        native = runWorkflow({ body: t.body });
        if (ref) {
            const res = await fetcher(ref, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(t.body), redirect: 'error', signal: AbortSignal.timeout(30000) });
            reference = { status: res.status, body: await res.json() };
        }
    }
    catch (e) {
        error = e.message;
    }
    const equal = (a, b) => hash(a ?? null) === hash(b ?? null);
    const passed = !error && equal(native, t.expected) && (!ref || equal(reference, t.expected) && equal(native, reference));
    results.push({ name: t.name, passed, native, reference, error });
} return { workflowHash: manifest.workflowHash, mode: ref ? 'live-reference-and-acceptance' : 'native-acceptance-only', referenceProvenance: ref ? 'caller-supplied HTTP endpoint; n8n identity and revision not independently verified' : null, passed: results.every(x => x.passed), results }; }
