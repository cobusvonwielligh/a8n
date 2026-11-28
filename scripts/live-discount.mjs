import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyRevision, image, localCli } from './reference-sandbox.mjs';

const workflow = new URL('../examples/discount/workflow.json', import.meta.url);
const fixtures = new URL('../examples/discount/fixtures.json', import.meta.url);
const editedFixtures = new URL('../examples/discount/fixtures-threshold-1500.json', import.meta.url);
const scratch = await mkdtemp(join(tmpdir(), 'a8n-discount-'));

try {
  const draft = JSON.parse(await readFile(workflow, 'utf8'));
  const before = await verifyRevision(draft, fixtures, join(scratch, 'before'));
  const condition = draft.nodes.find(node => node.type === 'n8n-nodes-base.if').parameters.conditions.conditions[0];
  assert.equal(condition.rightValue, 1000);
  condition.rightValue = 1500;
  const after = await verifyRevision(draft, editedFixtures, join(scratch, 'after'));
  assert.notEqual(before.workflowHash, after.workflowHash);
  for (const runtime of ['native', 'reference']) {
    const witness = report => report.results.find(result => result.name === '1000')[runtime];
    assert.notDeepEqual(witness(before), witness(after));
  }
  console.log(JSON.stringify({ passed: true, before, after, referenceProvenance: localCli
    ? { executableVersion: '1.119.2' } : { image } }, null, 2));
} finally {
  await rm(scratch, { recursive: true, force: true });
}
