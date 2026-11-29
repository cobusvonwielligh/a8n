// Setup collects execution defaults without running a workflow.
// Credentials remain in VS Code SecretStorage, separate from sample input.
const MAX_INPUT=256*1024;
function parseInput(text){
 if(typeof text!=='string'||Buffer.byteLength(text)>MAX_INPUT)throw Error('Execution input must be at most 256 KiB.');
 let body;try{body=JSON.parse(text);}catch{throw Error('Enter valid JSON.');}
 if(!body||typeof body!=='object'||Array.isArray(body))throw Error('Execution input must be a JSON object.');
 return body;
}
function executionDefaults(value,starter=false){
 // Only the bundled starter receives known sample data. Never guess another workflow's input.
 if(value===undefined&&starter===true)return {mode:'local',body:{amount:1500}};
 try{
  if(!value||!['local','remote'].includes(value.mode))throw Error('Invalid mode');
  return {mode:value.mode,body:parseInput(JSON.stringify(value.body))};
 }catch{return {mode:'local',body:{}};}
}
async function setupWizard({window,current,configureModel,configureRemote}){
 const previous=executionDefaults(current);
 const target=await window.showQuickPick([
  {label:'Local native code',description:'No n8n account required',mode:'local'},
  {label:'Linked n8n sandbox',description:'Requires a verified connection and published workflow',mode:'remote'}
 ],{title:'A8N setup · 1 of 3',placeHolder:'Choose where workflows run (current: '+previous.mode+')',ignoreFocusOut:true});
 if(!target)return;
 const text=await window.showInputBox({title:'A8N setup · 2 of 3',prompt:'Default execution input (JSON object)',value:JSON.stringify(previous.body),ignoreFocusOut:true,
  placeHolder:'Sample input only; do not store credentials or secrets',validateInput:v=>{try{parseInput(v);return undefined;}catch(e){return e.message;}}});
 if(text===undefined)return;
 const body=parseInput(text);
 const ai=await window.showQuickPick([
  {label:'Keep current AI setup',description:'Or continue without AI for local compilation',configure:false},
  {label:'Configure AI provider',description:'Choose a hosted or local model',configure:true}
 ],{title:'A8N setup · 3 of 3',placeHolder:'Optional AI configuration',ignoreFocusOut:true});
 if(!ai)return;
 if(ai.configure&&!await configureModel())return;
 if(target.mode==='remote'&&!await configureRemote())return;
 return {mode:target.mode,body};
}
// Suggest only explicit environment profiles with a usable credential source.
// No credential value is included in a recommendation or saved in the profile.
function detectedProfile(env,hasKey){
 const provider=env.A8N_PROVIDER,model=typeof env.A8N_MODEL==='string'?env.A8N_MODEL.trim():'';
 if(!['openai','anthropic','gemini','openrouter','ollama'].includes(provider)||!model||model.length>200)return null;
 if(provider!=='ollama'&&hasKey!==true)return null;
 return {provider,model,teamSize:1,rounds:1};
}
function setupSummary(target,profile,settings){
 const known=Array.isArray(target?.effective?.technologies)?target.effective.technologies:[];
 const catalog=Array.isArray(target?.catalog)?target.catalog:[];
 const labels=catalog.filter(t=>known.includes(t.id)).map(t=>t.label).filter(x=>typeof x==='string').slice(0,5);
 const context=labels.length?' · '+labels.join(', ')+(known.length>5?' + more':''):'';
 return (settings.mode==='remote'?'Keep linked n8n':'Run on this computer')+context+' · '+(profile?'Keep AI settings':'AI optional');
}
async function smartSetup({window,current,target,profile,environmentProfile,configureModel,configureRemote,saveDetectedProfile}){
 const previous=executionDefaults(current);
 const choices=[
  {label:'Use recommended setup',description:setupSummary(target,profile,previous),action:'recommended'},
  ...(!profile&&environmentProfile?[{label:'Use detected AI settings',description:environmentProfile.provider+' / '+environmentProfile.model+' · not connection-tested',action:'detected'}]:[]),
  {label:profile?'Change AI connection':'Connect AI (optional)',description:'Choose a provider and model',action:'model'},
  {label:'Customize how workflows run',description:'Change sample data or connect n8n',action:'custom'}
 ];
 const choice=await window.showQuickPick(choices,{title:'Set up A8N',placeHolder:'Recommended settings use your current project. No AI request is sent.',ignoreFocusOut:true});
 if(!choice)return;
 if(choice.action==='recommended')return previous;
 if(choice.action==='detected')return await saveDetectedProfile(environmentProfile)?previous:undefined;
 if(choice.action==='model')return await configureModel()?previous:undefined;
 if(choice.action==='custom')return setupWizard({window,current:previous,configureModel,configureRemote});
}
module.exports={parseInput,executionDefaults,setupWizard,detectedProfile,setupSummary,smartSetup};
