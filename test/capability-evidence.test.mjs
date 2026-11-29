import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReport, capabilityIds } from '../scripts/capability-evidence.mjs';

const commit = 'a'.repeat(40);
const record = (overrides = {}) => ({
  capability: 'node:webhook@2',
  kind: 'unit-typecheck',
  status: 'passed',
  commit,
  source: 'synthetic',
  command: 'synthetic test command',
  artifact: 'synthetic fixture',
  ...overrides
});
const report = records => buildReport(commit, { version: 1, records });
const cell = (value, id, kind) => value.capabilities.find(item => item.id === id).evidence.find(item => item.kind === kind);

test('capability inventory includes actual exported families with absent evidence', () => {
  const ids = capabilityIds();
  for (const id of ['node:webhook@2', 'node:set@3.4', 'native:next-handler', 'adapter:hono', 'provider:openai']) {
    assert.ok(ids.includes(id), id);
  }
  assert.deepEqual(ids, [...ids].sort());
  const value = report([]);
  assert.equal(value.capabilities.length, ids.length);
  assert.equal(cell(value, 'node:webhook@2', 'unit-typecheck').status, 'absent');
  assert.equal(value.capabilities.every(item => item.evidence.length === 5 && item.evidence.every(e => e.status === 'absent')), true);
});

test('only explicit current real evidence is passing; synthetic is labeled', () => {
  const value = report([
    record(),
    record({ kind: 'local-http-fixture', source: 'real' }),
    record({ kind: 'real-framework-runtime', status: 'failed' }),
    record({ kind: 'browser-e2e', status: 'skipped' }),
    record({ kind: 'authenticated-live-external', status: 'blocked' })
  ]);
  assert.deepEqual(value.capabilities.find(item => item.id === 'node:webhook@2').evidence.map(e => e.status),
    ['synthetic', 'passed', 'failed', 'skipped', 'blocked']);
  assert.equal(cell(value, 'node:set@3.4', 'local-http-fixture').status, 'absent');
});

test('output is deterministic regardless of record order', () => {
  const a = record({ source: 'real' });
  const b = record({ capability: 'provider:openai', kind: 'local-http-fixture', status: 'failed' });
  assert.equal(JSON.stringify(report([a, b])), JSON.stringify(report([b, a])));
});

test('rejects stale, unknown, duplicate and malformed evidence', () => {
  assert.throws(() => buildReport('abc'), /SHA/);
  assert.throws(() => report([record({ commit: 'b'.repeat(40) })]), /Stale/);
  assert.throws(() => report([record({ capability: 'node:webhook@999' })]), /Unknown/);
  assert.throws(() => report([record(), record({ status: 'failed' })]), /Duplicate/);
  for (const overrides of [
    { kind: 'live' }, { status: 'absent' }, { source: 'mock' }, { command: '' },
    { artifact: '\n' }, { extra: true }, { commit: undefined }
  ]) assert.throws(() => report([record(overrides)]));
  assert.throws(() => buildReport(commit, { version: 2, records: [] }), /Invalid/);
  assert.throws(() => buildReport(commit, { version: 1, records: [], extra: true }), /Invalid/);
  assert.throws(() => report([null]), /Invalid/);
});

test('commit must be a primitive lowercase SHA string, never a coercible value', () => {
  for (const value of [[commit], new String(commit), { toString: () => commit }, null, undefined, commit.toUpperCase()]) assert.throws(() => buildReport(value), /SHA/);
});
