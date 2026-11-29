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
