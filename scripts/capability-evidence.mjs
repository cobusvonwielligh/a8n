import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const canonical = path => { const real = realpathSync(resolve(path)); return process.platform === 'win32' ? real.toLowerCase() : real; };
import { capabilities } from '../src/compiler.mjs';
import { TARGETS } from '../src/native-plan.mjs';
import { adapterFrameworks } from '../src/framework-target.mjs';
import { providerNames } from '../src/providers.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export const evidenceKinds = Object.freeze(['unit-typecheck', 'local-http-fixture', 'real-framework-runtime', 'browser-e2e', 'authenticated-live-external']);
const statuses = ['passed', 'failed', 'skipped', 'blocked'];
const shaPattern = /^[0-9a-f]{40}$/;
const sort = values => [...values].sort();

export function capabilityIds() {
  return sort([
    ...Object.entries(capabilities).flatMap(([name, versions]) => versions.map(version => `node:${name}@${version}`)),
    ...TARGETS.map(target => `native:${target}`),
    ...adapterFrameworks.map(target => `adapter:${target}`),
    ...providerNames.map(provider => `provider:${provider}`)
  ]);
}

function object(value, keys, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !keys.includes(key))) throw new Error(`Invalid ${label}`);
}

function text(value) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 2048 && !/[\r\n]/.test(value);
}

export function buildReport(commit, input = { version: 1, records: [] }) {
  if (typeof commit !== 'string' || !shaPattern.test(commit)) throw new Error('Expected a full lowercase commit SHA');
  object(input, ['version', 'records'], 'evidence document');
  if (input.version !== 1 || !Array.isArray(input.records)) throw new Error('Invalid evidence document');
  const ids = capabilityIds();
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate exported capability ID');
  const known = new Set(ids);
  const records = new Map();
  for (const record of input.records) {
    object(record, ['capability', 'kind', 'status', 'commit', 'source', 'command', 'artifact'], 'evidence record');
    if (!known.has(record.capability)) throw new Error('Unknown capability ID');
    if (!evidenceKinds.includes(record.kind) || !statuses.includes(record.status) ||
        !['real', 'synthetic'].includes(record.source) || !text(record.command) || !text(record.artifact)) {
      throw new Error('Invalid evidence record');
    }
    if (record.commit !== commit) throw new Error('Stale or invalid evidence commit');
    const key = `${record.capability}\0${record.kind}`;
    if (records.has(key)) throw new Error('Duplicate capability evidence');
    records.set(key, record);
  }
  return {
    version: 1,
    commit,
    capabilities: ids.map(id => ({
      id,
      evidence: evidenceKinds.map(kind => {
        const record = records.get(`${id}\0${kind}`);
        if (!record) return { kind, status: 'absent' };
        return {
          kind,
          status: record.source === 'synthetic' && record.status === 'passed' ? 'synthetic' : record.status,
          source: record.source,
          command: record.command,
          artifact: record.artifact
        };
      })
    }))
  };
}

function main() {
  if (process.argv.length > 3) throw new Error('Usage: node scripts/capability-evidence.mjs [evidence.json]');
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const commit = git('rev-parse', '--verify', 'HEAD');
  if (git('status', '--porcelain', '--untracked-files=normal')) throw new Error('Working tree must be clean');
  const input = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], 'utf8')) : undefined;
  process.stdout.write(JSON.stringify(buildReport(commit, input), null, 2) + '\n');
}

if (process.argv[1] && canonical(process.argv[1]) === canonical(fileURLToPath(import.meta.url))) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
