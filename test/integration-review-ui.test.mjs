import test from 'node:test';
import assert from 'node:assert/strict';
import review from '../extensions/vscode/integration-review.cjs';
import env from '../extensions/vscode/cli-environment.cjs';
const single={plan:{file:'src/workflow.ts',steps:[{service:'orders',method:'complete'}]},code:'export const x=1;',verification:{passed:true,total:0}};
test('v1 preview compatibility and review code',()=>{assert.deepEqual(review.previewSummary(single).files,[{path:'src/workflow.ts',status:'new'}]);assert.equal(review.reviewText(single).language,'typescript');assert.equal(review.applySummary({file:'src/workflow.ts'},single),'Integration created: src/workflow.ts');});
const multi={...single,files:[{path:'src/workflow.ts',status:'new',after:'new'},{path:'src/orders.module.ts',status:'modified',before:'old',after:'updated'}]};
test('v2 review shows all modifications and old/new code',()=>{assert.equal(review.previewSummary(multi).files.length,2);assert.equal(review.reviewText(multi).language,'diff');assert.match(review.reviewText(multi).content,/-old\n\+updated/);assert.match(review.applySummary({backup:'receipt'},multi),/2 reviewed files.*backup/);assert.match(review.applySummary({rolledBack:true},multi),/rolled back/);});
for(const path of ['../outside.ts','/absolute.ts','C:/absolute.ts','src\\other.ts','src/../outside.ts'])test('reject invalid review path '+path,()=>assert.throws(()=>review.integrationFiles({...single,files:[{path,status:'new',after:''}]})));
test('reject duplicate paths and missing modified before content',()=>{assert.throws(()=>review.integrationFiles({...multi,files:[multi.files[0],multi.files[0]]}));assert.throws(()=>review.integrationFiles({...multi,files:[{path:'src/a.ts',status:'modified',after:'x'}]}));});
test('n8n authentication errors direct users to n8n connection not AI setup',()=>{const diagnostic=JSON.stringify({error:'E2000',details:{status:401}});assert.match(env.commandDiagnostic('n8n',diagnostic).message,/n8n API key/);assert.match(env.commandDiagnostic('integrate',diagnostic).message,/AI provider/);});

test('local scaffold review states local-only scope and incomplete wiring',()=>{
 const p={kind:'persistence-scaffold',plan:{version:1,kind:'indexeddb'},files:[{path:'src/entries.mjs',status:'new',after:'export const store=1;'}],verification:{passed:true,total:0}};
 const s=review.previewSummary(p);
 assert.equal(s.kind,'persistence-scaffold');
 assert.match(s.steps.join(' '),/No hosted database, source wiring or data migration/);
 assert.equal(review.reviewText(p).language,'javascript');
 assert.match(review.applySummary({backup:'receipt'},p),/application wiring still required/);
});

test('legacy integration review omits the scaffold discriminator entirely',()=>{
 const summary=review.previewSummary(single);
 assert.equal(Object.hasOwn(summary,'kind'),false);
 assert.equal(Object.hasOwn(review.previewSummary(multi),'kind'),false);
});

test('inline review is bounded, counts real hunks and retains full review separately',()=>{
 const big='x'.repeat(100000);
 const p={...multi,revision:'revision1',files:[{path:'src/workflow.ts',status:'new',after:'a\nb\n'},{path:'src/old.ts',status:'modified',before:'old',after:'new',diff:'--- a/src/old.ts\n+++ b/src/old.ts\n@@ -1 +1 @@\n-old\n+new\n'},{path:'src/large.ts',status:'new',after:big}]};
 const result=review.inlineReview(p);
 assert.equal(result.revision,'revision1');
 assert.deepEqual(result.entries.map(({added,removed})=>[added,removed]),[[2,0],[1,1],[1,0]]);
 assert.equal(result.entries[2].truncated,true);
 assert.equal(result.entries[2].excerpt.length,8000);
 assert.equal(review.reviewText(p).content.includes(big),true);
 assert.equal(review.inlineReview(p),result);
 const many={...p,files:Array.from({length:20},(_,i)=>({path:'src/file'+i+'.ts',status:'new',after:big}))};
 assert.ok(review.inlineReview(many).entries.reduce((n,f)=>n+f.excerpt.length,0)<=64000);
});

test('BMI source review explicitly describes local migration, existing source edits and runtime boundary',()=>{
 const p={...multi,kind:'bmi-source-wiring',plan:{version:1,kind:'bmi-react-local'}};
 const summary=review.previewSummary(p);
 assert.equal(summary.kind,'bmi-source-wiring');
 assert.deepEqual(summary.files.map(f=>f.status),['new','modified']);
 assert.match(summary.steps.join(' '),/no hosted database/);
 assert.match(summary.steps.join(' '),/retain legacy data/);
 assert.match(summary.steps.join(' '),/does not run the application/);
 assert.match(review.applySummary({backup:'receipt'},p),/run the application to verify local persistence/);
 assert.match(review.applySummary({rolledBack:true},p),/rolled back/);
});
