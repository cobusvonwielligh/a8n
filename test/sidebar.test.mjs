import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import sidebar from '../extensions/vscode/sidebar.cjs';
import canvas from '../extensions/vscode/canvas.cjs';

test('sidebar exposes every contributed command and uses a fresh restrictive CSP', async () => {
  const manifest = JSON.parse(await readFile(new URL('../extensions/vscode/package.json', import.meta.url)));
  const html = sidebar.renderSidebar();
  for (const { command } of manifest.contributes.commands) {
    const name = command.replace('a8nexus.', '');
    assert.ok(html.includes('data-action="' + name + '"') || html.includes('value="' + name + '"'), command);
  }
  const nonce = html.match(/<script nonce="([^"]+)">/)[1];
  assert.ok(html.includes("default-src 'none'"));
  assert.ok(html.includes("script-src 'nonce-" + nonce + "'"));
  assert.ok(!sidebar.renderSidebar().includes(nonce));
  assert.doesNotMatch(html, /innerHTML|unsafe-inline/);
});

function webview(stored = {}) {
  const messages = [], elements = new Map();
  const window = new EventTarget();
  const el = id => {
    if (!elements.has(id)) elements.set(id, Object.assign(new EventTarget(), { value: '', textContent: '', disabled: false, replaceChildren() {}, setAttribute() {}, dataset: {} }));
    return elements.get(id);
  };
  el('compose').requestSubmit = () => el('compose').dispatchEvent(new Event('submit', { cancelable: true }));
  const context = { window, document: { getElementById: el, querySelectorAll: () => [] }, acquireVsCodeApi: () => ({
    postMessage: m => messages.push(structuredClone(m)), getState: () => stored, setState: v => { stored = structuredClone(v); }
  }) };
  const script = sidebar.renderSidebar().match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1];
  runInNewContext(script, context);
  const receive = data => window.dispatchEvent(Object.assign(new Event('message'), {data}));
  return { el, messages, receive, state: () => stored };
}

test('composer restores multiline drafts, submits by keyboard and keeps drafts through failures or cancellation', () => {
  const draft = 'Preserve <b>markup</b>\nand spacing';
  const view = webview({ prompt: draft, roles: 'team' });
  const { el, receive } = view;
  assert.equal(el('prompt').value, draft);
  el('prompt').dispatchEvent(Object.assign(new Event('keydown', {cancelable:true}), {key:'Enter', ctrlKey:true}));
  assert.deepEqual(view.messages.at(-1), {action:'team', prompt:draft});
  receive({ type:'state', busy:true, workflow:'<img onerror=alert(1)>', progress:'Reviewing' });
  assert.equal(el('send').disabled, true);
  assert.equal(el('workflow').textContent, '<img onerror=alert(1)>');
  receive({type:'state', error:'Request failed'});
  assert.equal(el('error').textContent, 'Request failed');
  receive({type:'state', result:'Generation cancelled.'});
  assert.equal(view.state().prompt, draft);
  el('prompt').value = 'subsequent edits';
  el('prompt').dispatchEvent(new Event('input'));
  receive({type:'sent', prompt:draft});
  assert.equal(view.state().prompt, 'subsequent edits');
  receive({type:'sent', prompt:'subsequent edits'});
  assert.equal(view.state().prompt, '');
  assert.equal(el('send').disabled, true);
});

test('onboarding disappears only after a workflow has been selected', () => {
  const view=webview();
  view.receive({type:'state',selected:false,workflow:'No workflow selected'});
  assert.equal(view.el('getting-started').hidden,false);
  view.receive({type:'state',selected:true,workflow:'workflow.json'});
  assert.equal(view.el('getting-started').hidden,true);
});

test('sidebar uses the A8N mark and theme-aware controls without remote assets', () => {
  const html=sidebar.renderSidebar();
  assert.match(html,/class="brand-mark"/);
  assert.match(html,/<img class="brand-mark" alt="" aria-hidden="true" src="data:image\/png;base64,/);
  assert.match(html,/var\(--vscode-focusBorder\)/);
  assert.match(html,/body\.vscode-light/);
  assert.equal((html.match(/<img\b/g)||[]).length,1);
  assert.doesNotMatch(html,/<link|https?:\/\//);
});


test('model label and workflow path are presented as text, not executable markup', () => {
  const view=webview();
  view.receive({type:'state',selected:true,workflow:'very-long-workflow.json',modelLabel:'<img src=x onerror=alert(1)>'});
  assert.equal(view.el('model-label').textContent,'<img src=x onerror=alert(1)>');
  assert.equal(view.el('workflow').title,'very-long-workflow.json');
  view.receive({type:'state',selected:true,workflow:'other.json'});
  assert.equal(view.el('model-label').textContent,'Model setup');
});

test('activity is visible while working and cancel sends an explicit host message',()=>{const view=webview();view.receive({type:'state',busy:true,running:true,canCancel:true,runId:12,events:['Waiting for model response'],elapsed:61,progress:'Waiting'});assert.equal(view.el('activity').hidden,false);assert.equal(view.el('activity').dataset.running,'true');assert.equal(view.el('composer').dataset.running,'true');assert.equal(view.el('elapsed').textContent,'1m 1s');view.el('cancel-run').dispatchEvent(new Event('click'));assert.deepEqual(view.messages.at(-1),{action:'cancelRun',runId:12});view.receive({type:'state',error:'Timed out',events:['Waiting for model response'],running:false});assert.equal(view.el('activity-title').textContent,'Run failed');assert.equal(view.el('cancel-run').hidden,true);});

test('composer discloses provider data sharing and keeps single role first',()=>{const html=sidebar.renderSidebar();assert.match(html,/Send shares your prompt, workflow, selected project context/);assert.match(html,/<option value="generate">Build a workflow<\/option>/);});

test('Munsell green is the shared brand accent and primary with dark button text',()=>{const html=sidebar.renderSidebar();assert.match(html,/--a8n-accent:#00A877/);assert.match(html,/--a8n-primary:#00A877/);assert.match(html,/--a8n-primary-text:#071f18/);assert.doesNotMatch(html,/#fb8969/i);});



test('full-colour webview logo matches canonical PNG',async()=>{
 const html=sidebar.renderSidebar(),png=await readFile(new URL('../extensions/vscode/marketplace-icon.png',import.meta.url));
 const match=html.match(/<img class="brand-mark"[^>]*src="data:image\/png;base64,([A-Za-z0-9+/=]+)"/);
 assert.ok(match);assert.deepEqual(Buffer.from(match[1],'base64'),png);
 assert.match(html,/img-src data:;/);
 const badge=await readFile(new URL('../extensions/vscode/icon.svg',import.meta.url),'utf8');
 assert.match(badge,/fill="currentColor" fill-rule="evenodd"/);
});

test('native integration and optional n8n connection are available in composer',()=>{const html=sidebar.renderSidebar();assert.match(html,/<option value="integrate">Use my existing code<\/option>/);assert.match(html,/id="n8n-status"/);assert.match(html,/id="index-status"/);});

test('integration review gates applying on actual typecheck result',()=>{const v=webview();v.receive({type:'state',nativePreview:{file:'src/send.workflow.ts',steps:['whatsapp.sendMessage'],passed:false,diagnostics:1}});assert.equal(v.el('integration-review').hidden,false);assert.equal(v.el('integration-apply').disabled,true);v.receive({type:'state',nativePreview:{file:'src/send.workflow.ts',steps:['whatsapp.sendMessage'],passed:true,diagnostics:0}});assert.equal(v.el('integration-apply').disabled,false);v.receive({type:'state',nativePreview:null});assert.equal(v.el('integration-review').hidden,true);assert.equal(v.el('integration-apply').disabled,true);});

test('local evidence inspection sends no provider request and ignores stale responses',()=>{
 const v=webview({prompt:'Send WhatsApp using SendInput'});
 v.el('inspect-context').dispatchEvent(new Event('click'));
 const request=v.messages.at(-1);
 assert.equal(request.action,'inspectContext');assert.equal(request.prompt,'Send WhatsApp using SendInput');
 assert.equal(v.el('inspect-context').disabled,true);
 v.el('prompt').value='New requirement';v.el('prompt').dispatchEvent(new Event('input'));
 v.receive({type:'contextEvidence',requestId:request.requestId,evidence:{items:[{path:'stale.ts'}],bytes:42}});
 assert.match(v.el('evidence-status').textContent,/current prompt/);
 v.el('inspect-context').dispatchEvent(new Event('click'));
 v.receive({type:'contextEvidence',requestId:v.messages.at(-1).requestId,evidence:{items:[{path:'new.ts'}],bytes:42}});
 assert.match(v.el('evidence-status').textContent,/1 relevant files.*42 context bytes/);
});
test('review actions cannot accidentally submit the prompt form',()=>{
 const html=sidebar.renderSidebar();for(const id of ['integration-open','integration-apply','integration-discard','inspect-context'])assert.ok(html.includes('<button type="button" id="'+id+'"'));
});

test('multi-file review and saved n8n test controls are rendered',()=>{const html=sidebar.renderSidebar();assert.match(html,/id="integration-files"/);assert.match(html,/data-action="testN8n"/);assert.doesNotMatch(html,/Creates a new file only/);});

test('rollback control is gated by a host-owned applied receipt',()=>{const v=webview();v.receive({type:'state',lastApplied:null});assert.equal(v.el('integration-receipt').hidden,true);assert.equal(v.el('integration-rollback').disabled,true);v.receive({type:'state',lastApplied:{count:3}});assert.equal(v.el('integration-receipt').hidden,false);assert.equal(v.el('integration-rollback').disabled,false);assert.match(v.el('integration-receipt-text').textContent,/3 files applied/);v.receive({type:'state',busy:true,lastApplied:{count:3}});assert.equal(v.el('integration-rollback').disabled,true);});

test('setup and run controls are consolidated, with advanced tests still available',()=>{const html=sidebar.renderSidebar();assert.equal((html.match(/data-action="setup"/g)||[]).length,1);assert.equal((html.match(/data-action="run"/g)||[]).length,1);assert.doesNotMatch(html,/<div class="setup-actions">/);assert.match(html,/id="run-mode"/);const v=webview();v.receive({type:'state',executionMode:'remote'});assert.equal(v.el('run-mode').textContent,'Linked n8n execution');});

 test('workflow actions and guidance follow the selected workflow and execution mode',()=>{const v=webview();v.receive({type:'state',selected:false});assert.equal(v.el('current-workflow').hidden,true);assert.match(v.el('composer-hint').textContent,/Create or select/);v.receive({type:'state',selected:true,executionMode:'remote'});assert.equal(v.el('current-workflow').hidden,false);assert.match(v.el('workflow-hint').textContent,/Linked n8n/);v.el('roles').value='integrate';v.el('roles').dispatchEvent(new Event('change'));assert.match(v.el('composer-hint').textContent,/Reuse existing services/);v.receive({type:'state',busy:true,selected:true});assert.match(v.el('composer-hint').textContent,/Working/);});
 test('actionable errors preserve the draft and clear recovery guidance on success',()=>{const v=webview({prompt:'Retain this prompt'});v.receive({type:'state',error:'E2000: HTTP 401'});assert.equal(v.el('recovery-hint').hidden,false);assert.match(v.el('recovery-hint').textContent,/credentials/);assert.equal(v.el('prompt').value,'Retain this prompt');v.receive({type:'state',error:'HTTP 429'});assert.match(v.el('recovery-hint').textContent,/rate limiting/);v.receive({type:'state',error:'Model timed out'});assert.match(v.el('recovery-hint').textContent,/smaller request/);v.receive({type:'state',result:'Saved'});assert.equal(v.el('recovery-hint').hidden,true);assert.equal(v.el('recovery-hint').textContent,'');});

test('ordinary generation choices precede advanced review and preserve host action IDs',()=>{const html=sidebar.renderSidebar();assert.match(html,/<option value="generate">Build a workflow<\/option><option value="integrate">Use my existing code<\/option><optgroup label="Advanced AI review/);const v=webview({prompt:'Make an order workflow',roles:'team10'});v.receive({type:'state',selected:true});assert.match(v.el('composer-hint').textContent,/take longer and cost more/);v.el('compose').requestSubmit();assert.deepEqual(v.messages.at(-1),{action:'team10',prompt:'Make an order workflow'});v.receive({type:'state',error:'HTTP 1401'});assert.doesNotMatch(v.el('recovery-hint').textContent,/credentials/);v.receive({type:'state',error:'Install Node.js 22+ using Get Node.js'});assert.match(v.el('recovery-hint').textContent,/restart VS Code/);});

test('recovery guidance handles sanitized host diagnostics without raw HTTP status',()=>{const v=webview({prompt:'Keep draft'});v.receive({type:'state',error:'A8N prompt failed (E2000). Check API credentials and permissions. Open AI provider setup to replace the key, then Test.'});assert.match(v.el('recovery-hint').textContent,/provider credentials/);v.receive({type:'state',error:'A8N prompt failed (E2000). Rate limit or quota reached. Try again later.'});assert.match(v.el('recovery-hint').textContent,/rate limiting/);v.receive({type:'state',error:'A8N n8n failed (E2000). Check the n8n API key and permissions.'});assert.match(v.el('recovery-hint').textContent,/Reconnect the n8n sandbox/);assert.equal(v.el('prompt').value,'Keep draft');});

test('context evidence uses a full-width labelled disclosure, not a narrow icon grid',()=>{const html=sidebar.renderSidebar();assert.match(html,/<details id="context-evidence"><summary>.*<span>Prompt context evidence<\/span>.*<\/summary>/);assert.match(html,/#context-evidence>summary\{display:flex;.*width:100%/);});

test('local persistence approval uses an explicit scaffold-only action and no graph',()=>{
 const v=webview({prompt:'Save BMI to database'});
 v.receive({type:'state',nativePreview:{kind:'persistence-scaffold',file:'src/entries.ts',passed:true,hasGraph:false}});
 assert.equal(v.el('integration-apply').textContent,'Install local scaffold');
 assert.equal(v.el('integration-apply').disabled,false);
 assert.equal(v.el('integration-graph').hidden,true);
 v.receive({type:'state',nativePreview:{file:'src/normal.ts',passed:true,hasGraph:true}});
 assert.equal(v.el('integration-apply').textContent,'Apply');
 assert.equal(v.el('integration-graph').hidden,false);
 assert.equal(v.state().prompt,'Save BMI to database');
});

test('inline file review preserves selection during status refresh and resets on new preview',()=>{
 const v=webview(),entries=[
  {path:'src/a.ts',status:'new',added:1,removed:0,format:'source',excerpt:'<img onerror=alert(1)>',truncated:false},
  {path:'src/b.ts',status:'modified',added:2,removed:1,format:'diff',excerpt:'@@ -1 +1 @@\n-old\n+new',truncated:true}];
 const data={type:'state',nativePreview:{passed:true,inlineReview:{revision:'first',entries}}};
 v.receive(data);
 assert.equal(v.el('inline-review').hidden,false);
 assert.equal(v.el('review-code').textContent,entries[0].excerpt);
 assert.match(v.el('review-totals').textContent,/2 files · \+3/);
 v.el('review-file-select').value='1';v.el('review-file-select').dispatchEvent(new Event('change'));
 assert.equal(v.el('review-code').textContent,entries[1].excerpt);
 assert.equal(v.el('review-truncated').hidden,false);
 v.receive({...data,busy:true});
 assert.equal(v.el('review-file-select').value,'1');
 assert.equal(v.el('review-file-select').disabled,true);
 v.receive({type:'state',nativePreview:{passed:true,inlineReview:{revision:'second',entries}}});
 assert.equal(v.el('review-file-select').value,'0');
 v.receive({type:'state',nativePreview:null});
 assert.equal(v.el('inline-review').hidden,true);
 assert.equal(v.el('review-code').textContent,'');
});

test('cancellation is scoped to the current host run and cannot be sent without a valid run ID',()=>{const v=webview();v.receive({type:'state',busy:true,running:true,canCancel:true});assert.equal(v.el('cancel-run').disabled,true);const n=v.messages.length;v.el('cancel-run').dispatchEvent(new Event('click'));assert.equal(v.messages.length,n);v.receive({type:'state',busy:true,running:true,canCancel:true,runId:42});v.el('cancel-run').dispatchEvent(new Event('click'));assert.deepEqual(v.messages.at(-1),{action:'cancelRun',runId:42});const count=v.messages.length;v.receive({type:'state',busy:true,running:true,canCancel:true,runId:42});assert.equal(v.el('cancel-run').disabled,true);v.el('cancel-run').dispatchEvent(new Event('click'));assert.equal(v.messages.length,count);v.receive({type:'state',busy:true,running:true,canCancel:true,runId:43});assert.equal(v.el('cancel-run').disabled,false);v.el('cancel-run').dispatchEvent(new Event('click'));assert.deepEqual(v.messages.at(-1),{action:'cancelRun',runId:43});});

test('inline secret is masked, cleared on submit, never persisted and stale close is ignored',()=>{const v=webview({prompt:'keep this'});v.receive({type:'inlineQuestion',id:'req-1',kind:'secret',title:'Credentials',prompt:'API key',initial:'must-not-display',maxLength:8192});assert.equal(v.el('inline-question').hidden,false);assert.equal(v.el('inline-value').type,'password');assert.equal(v.el('inline-value').value,'');v.el('inline-value').value='private-key';v.el('inline-form').dispatchEvent(new Event('submit',{cancelable:true}));assert.deepEqual(v.messages.at(-1),{action:'inlineAnswer',id:'req-1',value:'private-key'});assert.equal(v.el('inline-value').value,'');assert.doesNotMatch(JSON.stringify(v.state()),/private-key/);v.receive({type:'inlineError',id:'req-1',message:'Try again'});assert.equal(v.el('inline-submit').disabled,false);v.receive({type:'inlineClose',id:'old'});assert.equal(v.el('inline-question').hidden,false);v.el('inline-cancel').dispatchEvent(new Event('click'));assert.deepEqual(v.messages.at(-1),{action:'inlineCancel',id:'req-1'});v.receive({type:'inlineClose',id:'req-1'});assert.equal(v.el('inline-question').hidden,true);});

test('inline nonsecret validation retains editable text for keyboard correction',()=>{const h=webview();h.receive({type:'inlineQuestion',id:'input',kind:'text',title:'Setup',prompt:'JSON object',initial:'{}',maxLength:262144});h.el('inline-value').value='[]';h.el('inline-form').dispatchEvent(new Event('submit',{cancelable:true}));h.receive({type:'inlineError',id:'input',message:'Enter valid JSON object.'});assert.equal(h.el('inline-value').value,'[]');assert.equal(h.el('inline-submit').disabled,false);});

test('More actions stays visible with individually expandable tool groups',()=>{
 const html=sidebar.renderSidebar();
 assert.match(html,/<section id="advanced-tools" class="advanced-tools" aria-labelledby="advanced-tools-heading">/);
 assert.match(html,/<h2 id="advanced-tools-heading" class="advanced-tools-heading">/);
 assert.doesNotMatch(html,/<details id="advanced-tools"/);
 assert.match(html,/<input id="tool-search" type="search"/);
});

test('sidebar prompt and collapsible titles use distinct restrained theme accents',()=>{
  const html=sidebar.renderSidebar();
  for(const key of ['files','models','sandbox','changes','native']){
    assert.ok(html.includes('data-accent="'+key+'"'));
    assert.ok(html.includes('--a8n-section-'+key+':'));
  }
  for(const id of ['context-evidence','detected-architecture','all-technologies','system-instructions'])assert.ok(html.includes('id="'+id+'"'));
  assert.match(html,/#prompt \{ color:var\(--a8n-prompt-ink/);
  assert.match(html,/#prompt::placeholder \{ color:var\(--vscode-input-placeholderForeground\)/);
  assert.match(html,/body\.vscode-high-contrast details>summary,body\.vscode-high-contrast-light details>summary/);
  const blocks=[...html.matchAll(/body(?:\.vscode-light)? \{\s*--a8n-prompt-ink:([\s\S]*?)\}/g)];
  assert.equal(blocks.length,2);
  const luminance=hex=>{
    const rgb=hex.slice(1).match(/../g).map(c=>parseInt(c,16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
    return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
  };
  const ratio=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
  for(const [i,b] of blocks.entries()){
    const colors=[...b[0].matchAll(/--a8n-(?:prompt-ink|section-[a-z]+):(#(?:[0-9a-f]{6}));/g)].map(x=>x[1]);
    assert.equal(colors.length,11);
    assert.equal(new Set(colors).size,colors.length);
    for(const color of colors)for(const background of i?['#ffffff','#f3f3f3','#e8e8e8']:['#181818','#252526','#313131'])assert.ok(ratio(color,background)>=4.5, color+' on '+background);
  }
});

test('studio finish preserves editable inspector controls and theme-specific accents',()=>{
 const html=canvas.renderCanvas();
 for(const id of ['visual-parameters','advanced-parameters','position-details','save','nodes','exec-run','inspector-divider','graph'])assert.ok(html.includes('id="'+id+'"'));
 assert.match(html,/Condition settings/);
 assert.match(html,/parameter-settings/);
 assert.match(html,/Branch logic/);
 assert.match(html,/--studio-transform:#a8c9f0/);
 assert.match(html,/--studio-transform:#365f90/);
 assert.match(html,/body\.vscode-high-contrast,body\.vscode-high-contrast-light/);
 assert.match(html,/node\[data-execution="error"\]/);
 const script=html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1];
 // Parse generated client code without executing it.
 assert.doesNotThrow(()=>new Function(script));
 const rows=canvas.parameterControls({conditions:{options:{caseSensitive:true,leftValue:'',typeValidation:'strict',version:2},conditions:[{leftValue:'={{ $json.body.amount }}',rightValue:1000,operator:{type:'number',operation:'gte'}}],combinator:'and'}},'if');
 assert.ok(rows.some(r=>r.group==='conditions / options'&&r.path.at(-1)==='caseSensitive'));
 assert.ok(rows.some(r=>r.group==='Condition 1'&&r.expected==='number'));
});
