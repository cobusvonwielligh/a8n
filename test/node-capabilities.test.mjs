import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { nodeCatalog, conditionCatalog, capabilities, compile } from '../src/index.mjs';
const fixture=JSON.parse(await readFile(new URL('../examples/control-flow/workflow.json',import.meta.url),'utf8'));
const node=()=>structuredClone(fixture);
test('catalog describes precisely the existing supported node versions and freezes nested values',()=>{
 assert.deepEqual(capabilities,Object.fromEntries(Object.entries(nodeCatalog).map(([name,n])=>[name,n.versions])));
 assert.ok(Object.isFrozen(nodeCatalog.if.controls[0].values));
 assert.ok(Object.isFrozen(conditionCatalog.string.contains));
 assert.throws(()=>capabilities.if.push(99),TypeError);
 for(const n of Object.values(nodeCatalog))assert.ok(n.label&&n.description&&Array.isArray(n.controls));
});
test('string comparison is strict and does not expose arbitrary method names',()=>{
 const w=node(),c=w.nodes.find(n=>n.type.endsWith('.if')).parameters.conditions.conditions[0];
 c.leftValue='={{ $json.body.label }}';c.rightValue='alpha';
 c.operator={type:'string',operation:'contains'};
 assert.match(compile(w).js,/\.includes\(/);
 c.rightValue=1;assert.throws(()=>compile(w),{code:'E1301'});
 c.rightValue='alpha';c.operator.operation='constructor';assert.throws(()=>compile(w),{code:'E1101'});
 w.nodes[0].type='n8n-nodes-base.constructor';assert.throws(()=>compile(w),{code:'E1100'});
});
