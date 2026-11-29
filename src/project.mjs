import pkg from '../package.json' with { type: 'json' };
import { readFile, readdir, lstat, mkdtemp, mkdir, writeFile, rm, realpath, rename, link, unlink } from 'node:fs/promises';
import { withWorkflowLock } from './lock.mjs';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { emitHttpTarget } from './http-target.mjs';
import { compile } from './compiler.mjs';
import { emitContextAdapter } from './context-contract.mjs';
import { emitFrameworkAdapter, adapterFrameworks } from './framework-target.mjs';
import { formatArtifacts } from './project-format.mjs';
import { readJson, invariant, hash, canonical, endpoint } from './util.mjs';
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
async function generatedPatch(changes) {
    if (!changes.length) return '';
    const scratch = await mkdtemp(join(tmpdir(), 'a8n-build-diff-'));
    try {
        await mkdir(join(scratch,'a'));
        await mkdir(join(scratch,'b'));
        for (const { name, old, data } of changes) {
            if (old !== null) await writeFile(join(scratch,'a',name),old,{mode:0o600});
            await writeFile(join(scratch,'b',name),data,{mode:0o600});
        }
        return await new Promise((resolvePatch, reject) => {
            const child = spawn('git', ['-c','color.ui=false','diff','--no-index','--no-prefix',
                '--no-ext-diff','--no-textconv','--no-renames','--text','--unified=3','--','a','b'],
                {cwd:scratch,stdio:['ignore','pipe','pipe'],windowsHide:true});
            const output = [], errors = [];
            child.stdout.on('data', chunk => output.push(chunk));
            child.stderr.on('data', chunk => errors.push(chunk));
            child.on('error', reject);
            child.on('close', code => {
                if (code === 0 || code === 1) resolvePatch(Buffer.concat(output).toString('utf8'));
                else reject(new Error('Could not create build patch: ' + Buffer.concat(errors).toString('utf8').trim()));
            });
        });
    } finally {
        await rm(scratch,{recursive:true,force:true});
    }
}

export async function buildFile(file, out, { functionName = 'runWorkflow', contract, preset = 'library', framework, format = 'none', formatRoot = process.cwd(), diff = false } = {}) {
    invariant(['library','http'].includes(preset), 'E2300', 'Unknown build preset');
    invariant(framework===undefined||adapterFrameworks.includes(framework),'E2821','Unknown framework adapter');
    const result = compile(await readJson(file), { functionName });
    const output = resolve(out);
    if (diff) return buildOutput(output, result, { functionName, contract, preset, framework, format, formatRoot, diff });
    await mkdir(output, { recursive: true });
    const directory = await realpath(output);
    const built = await withWorkflowLock(join(directory, 'manifest.json'), () =>
        buildOutput(directory, result, { functionName, contract, preset, framework, format, formatRoot, diff }));
    return { ...built, output };
}

async function readArtifact(directory, name) {
    const path = join(directory, name);
    try {
        invariant((await lstat(path)).isFile(), 'E2300', `Output is not a file: ${name}`, {reason:'output-not-file',artifact:name});
        return await readFile(path, 'utf8');
    } catch (e) {
        if (e.code === 'ENOENT') return null;
        throw e;
    }
}

async function installChanges(directory, changes, snapshots) {
    if (!changes.length) return;
    const stage = await mkdtemp(join(directory, '.a8n-build-'));
    const installed = [];
    async function recheck(name, expected) {
        invariant(await readArtifact(directory, name) === expected, 'E2300', `Output changed during build: ${name}`, {reason:'output-changed',artifact:name});
    }
    try {
        for (const { name, data, old } of changes) {
            await writeFile(join(stage, name), data, { mode: 0o600 });
            if (old !== null) await writeFile(join(stage, name + '.previous'), old, { mode: 0o600 });
        }
        for (const [name, old] of snapshots) await recheck(name, old);
        // Install the manifest last. Stage all bytes first, then check each target
        // immediately before replacing it. Exclusive links protect newly created files.
        for (const change of changes) {
            const { name, old } = change;
            const path = join(directory, name), staged = join(stage, name);
            await recheck(name, old);
            if (old === null) await link(staged, path);
            else await rename(staged, path);
            installed.push(change);
        }
    } catch (error) {
        for (const { name, old, data } of installed.reverse()) {
            if (await readArtifact(directory, name) !== data) continue;
            const path = join(directory, name);
            if (old === null) await unlink(path);
            else await rename(join(stage, name + '.previous'), path);
        }
        throw error;
    } finally {
        await rm(stage, { recursive: true, force: true });
    }
}

async function buildOutput(output, result, { functionName, contract, preset, framework, format, formatRoot, diff }) {
    const originalManifest = await readArtifact(output, 'manifest.json');
    const previous = originalManifest === null ? null : JSON.parse(originalManifest);
    const files = { 'workflow.ts': result.ts, 'workflow.mjs': result.js };
    if (preset === 'http') {
        files['server.mjs'] = emitHttpTarget(result.manifest.route,functionName);
        result.manifest.artifacts['server.mjs'] = hash(files['server.mjs']);
    } else {
        invariant(!previous?.artifacts?.['server.mjs'], 'E2300','Previous build contains an HTTP server; use --preset http or a new output directory',{reason:'previous-http'});
    }
    if (contract) {
        files['context.ts'] = emitContextAdapter(contract, functionName);
        result.manifest.contextHash = hash(contract);
        result.manifest.artifacts['context.ts'] = hash(files['context.ts']);
    } else {
        invariant(!previous?.artifacts?.['context.ts'], 'E2600', 'Previous build contains a context adapter; supply the contract or use a new output directory',{reason:'previous-context'});
    }
    if(framework){
        files['integration.ts']=emitFrameworkAdapter(framework,functionName,'typescript');
        files['integration.mjs']=emitFrameworkAdapter(framework,functionName,'javascript');
        result.manifest.framework=framework;
        for(const name of ['integration.ts','integration.mjs'])result.manifest.artifacts[name]=hash(files[name]);
    }else{
        invariant(!previous?.artifacts?.['integration.ts']&&!previous?.artifacts?.['integration.mjs'],'E2821','Previous build contains a framework adapter; select a framework or use a new output directory',{reason:'previous-framework'});
    }
    await formatArtifacts(files,result.manifest,{mode:format,root:formatRoot,out:output});
    files['manifest.json'] = JSON.stringify(result.manifest, null, 2) + '\n';
    const changes = [], snapshots = new Map();
    for (const [name, data] of Object.entries(files)) {
        const raw = name === 'manifest.json' ? originalManifest : await readArtifact(output, name);
        snapshots.set(name, raw);
        // Generated artifacts are LF. Git with core.autocrlf (the Windows default)
        // rewrites applied patches as CRLF; a line-ending-only difference is not a
        // hand edit. Comparisons use LF; the raw bytes are kept for rechecks.
        const old = raw === null ? null : raw.replace(/\r\n/g, '\n');
        if (old !== null) {
            if (old === data) continue;
            if (name === 'manifest.json') {
                invariant(['0.0.1', '0.0.2', '0.0.3', '0.0.4', '0.1.0', '0.1.1', '0.1.2', '0.1.3', '0.1.4', '0.1.5', '0.1.6', '0.1.7', '0.1.8', '0.1.9', '0.1.10', '0.2.0', '0.3.0', '0.4.0', '0.4.1', '0.4.2', pkg.version].includes(previous?.compiler) && hash(JSON.parse(old)) === hash(previous),
                    'E2300', 'Refusing to replace unrelated or changed manifest',{reason:'manifest-conflict'});
            } else {
                invariant(previous?.artifacts?.[name] === hash(old), 'E2300', `Refusing to overwrite modified or non-generated ${name}`,{reason:'artifact-conflict',artifact:name});
            }
        }
        changes.push({name,old:raw,data});
    }
    if (diff) return { output, manifest:result.manifest, patch:await generatedPatch(changes) };
    await installChanges(output, changes, snapshots);
    return { output, manifest: result.manifest };
}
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
