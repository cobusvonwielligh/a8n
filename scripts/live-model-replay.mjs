import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { acceptGeneratedWorkflow } from '../src/providers.mjs';
import { verifyRevision, image, localCli } from './reference-sandbox.mjs';

const evidence = new URL('../docs/evidence/local-model/', import.meta.url);
const workflow = JSON.parse(await readFile(new URL('workflow.json', evidence)));
const fixtures = new URL('fixtures.json', evidence);
const scratch = await mkdtemp(join(tmpdir(), 'a8n-model-replay-'));
try {
  assert.equal(workflow.nodes.find(n => n.type === 'n8n-nodes-base.webhook').parameters.path, 'triple');
  const report = await verifyRevision(acceptGeneratedWorkflow(workflow), fixtures, join(scratch, 'model'));
  console.log(JSON.stringify({ ...report, referenceProvenance: localCli ? {version: '1.119.2'} : {image} }, null, 2));
} finally {
  await rm(scratch, { recursive: true, force: true });
}
