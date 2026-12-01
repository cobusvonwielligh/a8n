const vscode = require('vscode');
const path = require('node:path');
const fs = require('node:fs/promises');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const exec = promisify(execFile);
const { renderSidebar } = require('./sidebar.cjs');
const { renderPreview } = require('./preview.cjs');
const { renderCanvas } = require('./canvas.cjs');
const { smartSetup, detectedProfile, executionDefaults, inlineWindow, chooseWorkspaceJson, studioEditorColumn, studioCodeColumn } = require('./setup.cjs');
const { renderNativeCanvas, editedGraph } = require('./native-canvas.cjs');
const { integrationFiles,previewSummary,reviewText,applySummary,inlineReview } = require('./integration-review.cjs');

const { secretName, cliEnvironment, commandDiagnostic, generateWithRecovery } = require('./cli-environment.cjs');

const actions = ['setup','run','start','installNode','configure','select','adopt','generate','team','team10','local','preview','canvas','profile','testProvider','integrate','history','compare','push','draft','open','pull','status','diff','executions','merge','resolve','build','verify'];
function activate(context) {
  const log = vscode.window.createOutputChannel('A8N');
  context.subscriptions.push(log);
  let view, busy = false, progressText = '', errorText = '', resultText = '', modelLabel = '', n8nLabel='Not connected';
  let nativePreview, lastApplied;
  const studioPanels=new Set();
  // One live canvas per canonical workflow path. Reopening preserves its viewport,
  // prevents stale webviews competing for confirmation messages, and avoids tab churn.
  const workflowCanvases=new Map();
  function keepStudio(panel){studioPanels.add(panel);panel.onDidDispose(()=>studioPanels.delete(panel));return panel;}
  async function openStudioCode(doc,explicit=false){const column=studioCodeColumn(vscode.window.tabGroups,vscode.ViewColumn,studioPanels,{explicit});if(column===undefined)return;await vscode.window.showTextDocument(doc,{viewColumn:column,preview:true,preserveFocus:!explicit&&[...studioPanels].some(p=>p.visible)});}
  let runStarted=0,runElapsed=0,runEvents=[],runTimer,runCancel,runCancelled=false,runCancellationRequested=false,runId=0;
  function recordProgress(message){if(typeof message!=='string')return;progressText=message;runEvents=[...runEvents,message].slice(-40);log.appendLine('[activity] '+message);refresh();}
  function startRun(){runId++;runStarted=Date.now();runElapsed=0;runEvents=[];runCancelled=false;runCancellationRequested=false;clearInterval(runTimer);runTimer=setInterval(refresh,1000);runTimer.unref?.();}
  function finishRun(){if(runStarted)runElapsed=Math.floor((Date.now()-runStarted)/1000);runStarted=0;runCancel=undefined;clearInterval(runTimer);refresh();}
  context.subscriptions.push({dispose(){clearInterval(runTimer);runCancel?.();}});
  function setModelLabel(profile) { modelLabel = profile?.provider && profile?.model ? profile.provider + ' / ' + profile.model : ''; }
  function result(text) { resultText = text; refresh(); }
  const snapshots = new Set();
  context.subscriptions.push({dispose(){for(const folder of snapshots)fs.rm(folder,{recursive:true,force:true}).catch(()=>{});}});
  const root = () => vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  const workflow = () => context.workspaceState.get('workflow');
  function guard() {
    if (!vscode.workspace.isTrusted || !root() || vscode.workspace.workspaceFolders?.length !== 1 || vscode.workspace.workspaceFolders[0].uri.scheme !== 'file') throw new Error('Open a trusted single-folder local workspace first.');
  }
  const inline=inlineWindow({getView:()=>view,focus:()=>vscode.commands.executeCommand('a8nexus.dashboard.focus'),guard});
  context.subscriptions.push({dispose:()=>inline.dispose()});
  async function contained(file, newFile = false) {
    const base = await fs.realpath(root());
    const candidate = newFile ? path.join(await fs.realpath(path.dirname(file)), path.basename(file)) : await fs.realpath(file);
    const rel = path.relative(base, candidate);
    if (!rel || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) throw new Error('Select a workflow inside the workspace.');
    return candidate;
  }
  async function select() {
    guard();
    const f=await chooseWorkspaceJson({root:root(),window:inline,guard});
    if(!f)return;
    const file=await contained(f);
    saved(file);await cli(['workspace','select',file]);await context.workspaceState.update('workflow',file);
    result('Selected workflow: '+path.relative(root(),file));return file;
  }
  function saved(file) {
    if (vscode.workspace.textDocuments.find(d => d.uri.fsPath === file)?.isDirty) throw new Error('Save or discard unsaved workflow changes first.');
  }
  let runtimeReady = false;
  async function checkRuntime() {
    if (runtimeReady) return;
    let stdout;
    try { ({stdout} = await exec('node', ['--version'], {timeout:5000, windowsHide:true})); }
    catch { throw new Error('Install Node.js 22+ using Get Node.js, then restart VS Code.'); }
    if (!/^v(\d+)\./.test(stdout.trim()) || Number(stdout.trim().match(/^v(\d+)\./)[1]) < 22)
      throw new Error('A8N requires Node.js 22+. Use Get Node.js, then restart VS Code.');
    runtimeReady = true;
  }
  async function inlineAI(args, extra, input) {
    if(!view?.visible)await vscode.commands.executeCommand('a8nexus.dashboard.focus');
    return cli(args,extra,input,true);
  }
  async function cli(args, extra = {}, input, controls) {
    guard();
    await checkRuntime();
    const dev = path.resolve(context.extensionPath,'../../bin/a8nexus.mjs');
    const packaged = path.join(context.extensionPath,'engine/bin/a8nexus.mjs');
    const executable = await fs.access(packaged).then(()=>packaged,()=>dev);
    const env = await cliEnvironment(args[0], root(), context.workspaceState.get('n8nUrl'), context.secrets, process.env, extra);
    return new Promise((resolve,reject)=>{
      const p=spawn('node',[executable,...args],{cwd:root(),env,shell:false,windowsHide:true,
        stdio:controls ? ['pipe','pipe','pipe','ipc'] : 'pipe'});
      let cancelled=false;
      if (controls) {
        const cancel = () => { if(cancelled)return;cancelled=true;runCancellationRequested=true;runCancel=undefined;recordProgress('Cancellation requested; waiting for safe shutdown.');if(p.connected)p.send({type:'cancel'},()=>{}); };runCancel=cancel;refresh();
        p.on('message', event => {
          if (event?.type === 'progress' && typeof event.message==='string') { recordProgress(event.message); }
        });
      }
      let out='',err='';
      p.stdout.on('data',b=>out+=b);p.stderr.on('data',b=>err+=b);
      p.stdin.on('error',()=>{});p.stdin.end(input);p.on('error',()=>{reject(new Error('Unable to start A8N CLI. Check that Node.js 22 or newer is installed and on PATH.'));});p.on('close',(code,signal)=>{if(controls)runCancel=undefined;if(controls && code===130){runCancelled=true;resolve();return;}if(code===0){if(controls&&cancelled)recordProgress('Cancellation arrived after completion; the completed result is retained.');resolve(out.trim());return;}const diagnostic=commandDiagnostic(args[0],err,signal);log.appendLine('[engine] '+diagnostic.message+' · exit '+String(code??signal??'unknown'));reject(Object.assign(new Error(diagnostic.message),{code:diagnostic.code,recovery:diagnostic.recovery}));});
    });
  }
  async function showResult(text) {
    if (view?.visible) result(text);
    else await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({language:'json',content:text}));
  }
  async function configure() {
    guard();
    const invalidUrl='Use HTTPS or local HTTP without credentials, query or fragment.';
    function validateUrl(value){try{const u=new URL(value);if(!u.username&&!u.password&&!u.search&&!u.hash&&(u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname))))return undefined;}catch{}return invalidUrl;}
    const configured=context.workspaceState.get('n8nUrl')??process.env.N8N_URL??'http://localhost:5678';
    const previous=validateUrl(configured)?'http://localhost:5678':configured;
    const url=await inline.showInputBox({title:'Connect n8n sandbox',prompt:'n8n instance base URL',value:previous,validateInput:validateUrl});
    if(url===undefined)return;
    if(validateUrl(url))throw new Error(invalidUrl);
    const u=new URL(url);
    const canonical=u.href.replace(/\/$/,'');
    const existing=await context.secrets.get(secretName(root(),canonical));
    const key=await inline.showInputBox({title:'Connect n8n sandbox',prompt:'n8n API key (Settings → n8n API)'+(existing?' · empty reuses saved key':''),password:true,ignoreFocusOut:true,validateInput:v=>v.trim()||existing?undefined:'Enter an API key'});
    if(key===undefined)return;
    const actual=key.trim()||existing;n8nLabel='Testing…';refresh();
    try{
      const page=JSON.parse(await cli(['n8n','list','--url',canonical],{A8N_N8N_TEST_KEY:actual}));
      if(!Array.isArray(page.workflows))throw new Error('Invalid n8n workflow list');
      await context.secrets.store(secretName(root(),canonical),actual);await context.workspaceState.update('n8nUrl',canonical);
      n8nLabel='Connected';result('n8n connected · '+page.workflows.length+(page.nextCursor?'+':'')+' accessible workflows.');return true;
    }catch(error){n8nLabel='Connection failed';throw error;}finally{refresh();}
  }
  async function adopt() {
    if(!context.workspaceState.get('n8nUrl')&&!process.env.N8N_URL){await configure();if(!context.workspaceState.get('n8nUrl'))return;}
    const page=JSON.parse(await cli(['n8n','list']));n8nLabel='Connected';refresh();
    const choices=page.workflows.map(w=>({label:w.name,description:`${w.active?'Published':'Draft'} · ${w.id}`,id:w.id}));
    if(page.nextCursor)choices.push({label:'Enter workflow ID from a later page',id:null});
    const choice=await inline.showQuickPick(choices.length?choices:[{label:'Enter workflow ID',id:null}],{title:'Adopt n8n workflow',placeHolder:'Read-only remote operation; a new local file will be created.'});
    if(!choice)return;
    const id=choice.id??await inline.showInputBox({title:'Adopt n8n workflow',prompt:'Workflow ID',validateInput:v=>v.trim()&&v.length<=200?undefined:'Enter a workflow ID up to 200 characters.'});if(!id)return;
    const filename=(choice.id?choice.label:'workflow').replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,80)||'workflow';
    const f=await chooseWorkspaceJson({root:root(),window:inline,guard,title:'Save adopted workflow',create:true,suggested:filename+'.workflow.json'});if(!f)return;
    const dest=await contained(f,true);
    await cli(['n8n','adopt',dest,'--id',id]);await cli(['workspace','select',dest]);await context.workspaceState.update('workflow',dest);await vscode.window.showTextDocument(vscode.Uri.file(dest));
  }
  async function sharedSelection(){const state=JSON.parse(await cli(['workspace','status']));setModelLabel(state.profile);if(state.selected){const f=await contained(path.resolve(root(),state.selected));await context.workspaceState.update('workflow',f);return f;}return workflow()??await select();}
  const keyNames={openai:'OPENAI_API_KEY',anthropic:'ANTHROPIC_API_KEY',gemini:'GEMINI_API_KEY',openrouter:'OPENROUTER_API_KEY'};
  const keyLinks={openai:'https://platform.openai.com/api-keys',anthropic:'https://console.anthropic.com/settings/keys',gemini:'https://aistudio.google.com/apikey',openrouter:'https://openrouter.ai/keys'};
  async function credentials(provider,configure=false){
    if(provider==='ollama')return {};
    const name=Object.hasOwn(keyNames,provider)?keyNames[provider]:undefined;if(!name)throw new Error('Choose a supported provider.');
    let key=await context.secrets.get('provider.'+provider)||process.env[name];
    if(configure&&key){const choice=await inline.showQuickPick(['Use existing key','Replace API key'],{placeHolder:'API credentials for '+provider});if(!choice)return;if(choice==='Replace API key')key=undefined;}
    if(!key){
      const choice=await inline.showQuickPick([{label:'Enter API key',value:'enter'},{label:'Get an API key',value:'link'}],{placeHolder:'API access for '+provider+' (separate from chat subscriptions)'});
      if(!choice)return;
      if(choice.value==='link')await vscode.env.openExternal(vscode.Uri.parse(keyLinks[provider]));
      key=await inline.showInputBox({title:'Configure AI credentials',prompt:provider+' API key (saved securely in VS Code)',password:true,ignoreFocusOut:true,validateInput:v=>v.trim()?undefined:'Enter a key'});
      if(!key)return;key=key.trim();await context.secrets.store('provider.'+provider,key);
    }
    return {[name]:key};
  }
  function timeoutEnvironment(){const seconds=vscode.workspace.getConfiguration('a8nexus').get('modelTimeoutSeconds',180);if(!Number.isInteger(seconds)||seconds<15||seconds>900)throw new Error('Set A8N model timeout to 15–900 seconds.');return {A8N_MODEL_TIMEOUT_MS:String(seconds*1000)};}
  async function profile(size){
    const state=JSON.parse(await cli(['workspace','status']));const choice=await inline.showQuickPick([{label:'OpenAI',description:'Hosted API key',id:'openai'},{label:'Anthropic',description:'Hosted API key',id:'anthropic'},{label:'Google Gemini',description:'Hosted API key',id:'gemini'},{label:'OpenRouter',description:'Hosted API key',id:'openrouter'},{label:'Ollama',description:'Local model · no API key',id:'ollama'}],{placeHolder:'Choose how A8N connects to an AI model'});if(!choice)return;const provider=choice.id;
    if(provider==='ollama'){
      const ready=await inline.showInformationMessage('Start Ollama and pull a model before continuing. No cloud API key is required.','Continue','Get Ollama');
      if(ready==='Get Ollama'){await vscode.env.openExternal(vscode.Uri.parse('https://ollama.com/download'));return;}if(ready!=='Continue')return;
    }
    const model=await inline.showInputBox({title:'Configure AI model',prompt:provider==='ollama'?'Installed Ollama model name (see ollama list)':'Exact model ID from your provider',value:state.profile?.provider===provider?state.profile.model:process.env.A8N_PROVIDER===provider?process.env.A8N_MODEL:undefined,ignoreFocusOut:true,validateInput:v=>v.trim()?undefined:'Model ID is required'});if(!model)return;
    const auth=await credentials(provider,true);if(!auth)return;
    const teamSize=size??1;if(![1,5,10].includes(teamSize))return;
    const rounds=teamSize===1?1:2;if(!rounds)return;
    const configured=JSON.parse(await cli(['workspace','profile','--provider',provider,'--model',model.trim(),'--team-size',String(teamSize),'--rounds',String(rounds)]));
    setModelLabel(configured);result('AI profile saved. Use More actions → Model and prompts → Test AI connection to verify it.');return configured;
  }
  function currentExecutionDefaults(file=workflow()){
    return executionDefaults(context.workspaceState.get('executionDefaults'),typeof file==='string'&&file===context.workspaceState.get('starterWorkflow'));
  }
  async function setup(){
    const state=JSON.parse(await cli(['workspace','status']));
    // Repository detection is local and read-only. Existing explicit target choices are preserved.
    let target;try{target=JSON.parse(await cli(['workspace','target']));}catch{ /* setup remains usable without indexing */ }
    const provider=process.env.A8N_PROVIDER;
    const keyName=Object.hasOwn(keyNames,provider)?keyNames[provider]:undefined;
    const hasKey=!!(keyName&&(await context.secrets.get('provider.'+provider)||process.env[keyName]));
    const environmentProfile=detectedProfile(process.env,hasKey);
    const settings=await smartSetup({window:inline,current:currentExecutionDefaults(),target,profile:state.profile,environmentProfile,configureModel:profile,configureRemote:configure,
      saveDetectedProfile:async p=>{
        const configured=JSON.parse(await cli(['workspace','profile','--provider',p.provider,'--model',p.model,'--team-size','1','--rounds','1']));
        setModelLabel(configured);return true;
      }});
    if(!settings)return;
    await context.workspaceState.update('executionDefaults',settings);
    result('Setup saved · '+(settings.mode==='remote'?'linked n8n sandbox':'local native execution')+'. Open Run to use your default input.');
  }
  async function generate(f,size,draft) {
    const state=JSON.parse(await cli(['workspace','status']));let p=state.profile;setModelLabel(p);
    if(!p||p.provider==='compatible')p=await profile(size);if(!p)return;
    const provider=p.provider,teamSize=size??p.teamSize;
    const prompt=draft??await inline.showInputBox({title:'Generate workflow',prompt:'Describe the workflow to create or revise. Continuing sends your prompt and relevant project context to your selected provider.',validateInput:v=>v.trim()&&v.length<=100000?undefined:'Enter a prompt up to 100000 characters.'});if(!prompt)return;
    const auth=await credentials(provider);if(!auth)return;const extra={...auth,...timeoutEnvironment()};
    // Explicit Send action; data disclosure is inline in the composer.
    saved(f);startRun();recordProgress('Preparing workflow and project context.');
    const response=await inlineAI(['prompt',f,'--provider',provider,'--model',p.model,'--team-size',String(teamSize),'--rounds',String(p.rounds),'--stdin','--yes'],extra,prompt);
    if(response!==undefined)recordProgress('Workflow passed validation and was saved locally.');return response !== undefined;
  }
  async function integrate(draft,framework,requestedRoles=1,continuing=false){
    let p=JSON.parse(await cli(['workspace','status'])).profile;if(!p)p=await profile(1);if(!p)return;
    const prompt=draft??await inline.showInputBox({title:'Plan native integration',prompt:'Describe the project-native integration. Continuing sends your prompt and relevant project context to your selected provider.',validateInput:v=>v.trim()&&v.length<=100000?undefined:'Enter a prompt up to 100000 characters.'});if(!prompt)return;
    if(vscode.workspace.textDocuments.some(d=>d.isDirty&&d.uri.scheme==='file'&&d.uri.fsPath.startsWith(root()+path.sep)))throw new Error('Save workspace edits before analysing the integration.');
    const auth=await credentials(p.provider);if(!auth)return;
    if(continuing&&runCancellationRequested){runCancelled=true;result('Generation cancelled. No project files changed.');return;}
    nativePreview=undefined;if(!continuing)startRun();if(framework)recordProgress('External action detected · routing to '+(framework==='none'?'typed service':framework)+' native integration.');if(requestedRoles>1)recordProgress('Project integration uses a single planner and deterministic verification; multi-role review is not yet available for native integration.');recordProgress('Analysing repository for native service bindings.');
    const response=await inlineAI(['integrate','--stdin','--yes','--partial','--tag-generated','--provider',p.provider,'--model',p.model,...(framework?['--framework',framework]:[])],{...auth,...timeoutEnvironment()},prompt);
    if(!response){result('Integration cancelled. No project files changed.');return;}
    const preview=JSON.parse(response);
    integrationFiles(preview);nativePreview={...preview,prompt:draft};
    if(preview.kind==='partial-native'){recordProgress('Incomplete integration retained · missing bindings require review');result('Partial integration ready. Inspect warning nodes, connect missing contracts and regenerate. No files changed.');return;}
    if(!preview.verification.passed){result('Native integration failed typechecking · '+preview.verification.total+' diagnostics. No files changed.');return;}
    recordProgress('Native integration passed project typechecking.');
    result(preview.plan?.kind==='bmi-react-monitor'?'BMI monitor ready for review · runs while the app is open.':preview.kind==='bmi-source-wiring'?'Browser-local database and BMI application wiring. Review all changes before applying; no hosted database.':preview.kind==='persistence-scaffold'?'Browser-local database/store proposal. Review and approve the scaffold only; existing application code is not wired.':'Verified integration preview: '+integrationFiles(preview).length+' file(s). Review code before applying.');
    if(!view?.visible)await vscode.commands.executeCommand('a8nexus.dashboard.focus');
  }
  async function nativeCanvas(){
    if(!nativePreview?.graph)return;
    const panel=vscode.window.createWebviewPanel('a8nexus.nativeCanvas','A8N · Native Integration Graph',studioEditorColumn(vscode.window.tabGroups,vscode.ViewColumn),{enableScripts:true,localResourceRoots:[]});
    keepStudio(panel);
    let snapshot=nativePreview,closed=false;
    const workspace=root();
    const post=message=>closed?undefined:panel.webview.postMessage(message);
    const sub=panel.webview.onDidReceiveMessage(async m=>{
      if(!m||typeof m!=='object')return;
      if(m.action==='ready'){await post({type:'graph',graph:snapshot.graph});return;}
      if(m.action!=='preview')return;
      if(snapshot.kind==='partial-native'){await post({type:'error',message:'Incomplete graph is read-only. Connect the missing contracts and regenerate from the retained prompt.'});return;}
      if(busy||nativePreview!==snapshot||root()!==workspace){await post({type:'error',message:'Integration changed or another operation is running. Reopen the graph and try again.'});return;}
      busy=true;refresh();
      try{
        guard();
        if(vscode.workspace.textDocuments.some(d=>d.isDirty&&d.uri.scheme==='file'&&d.uri.fsPath.startsWith(root()+path.sep)))throw new Error('Save workspace edits before validating the graph.');
        const graph=editedGraph(snapshot.graph,m.graph);
        const response=JSON.parse(await cli(['integration',snapshot.update?'graph-update':'graph-preview','--stdin'],{},JSON.stringify(graph)));
        if(!response.preview?.verification?.passed||!response.preview.graph){
          await post({type:'invalid',diagnostics:response.diagnostics??[],verification:response.preview?.verification});return;
        }
        integrationFiles({...response.preview,update:snapshot.update});
        if(closed||nativePreview!==snapshot||root()!==workspace)return;
        snapshot=nativePreview={...response.preview,prompt:snapshot.prompt,update:snapshot.update};
        result('Edited native graph verified · '+integrationFiles(snapshot).length+' files. Review code before applying.');
        await post({type:'graph',graph:snapshot.graph,verified:true});
      }catch(error){await post({type:'error',message:error.message});}
      finally{busy=false;refresh();}
    });
    panel.onDidDispose(()=>{closed=true;sub.dispose();});
    // Register the ready handler before starting the webview script.
    panel.webview.html=renderNativeCanvas();
    panel.reveal(panel.viewColumn,false);
  }
  async function integrationAction(name){
    if(name==='integrationStatus'){const state=JSON.parse(await cli(['integration','status']));const doc=await vscode.workspace.openTextDocument({language:'json',content:JSON.stringify(state,null,2)});await vscode.window.showTextDocument(doc,{preview:true});result('Integration status · '+state.integrations.length+' tracked integrations.');return;}
    if(name==='integrationRollback'){
      if(!lastApplied)return;
      if(vscode.workspace.textDocuments.some(d=>d.isDirty&&d.uri.scheme==='file'&&d.uri.fsPath.startsWith(root()+path.sep)))throw new Error('Save workspace edits before rollback.');
      const receipt=lastApplied;
      const rolled=JSON.parse(await cli(['integration','rollback','--stdin','--yes'],{},JSON.stringify({revision:receipt.revision})));
      lastApplied=undefined;result('Integration rolled back · '+rolled.restored.length+' restored · '+rolled.removed.length+' removed.');return;
    }
    if(name==='integrationSourceGraph'){
      if(vscode.workspace.textDocuments.some(d=>d.isDirty&&d.uri.scheme==='file'&&d.uri.fsPath.startsWith(root()+path.sep)))throw new Error('Save workspace edits before importing the native graph.');
      const state=JSON.parse(await cli(['integration','status']));
      if(!state.integrations.length){result('No applied native integrations found.');return;}
      const choices=state.integrations.map(i=>({label:i.file,description:i.state}));
      let page=0,choice;
      do{
        const items=choices.slice(page*48,(page+1)*48);
        if(page>0)items.push({label:'Previous page',page:page-1});
        if((page+1)*48<choices.length)items.push({label:'Next page',page:page+1});
        choice=await inline.showQuickPick(items,{title:'Select an applied native integration',placeHolder:'Page '+(page+1)});
        if(!choice)return;
        if(choice.page!==undefined)page=choice.page;
      }while(choice.page!==undefined);
      const response=JSON.parse(await cli(['integration','source-graph','--stdin'],{},JSON.stringify({file:choice.label})));
      if(!response.preview?.verification?.passed)throw new Error('Source cannot be synchronized: '+JSON.stringify(response.diagnostics??response.verification));
      nativePreview={...response.preview,update:true};await nativeCanvas();result('Native source graph loaded. Validate edits and review changes before applying.');return;
    }
    if(!nativePreview)return;
    if(name==='integrationGraph'){if(nativePreview.kind!=='persistence-scaffold'&&nativePreview.kind!=='bmi-source-wiring')await nativeCanvas();return;}
    if(name==='integrationDiscard'){if(nativePreview.kind!=='partial-native'&&nativePreview.plan.version===2&&!nativePreview.update)await cli(['integration','discard','--stdin'],{},JSON.stringify({revision:nativePreview.revision}));nativePreview=undefined;result('Integration discarded. No project files changed.');return;}
    if(name==='integrationReview'){const doc=await vscode.workspace.openTextDocument(reviewText(nativePreview));await openStudioCode(doc,true);return;}
    if(name!=='integrationApply'||nativePreview.kind==='partial-native'||!nativePreview.verification.passed||(nativePreview.update&&!nativePreview.files.length))return;
    if(vscode.workspace.textDocuments.some(d=>d.isDirty&&d.uri.scheme==='file'&&d.uri.fsPath.startsWith(root()+path.sep)))throw new Error('Save workspace edits before applying the integration.');
    const preview=nativePreview;
    const applied=JSON.parse(await cli(['integration',preview.kind==='bmi-source-wiring'?'bmi-source-apply':preview.kind==='persistence-scaffold'?'persistence-apply':preview.update?'update':'apply','--stdin','--yes'],{},JSON.stringify({plan:preview.plan,revision:preview.revision})));
    nativePreview=undefined;result(applySummary(applied,preview));
    if(applied.rolledBack===true)return;
    if((preview.kind==='persistence-scaffold'||preview.kind==='bmi-source-wiring'||preview.plan.version===2)&&applied.backup&&/^[0-9a-f]{64}$/.test(applied.revision??''))lastApplied={revision:applied.revision,count:integrationFiles(preview).length};
    if(preview.kind!=='persistence-scaffold'&&preview.prompt!==undefined)await view?.webview.postMessage({type:'sent',prompt:preview.prompt});
    const first=await contained(path.join(root(),integrationFiles(preview)[0].path));await openStudioCode(vscode.Uri.file(first));
  }
  async function compileSelected(f,questions=inline,ensureActive=guard){
    const target=JSON.parse(await cli(['workspace','target',f]));
    const format=vscode.workspace.getConfiguration('a8nexus').get('formatWithProjectPrettier',true)?'auto':'none';
    const file=await contained(f);
    const args=['build',file,'--format',format,'--framework',target.effective.adapter??'none'];
    const original=await fs.readFile(file);
    let built;
    try{built=JSON.parse(await cli(args));}
    catch(error){
      if(error.recovery!=='new-output')throw error;
      const choice=await questions.showInformationMessage(error.message+' Existing files will be kept.', 'Generate in new folder');
      if(choice!=='Generate in new folder'){const message='Code generation cancelled. Existing files were kept.';result(message);return message;}
      ensureActive();saved(file);
      if(await contained(f)!==file||!original.equals(await fs.readFile(file)))throw new Error('Workflow changed while reviewing the build recovery. Refresh and generate again.');
      const latestTarget=JSON.parse(await cli(['workspace','target',file]));
      if(JSON.stringify(latestTarget.effective)!==JSON.stringify(target.effective))throw new Error('Project context changed while reviewing the build recovery. Generate again.');
      ensureActive();saved(file);
      if(await contained(f)!==file||!original.equals(await fs.readFile(file)))throw new Error('Workflow changed while reviewing the build recovery. Refresh and generate again.');
      // Reserve a fresh directory atomically inside the verified workflow's parent.
      const output=await fs.mkdtemp(path.join(path.dirname(file),'generated-a8n-'));
      built=JSON.parse(await cli([...args,'--out',output]));
    }
    const base=built.manifest.framework?'integration':'workflow';
    const generated=await contained(path.join(built.output,base+(target.effective.language==='javascript'?'.mjs':'.ts')));
    const message='Code generated: '+path.relative(root(),generated)+' · '+(built.manifest.framework??'core library')+' · '+(target.effective.language==='javascript'?'JavaScript':'TypeScript')+(built.manifest.formatter?' · Prettier '+built.manifest.formatter.version:'');
    result(message);
    await openStudioCode(vscode.Uri.file(generated));
    return message;
  }
  async function canvas(f,openRun=false){
    f=await contained(f);
    const existing=workflowCanvases.get(f);
    if(existing){await existing.reveal(openRun);return;}
    const panel=vscode.window.createWebviewPanel('a8nexus.canvas','A8N · Workflow Canvas',studioEditorColumn(vscode.window.tabGroups,vscode.ViewColumn),{enableScripts:true,localResourceRoots:[]});
    keepStudio(panel);
    let pending=Promise.resolve(),disposed=false;
    function ensureActive(){guard();if(disposed||!panel.visible)throw new Error('Canvas is no longer visible. Reopen it to continue.');}
    const questions=inlineWindow({getView:()=>disposed?undefined:panel,focus:()=>panel.reveal(),guard:ensureActive});
    const post=m=>panel.webview.postMessage(m);
    let lastEdit,initial=true,requestedRun=openRun;
    const showGraph = graph => {
      const run=initial||requestedRun?{...currentExecutionDefaults(f),open:requestedRun}:undefined;
      initial=false;requestedRun=false;return post({type:'graph',graph,canUndo:!!lastEdit&&lastEdit.undo.revision===graph.revision,...(run?{run}:{})});
    };
    const reload = async () => showGraph(JSON.parse(await cli(['editor', 'snapshot', f])));
    async function handle(m){if(disposed||!m||typeof m!=='object')return;try{guard();saved(f);
      if(m.action==='expressionPreview'){
        if(!Number.isSafeInteger(m.request)||m.request<1||!m.payload||typeof m.payload!=='object')return;
        try{const input=JSON.stringify(m.payload);if(Buffer.byteLength(input)>300000)throw new Error('Preview sample exceeds the limit.');const result=JSON.parse(await cli(['expression-preview','--stdin'],{},input));if(!disposed)await post({type:'expressionPreviewResult',request:m.request,result});}catch(error){if(!disposed)await post({type:'expressionPreviewResult',request:m.request,error:error.message});}
      }
      else if(m.action==='refresh')await reload();
      else if(m.action==='node'&&typeof m.id==='string')await post({type:'node',request:m.request,node:JSON.parse(await cli(['editor','node',f,'--id',m.id]))});
      else if(m.action==='apply'){const payload=JSON.stringify({revision:m.revision,operations:m.operations});if(payload.length>1100000)throw new Error('Edit too large');const result=JSON.parse(await cli(['editor','apply',f,'--stdin','--yes'],{},payload));if(result.undo)lastEdit={undo:result.undo,backup:result.backup};await showGraph(result);await post({type:'status',text:'Saved locally; backup: '+(result.backup??'none (no changes)')});}
      else if (m.action === 'compareEdit' && lastEdit) {
        await vscode.commands.executeCommand('vscode.diff', vscode.Uri.file(lastEdit.backup), vscode.Uri.file(f), 'A8N: Last canvas edit');
      }
      else if (m.action === 'undo' && lastEdit) {
        const graph = JSON.parse(await cli(['editor', 'undo', f, '--stdin', '--yes'], {}, JSON.stringify(lastEdit.undo)));
        lastEdit = undefined;
        await showGraph(graph);
        await post({ type: 'status', text: 'Last canvas edit undone.' });
      }
      else if(m.action==='open'){const url=await cli(['n8n','open',f]);const target=new URL(url),configured=new URL(context.workspaceState.get('n8nUrl')??process.env.N8N_URL??'http://localhost:5678');if(target.origin!==configured.origin)throw new Error('Editor origin does not match configured sandbox.');await vscode.env.openExternal(await vscode.env.asExternalUri(vscode.Uri.parse(url)));}
      else if(m.action==='build'){const message=await compileSelected(f,questions,ensureActive);if(!disposed)await post({type:'buildResult',text:message});}
    }catch(e){if(!disposed)await post({type:'error',action:m.action,request:m.request,code:e.code,message:e.message});}}
    const runningActions=new Set();
    async function handleExecution(m){
      if(disposed||runningActions.has(m.action))return;
      runningActions.add(m.action);
      try{
        guard();saved(f);await contained(f);
        let response;
        if(m.action==='execRun'){
          if(!['local','remote'].includes(m.mode)||!m.body||typeof m.body!=='object'||Array.isArray(m.body))throw new Error('Select a target and enter a JSON object.');
          const input=JSON.stringify(m.body);if(Buffer.byteLength(input)>256*1024)throw new Error('Execution input exceeds 256 KiB.');
          response=await cli(m.mode==='local'?['execute',f,'--stdin','--trace']:['n8n','trigger',f,'--stdin','--yes'],{},input);
        }else if(m.action==='execList')response=await cli(['n8n','executions',f]);
        else if(m.action==='execInspect'||m.action==='execStop'){
          if(typeof m.id!=='string'||!m.id||m.id.length>200)throw new Error('Select a valid execution.');
          if(m.action==='execStop'){
            const sandbox=()=>context.workspaceState.get('n8nUrl')??process.env.N8N_URL??'';
            const configured=sandbox(),linked=await contained(f),stateFile=await contained(linked+'.a8nexus-sync.json');
            const linkBefore=await fs.readFile(stateFile);
            const approved=await questions.showInformationMessage('Request cancellation of n8n execution #'+m.id+'? Completed side effects are not undone.','Stop execution');
            if(approved!=='Stop execution'){if(!disposed)await post({type:'execStopResult',result:{stopRequested:false}});return;}
            ensureActive();saved(f);
            if(sandbox()!==configured||await contained(f)!==linked||await contained(linked+'.a8nexus-sync.json')!==stateFile||!linkBefore.equals(await fs.readFile(stateFile)))throw new Error('Sandbox or workflow link changed while confirming. Refresh executions and try again.');
          }
          response=await cli(['n8n',m.action==='execStop'?'stop':'execution',f,'--id',m.id,...(m.action==='execStop'?['--yes']:[])]);
        }else return;
        if(!disposed)await post({type:m.action+'Result',result:JSON.parse(response)});
      }catch(error){if(!disposed)await post({type:'execError',action:m.action,message:error.message});}
      finally{runningActions.delete(m.action);}
    }
    const sub=panel.webview.onDidReceiveMessage(m=>{if(questions.handle(panel,m))return;if(m&&['execRun','execList','execInspect','execStop'].includes(m.action)){void handleExecution(m);return;}pending=pending.then(()=>handle(m),()=>handle(m));});
    panel.onDidChangeViewState(()=>{if(!panel.visible)questions.dispose(panel);});
    const entry={panel,async reveal(run){
      if(disposed)return;
      if(run)requestedRun=true;
      panel.reveal(panel.viewColumn,false);
      // Queue refresh behind any active edit/build. Never send a new graph over
      // an unanswered recovery question or route work to a different canvas.
      pending=pending.then(()=>handle({action:'refresh'}),()=>handle({action:'refresh'}));
    }};
    workflowCanvases.set(f,entry);
    panel.onDidDispose(()=>{disposed=true;if(workflowCanvases.get(f)===entry)workflowCanvases.delete(f);questions.dispose(panel);sub.dispose();});
    panel.webview.html=renderCanvas();
    // Run is an explicit user action. Activate its editor rather than leaving
    // the sidebar or an earlier editor focused while the webview initializes.
    if(openRun)panel.reveal(panel.viewColumn,false);
  }
  async function sendTarget(v,settings){
    try{guard();const args=['workspace','target',...(settings===undefined?[]:['--stdin','--yes'])];const response=JSON.parse(await cli(args,{},settings===undefined?undefined:JSON.stringify(settings)));if(view===v)await v.webview.postMessage({type:'target',target:response});}
    catch(error){if(view===v)await v.webview.postMessage({type:'targetError',message:error.message});}
  }
  async function action(name,draft) {
    if(busy)return;busy=true;errorText='';resultText='';runEvents=[];runElapsed=0;runCancelled=false;runCancellationRequested=false;progressText='Working…';refresh();
    try {
      if(name==='installNode'){await vscode.env.openExternal(vscode.Uri.parse('https://nodejs.org/en/download'));return;}
      guard();
      if(name==='start'){
        const state=JSON.parse(await cli(['workspace','status']));
        if(state.selected){result('A workflow is already selected. Open the canvas or select another file.');return;}
        const created=JSON.parse(await cli(['start']));
        const file=await contained(path.resolve(root(),created.selected));
        await context.workspaceState.update('workflow',file);
        await context.workspaceState.update('starterWorkflow',file);
        result('Starter workflow ready. Open Canvas to edit or Run workflow to test locally. No AI key or n8n connection required.');
        return;
      }
      if(['integrationReview','integrationGraph','integrationApply','integrationDiscard','integrationStatus','integrationRollback','integrationSourceGraph'].includes(name)){await integrationAction(name);return;}
      if(name==='integrate'){await integrate(draft);return;}
      if(name==='setup'){await setup();return;}
      if(name==='configure'){await configure();return;}
      if(name==='testN8n'){n8nLabel='Testing…';refresh();try{const page=JSON.parse(await cli(['n8n','list']));if(!Array.isArray(page.workflows))throw new Error('Invalid workflow list');n8nLabel='Connected';result('n8n connection verified · '+page.workflows.length+(page.nextCursor?'+':'')+' accessible workflows.');}catch(error){n8nLabel='Connection failed';throw error;}return;}
      if(name==='select'){await select();return;}
      if(name==='adopt'){await adopt();return;}
      if(name==='profile'){await profile();return;}
      if(name==='testProvider'){const state=JSON.parse(await cli(['workspace','status']));const p=state.profile;if(!p)throw new Error('Configure an AI provider first.');const auth=await credentials(p.provider);if(!auth)return;if(await inline.showInformationMessage('Test workflow generation with '+p.provider+' using a bundled example? This may incur API charges. No project data is sent or changed.','Test')!=='Test')return;startRun();recordProgress('Testing model connection.');const response=await inlineAI(['provider-test','--provider',p.provider,'--model',p.model,'--workflow-test','--yes'],{...auth,...timeoutEnvironment()});if(response!==undefined){recordProgress('Model produced a compiler-compatible example workflow.');result('Example generation verified. Your project and team review still require their own validation.');}return;}
      // The normal composer may describe app-level effects, not an n8n graph.
      // Route before selecting or writing any workflow and before model submission.
      if(['generate','team','team10'].includes(name)){
        // Resolve command-palette prompts before routing as well. Never require a
        // selected standalone graph for an app-level integration.
        if(draft===undefined) { draft=await inline.showInputBox({title:'Generate workflow',prompt:'Describe what the workflow should do. Continuing sends your prompt and relevant project context to your selected provider.',validateInput:v=>v.trim()&&v.length<=100000?undefined:'Enter a prompt up to 100000 characters.'}); if(!draft)return; }
        if(typeof draft==='string'&&draft.trim()){
          const route=JSON.parse(await cli(['workspace','prompt-route','--stdin'],{},draft));
          if(route.mode==='native'){await integrate(draft,route.framework,name==='team10'?10:name==='team'?5:1);return;}
        }
      }
      let selected=await sharedSelection();if(!selected)return;
      const f=await contained(selected);saved(f);
      if(name==='canvas'||name==='run'){await canvas(f,name==='run');return;}
      if(name==='history'){const out=await cli(['workspace','history',f]);result(out);return;}
      if(name==='local'){await vscode.window.showTextDocument(vscode.Uri.file(f));return;}
      if(name==='preview'){
        const graph=JSON.parse(await cli(['inspect',f]));
        const panel=vscode.window.createWebviewPanel('a8nexus.graph','A8N · Workflow Preview',studioEditorColumn(vscode.window.tabGroups,vscode.ViewColumn),{enableScripts:true,localResourceRoots:[]});
        panel.webview.html=renderPreview(graph);
        panel.webview.onDidReceiveMessage(m=>{if(m.action==='open')action('open');});return;
      }
      if(name==='compare'){
        await fs.mkdir(context.globalStorageUri.fsPath,{recursive:true,mode:0o700});
        const folder=await fs.mkdtemp(path.join(context.globalStorageUri.fsPath,'compare-'));snapshots.add(folder);
        const remote=path.join(folder,'remote.workflow.json');
        await cli(['n8n','snapshot',f,'--out',remote]);
        await vscode.commands.executeCommand('vscode.diff',vscode.Uri.file(remote),vscode.Uri.file(f),'A8N: n8n draft ↔ local workflow');return;
      }
      if(name==='push'||name==='draft') {
        if(await inline.showInformationMessage(name==='draft'?'Write an arbitrary draft to the configured sandbox? It may be unsupported by the compiler. Do not execute untrusted workflows.':'Write workflow to the configured n8n sandbox?','Continue')!=='Continue')return;
        saved(f);await contained(f);await cli(['n8n','push',f,'--yes',...(name==='draft'?['--draft']:[])]);
      } else if(name==='pull')await cli(['n8n','pull',f]);
      else if(name==='open') {
        const url=await cli(['n8n','open',f]);const target=new URL(url),configured=new URL(context.workspaceState.get('n8nUrl')??process.env.N8N_URL??'http://localhost:5678');
        if(target.origin!==configured.origin)throw new Error('Editor origin does not match configured sandbox.');
        await vscode.env.openExternal(await vscode.env.asExternalUri(vscode.Uri.parse(url)));
      } else if(name==='build') {
        await compileSelected(f);
      } else if(name==='status'||name==='diff'||name==='executions') {
        const out=await cli(['n8n',name,f]);await showResult(out);return;
      } else if(name==='merge') {
        const preview=JSON.parse(await cli(['n8n','merge',f]));
        result(JSON.stringify(preview,null,2));
        if(!preview.clean)return;
        if(await inline.showInformationMessage('Apply the clean merge locally? Both drafts are backed up; no remote push occurs.','Apply')!=='Apply')return;
        saved(f);await cli(['n8n','merge',f,'--apply','--yes']);
      } else if(name==='resolve') {
        const choice=await inline.showQuickPick([{label:'Keep local draft',description:'Back up remote version; push remains explicit.',value:'local'},{label:'Take remote draft',description:'Back up local version; replace local JSON.',value:'remote'}],{placeHolder:'Choose how to resolve the conflict'});
        if(!choice)return;
        if(await inline.showInformationMessage(`Resolve by keeping the ${choice.value} draft?`,'Resolve')!=='Resolve')return;
        saved(f);await contained(f);await cli(['n8n','resolve',f,'--take',choice.value,'--yes']);
      } else if(name==='generate'||name==='team'||name==='team10') {
        const roles=name==='team10'?10:name==='team'?5:1;
        const outcome=await generateWithRecovery({
          generate:()=>generate(f,roles,draft),
          isCancelled:()=>runCancellationRequested||runCancelled,
          recover:async()=>{
            recordProgress('Standalone generation cannot represent this action. Checking existing project contracts instead; no workflow was replaced.');
            // Keep the same activity session and offer cancellation during local routing.
            runCancel=()=>{runCancellationRequested=true;runCancelled=true;runCancel=undefined;recordProgress('Cancellation requested.');};refresh();
            const route=JSON.parse(await cli(['workspace','prompt-route','--stdin','--native-fallback'],{},draft));
            if(runCancellationRequested){runCancelled=true;result('Generation cancelled. No project files changed.');return;}
            if(route.mode!=='native')throw new Error('Native recovery could not determine a safe integration route. No workflow was replaced.');
            await integrate(draft,route.framework,roles,true);
          }
        });
        if(outcome.kind==='native')return;
        if(outcome.kind==='cancelled'||!outcome.completed){runCancelled=runCancelled||runCancellationRequested;result('Generation cancelled.');return;}
        if(draft!==undefined)await view?.webview.postMessage({type:'sent',prompt:draft});
        result('Workflow updated. Open the canvas to review the generated nodes, then Compile or Verify.');
        return;
      }
      else if(name==='verify') {
        const fixtures=await chooseWorkspaceJson({root:root(),window:inline,guard,title:'Select acceptance fixtures',initial:path.dirname(f)});if(!fixtures)return;
        const fixture=await contained(fixtures);saved(fixture);const out=await cli(['verify',f,'--fixtures',fixture]);await showResult(out);return;
      }
      if(name!=='open'&&name!=='build'&&!resultText)result(`A8N: ${name} completed`);
    }catch(e){errorText=e.message;if(!view?.visible)await vscode.commands.executeCommand('a8nexus.dashboard.focus').catch(()=>{});log.appendLine(e.message);}finally{busy=false;progressText='';finishRun();refresh();}
  }
  function refresh(){
    const file=workflow();
    view?.webview.postMessage({type:'state',workflow:file&&root()?path.relative(root(),file):'No workflow selected',selected:!!file,modelLabel,n8nLabel,executionMode:currentExecutionDefaults(file).mode,nativePreview:nativePreview?{...previewSummary(nativePreview),inlineReview:inlineReview(nativePreview),hasGraph:nativePreview.graph?.version===1,canApply:nativePreview.kind!=='partial-native'&&(!nativePreview.update||nativePreview.files.length>0)}:null,lastApplied:lastApplied?{count:lastApplied.count}:null,busy,running:!!runStarted,canCancel:!!runCancel,runId,events:runEvents,cancelled:runCancelled,elapsed:runStarted?Math.floor((Date.now()-runStarted)/1000):runElapsed,progress:progressText,error:errorText,result:resultText});
  }
  context.subscriptions.push(vscode.window.registerWebviewViewProvider('a8nexus.dashboard',{resolveWebviewView(v){
    view=v;
    v.webview.options={enableScripts:true,localResourceRoots:[]};
    v.webview.html=renderSidebar();
    v.onDidDispose(()=>{inline.dispose(v);if(view===v)view=undefined;});
    v.onDidChangeVisibility(()=>{if(!v.visible)inline.dispose(v);});
    v.webview.onDidReceiveMessage(async m=>{
      if(!m || typeof m!=='object'||view!==v)return;
      if(inline.handle(v,m))return;
      if(m.action==='ready'){
        inline.ready(v);
        n8nLabel=context.workspaceState.get('n8nUrl')||process.env.N8N_URL?'Configured · not tested':'Not connected';refresh();
        try {
          const state=JSON.parse(await cli(['workspace','status']));
          if(!busy&&view===v){setModelLabel(state.profile);refresh();}
          if(state.selected&&!busy&&view===v){
            const file=await contained(path.resolve(root(),state.selected));
            if(!busy&&view===v){await context.workspaceState.update('workflow',file);refresh();}
          }
        } catch(e){if(view===v&&!busy){errorText=e.message;refresh();}}
        await sendTarget(v);
        return;
      }
      if(m.action==='cancelRun'){if(view===v&&m.runId===runId)runCancel?.();return;}
      if(m.action==='inspectContext'){
        if(busy||typeof m.prompt!=='string'||!m.prompt.trim()||m.prompt.length>100000||!Number.isSafeInteger(m.requestId))return;
        busy=true;refresh();
        try{
          const evidence=JSON.parse(await cli(['workspace','evidence','--stdin'],{},m.prompt));
          if(view===v)await v.webview.postMessage({type:'contextEvidence',requestId:m.requestId,evidence});
        }catch(error){if(view===v)await v.webview.postMessage({type:'contextEvidenceError',requestId:m.requestId,message:error.message});}
        finally{busy=false;refresh();}
        return;
      }
      if(m.action==='targetLoad'||m.action==='targetSave'){
        if(busy)return;
        if(m.action==='targetSave'&&(!m.target||typeof m.target!=='object'||JSON.stringify(m.target).length>64000))return;
        busy=true;refresh();try{await sendTarget(v,m.action==='targetSave'?m.target:undefined);}finally{busy=false;refresh();}return;
      }
      if(['integrationReview','integrationGraph','integrationApply','integrationDiscard','integrationStatus','integrationRollback','integrationSourceGraph','testN8n'].includes(m.action)){await action(m.action);return;}
      if(!actions.includes(m.action))return;
      if(m.prompt!==undefined&&(!['generate','team','team10','integrate'].includes(m.action)||typeof m.prompt!=='string'||!m.prompt.trim()||m.prompt.length>100000))return;
      await action(m.action,m.prompt);
    },undefined,context.subscriptions);
  }}));
  for(const name of actions)context.subscriptions.push(vscode.commands.registerCommand(`a8nexus.${name}`,()=>action(name)));
}
module.exports={activate,deactivate(){}};
