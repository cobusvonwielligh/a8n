import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { compile } from '../src/index.mjs';
const w = JSON.parse(await readFile(new URL('../examples/discount/workflow.json',import.meta.url),'utf8'));
const clone = () => structuredClone(w);
const run = async w => (await import('data:text/javascript;base64,'+Buffer.from(compile(w).js).toString('base64'))).runWorkflow;
test('Math.round expression compiles and handles rounding boundaries',async()=>{
 const x=clone(); x.nodes[2].parameters.assignments.assignments[1].value='={{ Math.round($json.body.amount * 0.1) }}';
 const f=await run(x); assert.equal(f({body:{amount:1005}}).body.discount,101); assert.equal(f({body:{amount:1004}}).body.discount,100);
});
test('literal mismatched assignment is rejected statically',()=>{const x=clone();x.nodes[2].parameters.assignments.assignments[1].value='bad';assert.throws(()=>compile(x),{code:'E1301'});});
test('numeric arithmetic on a known string is rejected',()=>{const x=clone();x.nodes[2].parameters.assignments.assignments[1].value='={{ "bad" * 2 }}';assert.throws(()=>compile(x),{code:'E1301'});});
test('negative zero follows unary JavaScript semantics',async()=>{const x=clone();x.nodes[2].parameters.assignments.assignments[1].value='={{ -0 }}';assert.ok(Object.is((await run(x))({body:{amount:1000}}).body.discount,-0));});
test('arbitrary Math calls remain forbidden',()=>{const x=clone();x.nodes[2].parameters.assignments.assignments[1].value='={{ Math.random() }}';assert.throws(()=>compile(x),{code:'E1200'});});
test('overly complex expression fails closed',()=>{const x=clone();x.nodes[2].parameters.assignments.assignments[1].value='={{ '+ '('.repeat(300)+'1'+')'.repeat(300)+' }}';assert.throws(()=>compile(x),{code:'E1200'});});
test('closed record access checked after mapping',()=>{const x=clone();const n=structuredClone(x.nodes[2]);n.id='second';n.name='Second mapping';n.parameters.assignments.assignments=[{id:'a',name:'amount',type:'number',value:'={{ $json.missing }}'}];x.nodes.push(n);x.connections['Apply discount'].main[0][0].node=n.name;x.connections[n.name]={main:[[{node:'Return Apply discount',type:'main',index:0}]]};assert.throws(()=>compile(x),{code:'E1202'});});
test('reserved function names are rejected before generating invalid modules', async () => {
    for (const functionName of ['case', 'extends']) {
        assert.throws(() => compile(w, { functionName }), { code: 'E1300' }, functionName);
    }

    const { js } = compile(w, { functionName: 'caseDiscount' });
    const module = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
    assert.equal(module.caseDiscount({ body: { amount: 1000 } }).body.discount, 100);
});

test('bounded Math helpers and remainder expressions compile with numeric contracts',async()=>{for(const [expr,expected] of [['Math.floor(10.9)',10],['Math.ceil(10.1)',11],['Math.abs(-12)',12],['17 % 5',2],['17 % 5 * 3',6]]){const x=clone();x.nodes[2].parameters.assignments.assignments[1].value='={{ '+expr+' }}';assert.equal((await run(x))({body:{amount:1000}}).body.discount,expected);}for(const expr of ['Math.pow(2, 3)','Math.abs("x")']){const x=clone();x.nodes[2].parameters.assignments.assignments[1].value='={{ '+expr+' }}';assert.throws(()=>compile(x));}});
