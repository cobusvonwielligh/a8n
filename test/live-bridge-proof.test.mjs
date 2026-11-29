import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { preflight } from '../scripts/live-bridge.mjs';

const script = fileURLToPath(new URL('../scripts/live-bridge.mjs', import.meta.url));

test('live proof reports missing owner authorization without attempting network access', () => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('N8N_') && key !== 'A8N_N8N_DISPOSABLE'));
  const result = spawnSync(process.execPath, [script], { encoding: 'utf8', env });
  assert.equal(result.status, 2);
  const report = JSON.parse(result.stdout);
  assert.equal(report.status, 'blocked');
  assert.equal(report.mode, 'authenticated-live');
  assert.equal(report.simulated, false);
  assert.match(report.reason, /owner-issued N8N_API_KEY/);
});

test('live proof refuses non-loopback hosts and URL-embedded credentials', () => {
  const auth = { N8N_API_KEY: 'test-only', A8N_N8N_DISPOSABLE: '1' };
  assert.match(preflight({ ...auth, N8N_URL: 'https://n8n.example.com' }), /loopback/);
  assert.match(preflight({ ...auth, N8N_URL: ['http://', 'user', ':', 'pass', '@127.0.0.1:5678'].join('') }), /must not contain credentials/);
  assert.equal(preflight({ ...auth, N8N_URL: 'http://127.0.0.1:5678' }), null);
});
