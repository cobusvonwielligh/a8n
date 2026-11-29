// Opt-in proofs against real Hono and Next.js HTTP servers. Installs are
// networked but pinned; fixture services are simulated and have no external effects.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, cp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync, execSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { previewNative, applyNative } from '../src/native-integration.mjs';

const REAL = process.env.A8N_REAL_RUNTIME === '1';
const opts = {
  skip: REAL ? false : 'set A8N_REAL_RUNTIME=1 to run real-web-runtime proofs (network npm install)',
  timeout: 15 * 60 * 1000,
};
const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function install(t, name) {
  const src = join(FIXTURES, name);
  const root = await mkdtemp(join(tmpdir(), 'a8n-web-real-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 5 }));
  await cp(src, root, {
    recursive: true,
    filter: path => !/(^|[\\/])(node_modules|dist|\.next|\.a8n)([\\/]|$)/.test(relative(src, path)),
  });
  execFileSync('git', ['init', '-q', root]);
  execSync('npm ci --ignore-scripts --no-audit --no-fund', {
    cwd: root,
    stdio: 'pipe',
    timeout: 10 * 60 * 1000,
  });
  return root;
}

const plan = target => ({
  version: 2,
  target,
  name: 'createOrderHandler',
  file: 'src/orders/create-order.handler.ts',
  input: { file: 'src/orders/order.types.ts', symbol: 'CreateOrder' },
  output: { file: 'src/orders/order.types.ts', symbol: 'SavedOrder' },
  services: [
    { name: 'pricing', file: 'src/pricing/pricing.service.ts', symbol: 'PricingService' },
    { name: 'orders', file: 'src/orders/orders.repository.ts', symbol: 'OrdersRepository' },
  ],
  steps: [
    { id: 'total', service: 'pricing', method: 'quote', args: [{ ref: 'input', path: ['amount'] }, { ref: 'input', path: ['couponCode'] }] },
    { id: 'saved', service: 'orders', method: 'save', args: [{ ref: 'input', path: ['customerId'] }, { ref: 'total', path: [] }] },
  ],
  returns: { ref: 'saved', path: [] },
});

async function generated(t, fixture, target) {
  const root = await install(t, fixture);
  const nativePlan = plan(target);
  const preview = await previewNative(root, nativePlan);
  assert.equal(preview.verification.passed, true, JSON.stringify(preview.verification));
  await applyNative(root, nativePlan, preview.revision);
  const compiler = join(root, 'node_modules/typescript/bin/tsc');
  const compile = config => {
    try {
      execFileSync(process.execPath, [compiler, '-p', config], {
        cwd: root,
        stdio: 'pipe',
        timeout: 5 * 60 * 1000,
      });
    } catch (error) {
      throw new Error(`${config} typecheck failed:\n${error.stdout ?? ''}\n${error.stderr ?? ''}`, { cause: error });
    }
  };
  compile('.');
  if (target === 'next-handler') {
    compile('tsconfig.runtime.json');
    await writeFile(join(root, 'dist/package.json'), '{"type":"commonjs"}\n');
  }
  const handlerPath = join(root, 'src/orders/create-order.handler.ts');
  const source = await readFile(handlerPath, 'utf8');
  const sourceHash = createHash('sha256').update(source).digest('hex');
  const load = target === 'next-handler'
    ? path => createRequire(join(root, 'dist/package.json'))(join(root, 'dist', path))
    : path => import(pathToFileURL(join(root, 'dist', path)).href);
  const [{ PricingService }, { OrdersRepository }] = await Promise.all([
    load('pricing/pricing.service.js'),
    load('orders/orders.repository.js'),
  ]);
  return {
    root,
    sourceHash,
    pricing: new PricingService(),
    orders: new OrdersRepository(),
  };
}

async function freePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

async function startServer(t, root, args, url, env = {}) {
  const child = spawn(process.execPath, args, {
    cwd: root,
    env: { ...process.env, ...env, NEXT_TELEMETRY_DISABLED: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '', stderr = '';
  const append = (current, chunk) => (current + chunk.toString()).slice(-20000);
  child.stdout.on('data', chunk => { stdout = append(stdout, chunk); });
  child.stderr.on('data', chunk => { stderr = append(stderr, chunk); });
  const exited = new Promise(resolve => child.once('exit', (code, signal) => resolve({ code, signal })));
  t.after(async () => {
    if (child.exitCode !== null) return;
    child.kill('SIGTERM');
    await Promise.race([exited, sleep(5000)]);
    if (child.exitCode === null) child.kill('SIGKILL');
  });
  const deadline = Date.now() + 90_000;
  let lastError;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`server exited (${child.exitCode}): ${stdout}\n${stderr}`);
    try {
      const response = await fetch(url);
      if (response.status === 200) return { child, logs: () => stdout + stderr };
      lastError = new Error(`readiness returned HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await sleep(250);
  }
  throw new Error(`server did not become ready: ${lastError}\n${stdout}\n${stderr}`);
}

async function assertRequests(t, fixture, target, serverArgs, readinessPath) {
  const runtime = await generated(t, fixture, target);
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const server = await startServer(t, runtime.root, serverArgs(port), base + readinessPath,
    target === 'hono-handler' ? { PORT: String(port) } : {});
  const route = target === 'hono-handler' ? '/orders' : '/api/orders';
  const send = (body, raw = false) => fetch(base + route, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: raw ? body : JSON.stringify(body),
  });

  const body = { customerId: 'c-1', currency: 'EUR', amount: 100, couponCode: 'SAVE10' };
  const discounted = await send(body);
  const discountedText = await discounted.text();
  assert.equal(discounted.status, 200, `${discountedText}\n${server.logs()}`);
  const discountedResult = JSON.parse(discountedText);
  const serviceTotal = runtime.pricing.quote(body.amount, body.couponCode);
  assert.deepEqual(discountedResult, await runtime.orders.save(body.customerId, serviceTotal));
  assert.deepEqual(discountedResult, { id: 'c-1:90', total: 90 });

  const plainBody = { customerId: 'c-2', currency: 'EUR', amount: 40 };
  const plain = await send(plainBody);
  assert.equal(plain.status, 200);
  const plainResult = await plain.json();
  assert.deepEqual(plainResult, await runtime.orders.save(
    plainBody.customerId,
    runtime.pricing.quote(plainBody.amount),
  ));
  assert.deepEqual(plainResult, { id: 'c-2:40', total: 40 });

  const malformed = await send('{', true);
  assert.equal(malformed.status, 400);
  assert.deepEqual(await malformed.json(), { error: 'invalid order body' });
  const invalid = await send({ customerId: 7, currency: 'EUR', amount: 40 });
  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), { error: 'invalid order body' });
  const rejected = await send({ customerId: 'reject', currency: 'EUR', amount: 40 });
  assert.equal(rejected.status, 500);
  assert.deepEqual(await rejected.json(), { error: 'service unavailable' });

  t.diagnostic(`${target} simulated services: discounted 200 ${JSON.stringify(discountedResult)}; plain 200 ${JSON.stringify(plainResult)}; malformed/invalid 400; rejected service 500`);
  t.diagnostic(`${target} generated handler sha256=${runtime.sourceHash}; server log=${server.logs().trim().split('\n').join(' | ') || '(no stdout/stderr)'}`);
}

test('real Hono: generated handler over HTTP via Hono and @hono/node-server', opts, async t => {
  await assertRequests(
    t,
    'native-hono-real',
    'hono-handler',
    port => ['server.mjs'],
    '/health',
  );
});

test('real Next.js App Router: generated handler over the Next.js HTTP server', opts, async t => {
  await assertRequests(
    t,
    'native-next-real',
    'next-handler',
    port => [
      join('node_modules', 'next', 'dist', 'bin', 'next'),
      'dev',
      '--webpack',
      '--hostname',
      '127.0.0.1',
      '--port',
      String(port),
    ],
    '/',
  );
});
