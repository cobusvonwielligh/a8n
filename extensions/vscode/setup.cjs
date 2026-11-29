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
module.exports={parseInput,executionDefaults,setupWizard};
