import assert from 'node:assert/strict';
import test from 'node:test';
import { createProvider, synthesize, synthesizeTeam } from '../src/index.mjs';

test('cancelling a provider request interrupts the pending transport', async () => {
  const controller = new AbortController();
  let transportSignal;
  const provider = createProvider({
    provider: 'ollama', model: 'local',
    fetcher: async (_url, { signal }) => {
      transportSignal = signal;
      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    }
  });
  const pending = provider.complete('system', 'user', { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(transportSignal.aborted, true);
});

test('synthesis discards a late response and spends no further attempts after cancellation', async () => {
  const controller = new AbortController();
  let calls = 0;
  const provider = { async complete(_system, _user, { signal }) {
    assert.equal(signal, controller.signal);
    calls++;
    controller.abort();
    return 'malformed response';
  } };
  await assert.rejects(synthesize(provider, { prompt: 'discount', signal: controller.signal }), { name: 'AbortError' });
  assert.equal(calls, 1);
});

test('team cancellation reaches both parallel planning roles and prevents authoring', async () => {
  const controller = new AbortController();
  const started = [], transports=[];
  const provider = { async complete(_system, _user, { signal }) {
    transports.push(signal);
    return new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  } };
  const pending = synthesizeTeam(provider, {
    prompt: 'discount', signal: controller.signal, onStage: stage => started.push(stage)
  });
  await Promise.resolve();
  assert.equal(transports.length,2);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.ok(transports.every(s=>s.aborted));
  assert.deepEqual(started, [
    { role: 'architect', state: 'running' },
    { role: 'test-designer', state: 'running' }
  ]);
});

test('a pre-cancelled request never contacts the provider', async () => {
  let calls = 0;
  const provider = createProvider({ provider: 'ollama', model: 'local', fetcher: () => { calls++; } });
  await assert.rejects(provider.complete('system', 'user', { signal: AbortSignal.abort() }), { name: 'AbortError' });
  assert.equal(calls, 0);
});

test('configurable model deadline bounds requests without a caller signal', async () => {
  const params = { provider: 'ollama', model: 'local' };
  for (const value of ['', 'no', '-1', '0', '1.2', '900001']) {
    assert.throws(() => createProvider({ ...params, env: { A8N_MODEL_TIMEOUT_MS: value } }), { code: 'E2200' });
  }
  const provider = createProvider({
    ...params, env: { A8N_MODEL_TIMEOUT_MS: '5' },
    fetcher: async (_url, { signal }) => new Promise((_resolve, reject) => {
      const guard = setTimeout(() => reject(new Error('Deadline missed')), 1000);
      signal.addEventListener('abort', () => {
        clearTimeout(guard);
        reject(signal.reason);
      }, { once: true });
    })
  });
  await assert.rejects(provider.complete('system', 'user'), { name: 'TimeoutError' });
});
