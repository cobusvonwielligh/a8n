import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compile, emitFrameworkAdapter } from '../src/index.mjs';

const fixture = JSON.parse(await readFile(new URL('../examples/discount/workflow.json', import.meta.url), 'utf8'));

test('numeric workflows emit only required helpers and preserve calculations', async () => {
  const { js, ts } = compile(fixture);
  for (const source of [js, ts]) {
    assert.doesNotMatch(source, /function (str|bool)\(/);
    assert.match(source, /function finite\(/);
    assert.match(source, /function num\(/);
  }
  const module = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
  assert.deepEqual(module.runWorkflow({ body: { amount: 1200 } }), {
    status: 200, body: { amount: 1200, discount: 120, total: 1080 },
  });
  assert.throws(() => module.runWorkflow({ body: {} }), module.WorkflowInputError);
});

test('default adapter uses a direct descriptive import, while collisions are aliased', () => {
  for (const framework of ['express', 'fastify', 'hono', 'next']) {
    const source = emitFrameworkAdapter(framework);
    assert.match(source, /import \{ runWorkflow, WorkflowInputError \}/);
    assert.doesNotMatch(source, /\$workflow|function isJson/);
    assert.match(source, /if \(!\(error instanceof WorkflowInputError\)\) throw error/);
    assert.match(emitFrameworkAdapter(framework, 'execute'), /execute as \$workflow/);
    assert.match(emitFrameworkAdapter(framework, 'body'), /body as \$workflow/);
  }
});

for (const framework of ['express', 'fastify', 'hono', 'next']) {
  test(framework + ' distinguishes invalid input from unexpected implementation failures', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'a8n-adapter-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    await writeFile(join(dir, 'workflow.mjs'), `export class WorkflowInputError extends Error {}
export function runWorkflow({body}) {
  if (body.fail) throw new Error('unexpected failure');
  if (typeof body.amount !== 'number') throw new WorkflowInputError('expected number');
  return {status: 200, body};
}`);
    await writeFile(join(dir, 'integration.mjs'), emitFrameworkAdapter(framework, 'runWorkflow', 'javascript'));
    const adapter = await import(pathToFileURL(join(dir, 'integration.mjs')).href);
    async function call(body) {
      if (framework === 'express') return adapter.handleWorkflow({body}, {status: status => ({json: body => ({status, body})})});
      if (framework === 'fastify') return adapter.handleWorkflow({body}, {code: status => ({send: body => ({status, body})})});
      const response = await (framework === 'next' ? adapter.POST(new Request('http://localhost', {method:'POST', body:JSON.stringify(body)})) : adapter.handleWorkflow({req:{json:async()=>body}}));
      return {status:response.status, body:await response.json()};
    }
    assert.equal((await call({amount:2})).status, 200);
    assert.equal((await call({amount:2, ignored: { nested: ['data'] }})).status, 200);
    assert.equal((await call([])).status, 400);
    assert.equal((await call({amount:'2'})).status, 422);
    await assert.rejects(call({fail:true}), /unexpected failure/);
  });
}

test('known mapped scalar fields compile to direct property access', async () => {
  const w = structuredClone(fixture);
  const map = structuredClone(w.nodes[2]);
  map.id = 'map_again';
  map.name = 'Map again';
  map.parameters.assignments.assignments = [{id:'total', name:'total', type:'number', value:'={{ $json.total + 1 }}'}];
  w.nodes.push(map);
  w.connections['Apply discount'].main[0][0].node = map.name;
  w.connections[map.name] = {main:[[{node:'Return Apply discount',type:'main',index:0}]]};
  const {js, ts} = compile(w);
  for(const source of [js, ts]){
    assert.match(source, /finite\(mappedApplyDiscount\.total \+ 1\)/);
    assert.doesNotMatch(source, /read\(mappedApplyDiscount/);
  }
  const module = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
  assert.deepEqual(module.runWorkflow({body:{amount:1200}}).body, {total:1081});
});

test('discount output reuses validated amount and the computed discount instead of re-reading and recalculating', async () => {
  const {js,ts}=compile(fixture);
  for(const source of [js,ts]){
    assert.equal((source.match(/read\(input, \["body","amount"\]\)/g)??[]).length,1);
    assert.match(source,/const amount = num\(read\(input,/);
    assert.match(source,/const discount = finite\(amount \* 0\.1\)/);
    assert.match(source,/const total = finite\(amount - discount\)/);
    assert.match(source,/body: \{ amount, discount, total \}/);
    assert.doesNotMatch(source,/const item\d+/);
  }
  const {runWorkflow}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
  for(const amount of [-100,-0,0,999,1000,1500,1000.01]){
    const discount=amount*(amount>=1000?0.1:0);
    assert.deepEqual(runWorkflow({body:{amount}}).body,{amount,discount,total:amount-discount});
  }
});

test('untaken branch data is not evaluated and accessor properties are rejected without invoking getters', async () => {
  const w=structuredClone(fixture);
  w.nodes[2].parameters.assignments.assignments[1].value='={{ $json.body.special }}';
  const {js}=compile(w);
  const {runWorkflow,WorkflowInputError}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
  assert.equal(runWorkflow({body:{amount:999}}).body.total,999);
  assert.throws(()=>runWorkflow({body:{amount:1500}}),WorkflowInputError);
  let reads=0;
  const body={get amount(){reads++;return 1200;}};
  assert.throws(()=>runWorkflow({body}),WorkflowInputError);
  assert.equal(reads,0);
});

test('reserved or colliding field names still emit valid modules', async () => {
  const w=structuredClone(fixture);
  const fields=w.nodes[2].parameters.assignments.assignments;
  fields.push({id:'new',name:'return',type:'number',value:7},{id:'other',name:'input',type:'number',value:8});
  const {js}=compile(w);
  const {runWorkflow}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
  assert.equal(runWorkflow({body:{amount:1200}}).body.return,7);
  assert.equal(runWorkflow({body:{amount:1200}}).body.input,8);
});
