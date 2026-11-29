import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { compile } from '../src/compiler.mjs';

const controlFlow = JSON.parse(await readFile(new URL('../examples/control-flow/workflow.json', import.meta.url), 'utf8'));
const fixtures = JSON.parse(await readFile(new URL('../examples/control-flow/fixtures.json', import.meta.url), 'utf8'));
const clone = () => structuredClone(controlFlow);
const load = async source => import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

test('one-condition predicates stay direct and generated JS/TS share the same branch', () => {
  const { js, ts } = compile(controlFlow);
  for (const source of [js, ts]) {
    assert.match(source, /if \(eligible === true\) \{/);
    assert.doesNotMatch(source, /\.(?:every|some)\(Boolean\)/);
  }
});

test('identity tails return scalar fields directly, reuse validated reads and retain source maps', async () => {
  const { js, ts, manifest } = compile(controlFlow);
  for (const source of [js, ts]) {
    assert.doesNotMatch(source, /mappedApplyDiscount|mappedNoDiscount/);
    assert.equal((source.match(/read\(input, \["body","amount"\]\)/g) ?? []).length, 2);
    assert.equal((source.match(/const amount = num\(read\(input,/g) ?? []).length, 2);
  }

  for (const name of ['Preserve discounted output', 'Preserve regular output']) {
    const mapping = manifest.sourceMap.find(entry => entry.nodeName === name);
    assert.ok(mapping);
    assert.match(js.split('\n')[mapping.jsLine - 1], /No Operation: preserve the current item/);
  }

  const { runWorkflow } = await load(js);
  for (const fixture of fixtures) {
    assert.deepEqual(runWorkflow({ body: fixture.body }), fixture.expected, fixture.name);
  }
});

test('reserved path names get valid locals and root paths stay rejected', async () => {
  const workflow = clone();
  workflow.nodes.find(node => node.name === 'Eligible for discount')
    .parameters.conditions.conditions[0].leftValue = '={{ $json.body.if }}';
  const { js } = compile(workflow);
  assert.match(js, /const value = bool\(read\(input, \["body","if"\]\)\)/);
  const { runWorkflow } = await load(js);
  assert.equal(runWorkflow({ body: { if: true, amount: 100 } }).body.discount, 10);

  workflow.nodes.find(node => node.name === 'Eligible for discount')
    .parameters.conditions.conditions[0].leftValue = '={{ $json }}';
  assert.throws(() => compile(workflow), { code: 'E1202' });
});
