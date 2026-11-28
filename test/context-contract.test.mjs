import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { emitContextAdapter } from '../src/index.mjs';

const contract = JSON.parse(await readFile(new URL('../examples/contextual/contract.json', import.meta.url), 'utf8'));

test('custom workflow imports stay callable across adapter binding collisions', () => {
  for (const name of ['input', 'response', 'body', 'field0', 'field2', contract.inputType, contract.outputType]) {
    const source = emitContextAdapter(contract, name);
    assert.ok(source.includes(`import { ${name} as $workflow } from "./workflow.js";`), name);
    assert.ok(source.includes('const response = $workflow({ body: {'), name);
  }
});

test('a custom workflow name without a collision keeps its direct import', () => {
  const source = emitContextAdapter(contract, 'calculateDiscount');
  assert.ok(source.includes('import { calculateDiscount } from "./workflow.js";'));
  assert.ok(source.includes('const response = calculateDiscount({ body: {'));
});

test('context export names reject case and extends before emitting invalid declarations', () => {
  for (const exportName of ['case','extends']) {
    assert.throws(() => emitContextAdapter({ ...contract, exportName }), {code:'E2600'});
  }
});
