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
// A host-owned, single-flight inline interaction. Only display metadata crosses
// into the webview; the original choices and validators stay in the host.
function inlineWindow({getView,focus,guard}){
 const {randomUUID}=require('node:crypto');
 let pending;
 const display=(value,max=512)=>String(value??'').slice(0,max);
 async function post(view,message){try{return await view.webview.postMessage(message);}catch{return false;}}
 function finish(request,value){
  if(pending!==request)return;
  pending=undefined;
  void post(request.view,{type:'inlineClose',id:request.id});
  request.resolve(value);
 }
 async function request(descriptor,validate){
  guard();
  if(pending)throw Error('Finish the current A8N question first.');
  if(!getView()?.visible)await focus();
  guard();
  const view=getView();
  if(!view?.visible)throw Error('Open the A8N sidebar to continue setup.');
  if(pending)throw Error('Finish the current A8N question first.');
  return new Promise(resolve=>{
   const item={id:randomUUID(),view,descriptor,validate,resolve};pending=item;
   void post(view,{type:'inlineQuestion',id:item.id,...descriptor}).then(ok=>{if(ok===false)finish(item);});
  });
 }
 function showQuickPick(items,options={}){
  if(!Array.isArray(items)||!items.length||items.length>64)throw Error('Invalid setup choices.');
  const candidates=items.slice();
  const choices=candidates.map((item,i)=>({id:String(i),label:display(typeof item==='string'?item:item.label),description:display(item?.description)}));
  return request({kind:'choice',title:display(options.title||'Choose an option'),prompt:display(options.placeHolder),choices},value=>{
   if(typeof value!=='string'||!choices.some(c=>c.id===value))return {error:'Choose one of the available options.'};
   return {value:candidates[Number(value)]};
  });
 }
 function showInputBox(options={}){
  const secret=options.password===true,maxLength=secret?8192:MAX_INPUT;
  return request({kind:secret?'secret':'text',title:display(options.title||'Enter a value'),prompt:display(options.prompt),placeholder:display(options.placeHolder),initial:secret?'':display(options.value,maxLength),maxLength},value=>{
   if(typeof value!=='string'||Buffer.byteLength(value)>maxLength)return {error:'Input exceeds the allowed length.'};
   const error=options.validateInput?.(value);
   if(error)return {error:secret?'Enter a valid key.':display(error)};
   return {value};
  });
 }
 function handle(view,message){
  if(!['inlineAnswer','inlineCancel'].includes(message?.action))return false;
  const item=pending;
  if(!item||view!==getView()||item.view!==view||message.id!==item.id)return true;
  if(message.action==='inlineCancel'||!view.visible){finish(item);return true;}
  try{guard();}catch{finish(item);return true;}
  let checked;
  try{checked=item.validate(message.value);}catch{checked={error:'Invalid input. Correct the value and try again.'};}
  if(checked.error){void post(view,{type:'inlineError',id:item.id,message:checked.error}).then(ok=>{if(ok===false)finish(item);});return true;}
  finish(item,checked.value);return true;
 }
 function ready(view){
  const item=pending;
  if(!item||view!==getView())return;
  if(item.view!==view||!view.visible){finish(item);return;}
  void post(view,{type:'inlineQuestion',id:item.id,...item.descriptor}).then(ok=>{if(ok===false)finish(item);});
 }
 function dispose(view){if(pending&&(!view||pending.view===view))finish(pending);}
 return {showQuickPick,showInputBox,showInformationMessage:(message,...choices)=>showQuickPick(choices,{title:'Confirm action',placeHolder:message}),handle,ready,dispose};
}

// Browse only one workspace directory at a time. The webview sees display labels
// and opaque question IDs, never arbitrary filesystem commands or file contents.
const path=require('node:path'),fs=require('node:fs/promises');
const PAGE_SIZE=48,MAX_DIRECTORY_ENTRIES=4096;
function inside(base,file,allowRoot=false){
 const relative=path.relative(base,file);
 return (allowRoot||relative!=='')&&relative!=='..'&&!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative);
}
function relativeJson(base,value){
 if(typeof value!=='string'||!value.trim()||value.length>4096||/[\u0000-\u001f]/.test(value)||path.posix.isAbsolute(value)||path.win32.isAbsolute(value)||/^[A-Za-z]:/.test(value))throw Error('Enter a workspace-relative JSON file path.');
 const parts=value.split(/[\\/]/);
 if(parts.includes('..')||parts.some(part=>part.includes(':')))throw Error('Use a JSON path inside the workspace, without parent traversal.');
 const file=path.resolve(base,...parts);
 if(!inside(base,file)||path.extname(file).toLowerCase()!=='.json')throw Error('Choose a JSON file inside the workspace.');
 return file;
}
async function checkedJson(base,file,create=false){
 if(!inside(base,file)||path.extname(file).toLowerCase()!=='.json')throw Error('Choose a JSON file inside the workspace.');
 if(create){
  const parent=await fs.realpath(path.dirname(file));
  if(!inside(base,parent,true)||!(await fs.stat(parent)).isDirectory())throw Error('Choose an existing folder inside the workspace.');
  const dest=path.join(parent,path.basename(file));
  try{await fs.lstat(dest);throw Error('That file already exists. Choose a new name.');}
  catch(error){if(error.code!=='ENOENT')throw error;}
  return dest;
 }
 const resolved=await fs.realpath(file);
 if(!inside(base,resolved)||!(await fs.stat(resolved)).isFile())throw Error('Choose a regular JSON file inside the workspace.');
 return resolved;
}
async function chooseWorkspaceJson({root,window,guard,title='Select local workflow',initial=root,create=false,suggested='workflow.json'}){
 guard();
 const base=await fs.realpath(root);
 let folder=await fs.realpath(initial).catch(()=>base);
 if(!inside(base,folder,true))folder=base;
 let page=0,errorText='';
 async function askPath(){
  let value=create?suggested:'';
  for(;;){
   guard();
   const answer=await window.showInputBox({title,prompt:errorText||'Enter a workspace-relative JSON path.',value,placeHolder:'e.g. workflows/order.workflow.json'});
   if(answer===undefined)return;
   guard();value=answer;
   try{return await checkedJson(base,relativeJson(base,answer),create);}
   catch(error){errorText=error.code==='ENOENT'?'File or parent folder not found. Enter a workspace-relative JSON path.':error.code==='EACCES'?'Access denied. Choose another file or folder.':error.code?'Cannot access that path. Choose another file or folder.':error.message;}
  }
 }
 if(create)return askPath();
 for(;;){
  guard();
  let current,entries=[],count=0,limited=false;
  try{
   current=await fs.realpath(folder);
   if(!inside(base,current,true))throw Error('Folder is outside the workspace.');
   const directory=await fs.opendir(current);
   for await(const entry of directory){
    if(++count>MAX_DIRECTORY_ENTRIES){limited=true;break;}
    if(entry.isDirectory()||entry.isFile()&&path.extname(entry.name).toLowerCase()==='.json')entries.push({name:entry.name,directory:entry.isDirectory()});
   }
  }catch{
   if(folder===base){errorText='Cannot list the workspace. Enter a relative path instead.';return askPath();}
   folder=base;page=0;errorText='Folder changed or cannot be accessed. Returned to workspace root.';continue;
  }
  entries.sort((a,b)=>Number(b.directory)-Number(a.directory)||a.name.localeCompare(b.name,'en'));
  page=Math.max(0,Math.min(page,Math.ceil(entries.length/PAGE_SIZE)-1));
  const choices=[{label:'Enter relative path',description:'Choose any JSON file in the workspace, including files not listed',kind:'path'}];
  if(current!==base)choices.push({label:'Up one folder',kind:'up'});
  if(page>0)choices.push({label:'Previous page',kind:'previous'});
  if((page+1)*PAGE_SIZE<entries.length)choices.push({label:'Next page',kind:'next'});
  for(const entry of entries.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE))choices.push({label:entry.name,description:entry.directory?'Folder':'JSON file',kind:entry.directory?'folder':'file',file:path.join(current,entry.name)});
  const selected=await window.showQuickPick(choices,{title,placeHolder:(path.relative(base,current)||'Workspace root')+' · page '+(page+1)+(limited?' · listing limited; use relative path for other files':'')+(errorText?' · '+errorText:'')});
  if(!selected)return;
  guard();errorText='';
  if(selected.kind==='path')return askPath();
  if(selected.kind==='up'){folder=path.dirname(current);page=0;continue;}
  if(selected.kind==='previous'){page--;continue;}
  if(selected.kind==='next'){page++;continue;}
  try{
   if(selected.kind==='folder'){
    const next=await fs.realpath(selected.file);
    if(!inside(base,next,true)||!(await fs.stat(next)).isDirectory())throw Error('Folder changed; choose another.');
    folder=next;page=0;continue;
   }
   if(selected.kind==='file')return await checkedJson(base,selected.file);
  }catch{errorText='The selected entry changed or cannot be accessed. Choose another.';}
 }
}
// Prefer the existing second editor group for all A8N graph panels. A relative
// Beside placement from an already-split editor can create another group on
// every open; absolute placement keeps repeated opens bounded without closing
// any user tabs or changing the user's split layout.
function studioEditorColumn(tabGroups, columns) {
 const groups=tabGroups.all;
 if(groups.length===1)return columns.Beside;
 if(groups.some(group=>group.viewColumn===columns.Two))return columns.Two;
 return tabGroups.activeTabGroup?.viewColumn??groups[0]?.viewColumn??columns.One;
}
// Do not replace a visible workflow canvas with generated text. Reuse a
// non-canvas group; if every group is occupied, automatic opens are skipped.
function studioCodeColumn(tabGroups,columns,panels,{explicit=false}={}){
 const occupied=new Set([...panels].filter(p=>p.visible).map(p=>p.viewColumn));
 const groups=tabGroups.all;
 if(!occupied.size)return tabGroups.activeTabGroup?.viewColumn??groups[0]?.viewColumn??columns.One;
 const candidates=groups.filter(g=>!occupied.has(g.viewColumn));
 return candidates.find(g=>g.viewColumn===tabGroups.activeTabGroup?.viewColumn)?.viewColumn??candidates[0]?.viewColumn??(explicit?columns.Beside:undefined);
}
module.exports={parseInput,executionDefaults,setupWizard,detectedProfile,setupSummary,smartSetup,inlineWindow,chooseWorkspaceJson,studioEditorColumn,studioCodeColumn};
