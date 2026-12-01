import test from 'node:test';
import assert from 'node:assert/strict';
import setup from '../extensions/vscode/setup.cjs';
function harness({mode='local',input='{"amount":1500}',ai=false,remote=true,model=true,cancel=0}={}){
 let calls=[],step=0;
 const window={
  async showQuickPick(items){step++;return step===cancel?undefined:step===1?items.find(x=>x.mode===mode):items.find(x=>x.configure===ai);},
  async showInputBox(opts){step++;assert.equal(opts.validateInput('[]'),'Execution input must be a JSON object.');assert.equal(opts.validateInput('{'), 'Enter valid JSON.');return step===cancel?undefined:input;}
 };
 return {calls,run:()=>setup.setupWizard({window,current:undefined,configureModel:async()=>{calls.push('model');return model;},configureRemote:async()=>{calls.push('remote');return remote;}})};
}
test('local setup requires neither credentials nor network',async()=>{const h=harness();assert.deepEqual(await h.run(),{mode:'local',body:{amount:1500}});assert.deepEqual(h.calls,[]);});
test('remote defaults require verified connection; AI remains optional',async()=>{const h=harness({mode:'remote',ai:true});assert.deepEqual(await h.run(),{mode:'remote',body:{amount:1500}});assert.deepEqual(h.calls,['model','remote']);const f=harness({mode:'remote',remote:false});assert.equal(await f.run(),undefined);assert.deepEqual(f.calls,['remote']);});
test('cancellation does not configure or return new defaults',async()=>{for(const cancel of [1,2,3]){const h=harness({cancel});assert.equal(await h.run(),undefined);assert.deepEqual(h.calls,[]);}const h=harness({ai:true,model:false,mode:'remote'});assert.equal(await h.run(),undefined);assert.deepEqual(h.calls,['model']);});
test('default inputs are bounded JSON objects and invalid persisted settings fail safe',()=>{for(const value of [null,[],true,0,'secret'])assert.throws(()=>setup.parseInput(JSON.stringify(value)));assert.throws(()=>setup.parseInput(' '.repeat(262145)));assert.deepEqual(setup.executionDefaults({mode:'unknown',body:{}}),{mode:'local',body:{}});assert.deepEqual(setup.executionDefaults({mode:'remote',body:[]}),{mode:'local',body:{}});assert.deepEqual(setup.executionDefaults({mode:'remote',body:{x:1}}),{mode:'remote',body:{x:1}});});

test('only the starter gets a known local sample before explicit configuration',()=>{assert.deepEqual(setup.executionDefaults(undefined,true),{mode:'local',body:{amount:1500}});assert.deepEqual(setup.executionDefaults(undefined,false),{mode:'local',body:{}});assert.deepEqual(setup.executionDefaults({mode:'remote',body:{order:1}},true),{mode:'remote',body:{order:1}});assert.deepEqual(setup.executionDefaults({mode:'local',body:{}},true),{mode:'local',body:{}});const a=setup.executionDefaults(undefined,true);a.body.amount=1;assert.equal(setup.executionDefaults(undefined,true).body.amount,1500);});

test('detected AI profiles require explicit supported settings and a credential source',()=>{
 assert.deepEqual(setup.detectedProfile({A8N_PROVIDER:'ollama',A8N_MODEL:'local-model'},false),{provider:'ollama',model:'local-model',teamSize:1,rounds:1});
 assert.equal(setup.detectedProfile({A8N_PROVIDER:'openai',A8N_MODEL:'model'},false),null);
 assert.equal(setup.detectedProfile({A8N_PROVIDER:'compatible',A8N_MODEL:'model'},true),null);
 assert.equal(setup.detectedProfile({A8N_PROVIDER:'openai',A8N_MODEL:' '},true),null);
 const result=setup.detectedProfile({A8N_PROVIDER:'openai',A8N_MODEL:'model',OPENAI_API_KEY:'secret'},true);
 assert.deepEqual(result,{provider:'openai',model:'model',teamSize:1,rounds:1});
 assert.doesNotMatch(JSON.stringify(result),/secret/);
});
test('recommended setup takes one choice and preserves existing settings without network calls',async()=>{
 const current={mode:'remote',body:{amount:1500}},calls=[];
 const target={effective:{technologies:['react','typescript']},catalog:[{id:'react',label:'React'},{id:'typescript',label:'TypeScript'}]};
 const settings=await setup.smartSetup({window:{async showQuickPick(items){calls.push('pick');assert.match(items[0].description,/Keep linked n8n.*React.*TypeScript.*Keep AI settings/);return items[0];}},current,target,profile:{provider:'ollama',model:'model'},configureModel:async()=>{throw Error('Unexpected model config');},configureRemote:async()=>{throw Error('Unexpected remote config');}});
 assert.deepEqual(settings,current);assert.deepEqual(calls,['pick']);
});
test('detected settings are optional and require an explicit choice',async()=>{
 const env=setup.detectedProfile({A8N_PROVIDER:'ollama',A8N_MODEL:'local'},false),saved=[];
 const run=choice=>setup.smartSetup({window:{async showQuickPick(items){return items.find(x=>x.action===choice);}},current:{mode:'local',body:{amount:1500}},environmentProfile:env,saveDetectedProfile:async p=>{saved.push(p);return true;}});
 assert.equal(await run('cancel'),undefined);assert.deepEqual(saved,[]);
 assert.deepEqual(await run('recommended'),{mode:'local',body:{amount:1500}});assert.deepEqual(saved,[]);
 assert.deepEqual(await run('detected'),{mode:'local',body:{amount:1500}});assert.deepEqual(saved,[env]);
});

function inlineHarness(){const messages=[];const view={visible:true,webview:{postMessage:async m=>{messages.push(m);return true;}}};let current=view, trusted=true;const bridge=setup.inlineWindow({getView:()=>current,focus:async()=>{},guard:()=>{if(!trusted)throw Error('untrusted');}});return {view,messages,bridge,changeView:v=>current=v,revoke:()=>trusted=false};}
test('inline choice validates host-owned IDs, rejects stale views and closes only on explicit answer',async()=>{const h=inlineHarness();const choices=[{label:'One',id:'real-one'},{label:'Two',id:'real-two'}];const result=h.bridge.showQuickPick(choices);const q=h.messages.at(-1);assert.equal(q.kind,'choice');assert.deepEqual(q.choices.map(x=>x.id),['0','1']);h.bridge.handle({}, {action:'inlineAnswer',id:q.id,value:'0'});h.bridge.handle(h.view,{action:'inlineAnswer',id:'stale',value:'0'});assert.equal(h.messages.length,1);h.bridge.handle(h.view,{action:'inlineAnswer',id:q.id,value:'real-one'});assert.equal(h.messages.at(-1).type,'inlineError');h.bridge.handle(h.view,{action:'inlineAnswer',id:q.id,value:'1'});assert.equal(await result,choices[1]);assert.equal(h.messages.at(-1).type,'inlineClose');});
test('inline secrets are write-only, validation is bounded and cancellation is safe',async()=>{const h=inlineHarness();const result=h.bridge.showInputBox({password:true,value:'NEVER-SEND',validateInput:v=>v.trim()?undefined:'invalid'});const q=h.messages.at(-1);assert.equal(q.kind,'secret');assert.equal(q.initial,'');assert.doesNotMatch(JSON.stringify(h.messages),/NEVER-SEND/);h.bridge.handle(h.view,{action:'inlineAnswer',id:q.id,value:' '.repeat(8193)});assert.equal(h.messages.at(-1).type,'inlineError');h.bridge.handle(h.view,{action:'inlineAnswer',id:q.id,value:'secret-value'});assert.equal(await result,'secret-value');assert.doesNotMatch(JSON.stringify(h.messages),/secret-value/);const cancelled=h.bridge.showInputBox({password:true});h.bridge.dispose(h.view);assert.equal(await cancelled,undefined);});
test('inline consent is rejected after trust is revoked',async()=>{const h=inlineHarness();const result=h.bridge.showInformationMessage('May incur charges','Test');const id=h.messages.at(-1).id;h.revoke();h.bridge.handle(h.view,{action:'inlineAnswer',id,value:'0'});assert.equal(await result,undefined);});

test('an undeliverable question releases the single-flight request even if postMessage throws synchronously',async()=>{const h=inlineHarness();h.view.webview.postMessage=()=>{throw Error('disposed');};assert.equal(await h.bridge.showInputBox({password:true}),undefined);h.view.webview.postMessage=async m=>{h.messages.push(m);return true;};const next=h.bridge.showQuickPick(['Continue']);const id=h.messages.at(-1).id;h.bridge.handle(h.view,{action:'inlineAnswer',id,value:'0'});assert.equal(await next,'Continue');});
test('undeliverable validation feedback cancels the outstanding request',async()=>{const h=inlineHarness();const answer=h.bridge.showInputBox({validateInput:()=> 'invalid'});const id=h.messages.at(-1).id;h.view.webview.postMessage=async()=>false;h.bridge.handle(h.view,{action:'inlineAnswer',id,value:'x'});assert.equal(await answer,undefined);});

test('workspace browser lists folders and JSON, navigates and keeps cancellation side-effect free',async()=>{
 const fs=await import('node:fs/promises'),path=await import('node:path'),os=await import('node:os');
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'a8n-picker-'));
 try{
  await fs.mkdir(path.join(root,'workflows'));await fs.writeFile(path.join(root,'workflows','a.json'),'{}');await fs.writeFile(path.join(root,'ignored.txt'),'no');
  const result=await setup.chooseWorkspaceJson({root,guard(){},window:{async showQuickPick(items){assert.ok(items.length<=64);assert.ok(!items.some(x=>x.label==='ignored.txt'));return items.find(x=>x.label==='workflows')??items.find(x=>x.label==='a.json');}}});
  assert.equal(result,await fs.realpath(path.join(root,'workflows','a.json')));
  assert.equal(await setup.chooseWorkspaceJson({root,guard(){},window:{async showQuickPick(){return undefined;}}}),undefined);
  assert.equal(await fs.readFile(result,'utf8'),'{}');
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('relative file selection rejects traversal and nonexistent files; new destination never overwrites',async()=>{
 const fs=await import('node:fs/promises'),path=await import('node:path'),os=await import('node:os');
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'a8n-picker-'));
 try{
  await fs.writeFile(path.join(root,'existing.json'),'unchanged');
  const values=['../outside.json','C:\\outside.json','missing.json','existing.json'],prompts=[];
  const file=await setup.chooseWorkspaceJson({root,guard(){},window:{async showQuickPick(items){return items.find(x=>x.kind==='path');},async showInputBox(opts){prompts.push(opts.prompt);return values.shift();}}});
  assert.equal(file,await fs.realpath(path.join(root,'existing.json')));assert.equal(prompts.length,4);
  const names=['existing.json','new.json'];
  const dest=await setup.chooseWorkspaceJson({root,guard(){},create:true,window:{async showInputBox(){return names.shift();}}});
  assert.equal(dest,path.join(await fs.realpath(root),'new.json'));await assert.rejects(fs.stat(dest),{code:'ENOENT'});assert.equal(await fs.readFile(file,'utf8'),'unchanged');
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('directory pagination exposes bounded choices and later entries',async()=>{
 const fs=await import('node:fs/promises'),path=await import('node:path'),os=await import('node:os');
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'a8n-picker-'));
 try{
  for(let i=0;i<55;i++)await fs.writeFile(path.join(root,String(i).padStart(2,'0')+'.json'),'{}');
  const result=await setup.chooseWorkspaceJson({root,guard(){},window:{async showQuickPick(items){assert.ok(items.length<=64);return items.find(x=>x.label==='54.json')??items.find(x=>x.kind==='next');}}});
  assert.equal(result,path.join(await fs.realpath(root),'54.json'));
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('workspace picker rejects escaped directory links for reading and adoption',async()=>{
 const fs=await import('node:fs/promises'),path=await import('node:path'),os=await import('node:os');
 const parent=await fs.mkdtemp(path.join(os.tmpdir(),'a8n-picker-'));
 try{
  const root=path.join(parent,'workspace'),outside=path.join(parent,'outside');
  await fs.mkdir(root);await fs.mkdir(outside);
  await fs.writeFile(path.join(outside,'private.json'),'private');
  await fs.symlink(outside,path.join(root,'linked'),'junction');
  let attempts=0;
  const read=await setup.chooseWorkspaceJson({root,guard(){},window:{async showQuickPick(items){assert.ok(!items.some(x=>x.label==='linked'));return items.find(x=>x.kind==='path');},async showInputBox(){return attempts++===0?'linked/private.json':undefined;}}});
  assert.equal(read,undefined);assert.equal(attempts,2);
  attempts=0;
  const dest=await setup.chooseWorkspaceJson({root,guard(){},create:true,window:{async showInputBox(){return attempts++===0?'linked/new.json':undefined;}}});
  assert.equal(dest,undefined);assert.equal(attempts,2);
  await assert.rejects(fs.stat(path.join(outside,'new.json')),{code:'ENOENT'});
  assert.equal(await fs.readFile(path.join(outside,'private.json'),'utf8'),'private');
 }finally{await fs.rm(parent,{recursive:true,force:true});}
});
test('a removed entry cannot change workflow selection; the browser recovers',async()=>{
 const fs=await import('node:fs/promises'),path=await import('node:path'),os=await import('node:os');
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'a8n-picker-'));
 try{
  await fs.writeFile(path.join(root,'removed.json'),'{}');await fs.writeFile(path.join(root,'remaining.json'),'{}');
  let first=true;
  const result=await setup.chooseWorkspaceJson({root,guard(){},window:{async showQuickPick(items,opts){
   if(first){first=false;const selected=items.find(x=>x.label==='removed.json');await fs.unlink(selected.file);return selected;}
   assert.match(opts.placeHolder,/changed or cannot be accessed/);return items.find(x=>x.label==='remaining.json');
  }}});
  assert.equal(result,path.join(await fs.realpath(root),'remaining.json'));
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('hidden view answers cancel consent even before the visibility callback fires',async()=>{
 const h=inlineHarness();let effects=0;
 const result=h.bridge.showInformationMessage('Remote write','Approve').then(v=>{if(v==='Approve')effects++;return v;});
 const id=h.messages.at(-1).id;h.view.visible=false;
 h.bridge.handle(h.view,{action:'inlineAnswer',id,value:'0'});
 assert.equal(await result,undefined);assert.equal(effects,0);
 h.view.visible=true;const next=h.bridge.showInformationMessage('Remote write','Approve'),current=h.messages.at(-1).id;
 h.bridge.handle(h.view,{action:'inlineAnswer',id,value:'0'});
 h.bridge.handle(h.view,{action:'inlineAnswer',id:current,value:'0'});
 assert.equal(await next,'Approve');
});
test('replacement view retires an unanswered question without replaying credentials or consent',async()=>{
 const h=inlineHarness(),first=h.bridge.showInputBox({password:true}),old=h.messages.at(-1).id;
 const replacement={visible:true,webview:{postMessage:async m=>{h.messages.push(m);return true;}}};
 h.changeView(replacement);h.bridge.ready(replacement);assert.equal(await first,undefined);
 const next=h.bridge.showQuickPick(['Continue']),id=h.messages.at(-1).id;
 h.bridge.handle(h.view,{action:'inlineAnswer',id:old,value:'late-secret'});
 h.bridge.handle(replacement,{action:'inlineAnswer',id,value:'0'});
 assert.equal(await next,'Continue');assert.doesNotMatch(JSON.stringify(h.messages),/late-secret/);
});
test('question choice IDs retain the original order if the caller mutates its list',async()=>{
 const h=inlineHarness(),items=['Keep','Replace'],answer=h.bridge.showQuickPick(items),id=h.messages.at(-1).id;
 items.reverse();h.bridge.handle(h.view,{action:'inlineAnswer',id,value:'0'});
 assert.equal(await answer,'Keep');
});


test('all studio graph panels use an existing editor group after the first split',async()=>{
 const columns={One:1,Two:2,Beside:-2};
 const groups={all:[{viewColumn:1}],activeTabGroup:{viewColumn:1}};
 assert.equal(setup.studioEditorColumn(groups,columns),columns.Beside);
 groups.all.push({viewColumn:2});groups.activeTabGroup=groups.all[1];
 for(let i=0;i<10;i++)assert.equal(setup.studioEditorColumn(groups,columns),2);
 groups.all.push({viewColumn:3});groups.activeTabGroup=groups.all[2];
 assert.equal(setup.studioEditorColumn(groups,columns),2);
 groups.all=[{viewColumn:1},{viewColumn:3}];
 assert.equal(setup.studioEditorColumn(groups,columns),3);
 const {readFile}=await import('node:fs/promises');
 const host=await readFile(new URL('../extensions/vscode/extension.cjs',import.meta.url),'utf8');
 assert.equal((host.match(/createWebviewPanel\([^\n]+studioEditorColumn\(/g)||[]).length,3);
});
