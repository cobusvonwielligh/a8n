const vscode = require('vscode');
const path = require('node:path');
const fs = require('node:fs/promises');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { renderPreview } = require('./preview.cjs');
const { renderCanvas } = require('./canvas.cjs');

const actions = ['configure','select','adopt','generate','team','team10','local','preview','canvas','profile','history','compare','push','draft','open','pull','status','diff','executions','merge','resolve','build','verify'];
function activate(context) {
  const log = vscode.window.createOutputChannel('A8N');
  context.subscriptions.push(log);
  let view, busy = false;
  const snapshots = new Set();
  context.subscriptions.push({dispose(){for(const folder of snapshots)fs.rm(folder,{recursive:true,force:true}).catch(()=>{});}});
  const root = () => vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  const workflow = () => context.workspaceState.get('workflow');
  function guard() {
    if (!vscode.workspace.isTrusted || !root() || vscode.workspace.workspaceFolders?.length !== 1 || vscode.workspace.workspaceFolders[0].uri.scheme !== 'file') throw new Error('Open a trusted single-folder local workspace first.');
  }
  async function contained(file, newFile = false) {
    const base = await fs.realpath(root());
    const candidate = newFile ? path.join(await fs.realpath(path.dirname(file)), path.basename(file)) : await fs.realpath(file);
    const rel = path.relative(base, candidate);
    if (!rel || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) throw new Error('Select a workflow inside the workspace.');
    return candidate;
  }
  async function select() {
    guard();
    const f = await vscode.window.showOpenDialog({defaultUri:vscode.Uri.file(root()),filters:{'Workflow JSON':['json']},canSelectMany:false});
    if (f) { const file=await contained(f[0].fsPath); await cli(['workspace','select',file]); await context.workspaceState.update('workflow', file); refresh(); }
    return workflow();
  }
  function saved(file) {
    if (vscode.workspace.textDocuments.find(d => d.uri.fsPath === file)?.isDirty) throw new Error('Save or discard unsaved workflow changes first.');
  }
  async function cli(args, extra = {}, input, controls) {
    guard();
    const dev = path.resolve(context.extensionPath,'../../bin/a8nexus.mjs');
    const packaged = path.join(context.extensionPath,'engine/bin/a8nexus.mjs');
    const executable = await fs.access(packaged).then(()=>packaged,()=>dev);
    const n8nUrl = context.workspaceState.get('n8nUrl') ?? process.env.N8N_URL;
    const n8nKey = await context.secrets.get('n8nKey') ?? process.env.N8N_API_KEY;
    const env = { ...process.env, ...extra };
    // Avoid coercing undefined environment variables into the string 'undefined'.
    if(n8nUrl) env.N8N_URL=n8nUrl;
    if(n8nKey) env.N8N_API_KEY=n8nKey;
    return new Promise((resolve,reject)=>{
      const p=spawn('node',[executable,...args],{cwd:root(),env,shell:false,windowsHide:true,
        stdio:controls ? ['pipe','pipe','pipe','ipc'] : 'pipe'});
      let subscription;
      if (controls) {
        const cancel = () => { if (p.connected) p.send({type:'cancel'}, () => {}); };
        subscription = controls.token.onCancellationRequested(cancel);
        if (controls.token.isCancellationRequested) cancel();
        p.on('message', event => {
          if (event?.type === 'progress') controls.progress.report({message:event.message});
        });
      }
      let out='',err='';
      p.stdout.on('data',b=>out+=b);p.stderr.on('data',b=>err+=b);
      p.stdin.on('error',()=>{});p.stdin.end(input);p.on('error',reject);p.on('close',code=>{subscription?.dispose();if(controls && code===130){resolve();return;}log.appendLine(out);if(err)log.appendLine(err);code===0?resolve(out.trim()):reject(new Error('Command failed. See A8N output.'));});
    });
  }
  async function configure() {
    const url=await vscode.window.showInputBox({prompt:'Dedicated n8n sandbox base URL',value:context.workspaceState.get('n8nUrl')??'http://localhost:5678'});
    if(!url)return;
    const u=new URL(url);
    if(u.username||u.password||u.search||u.hash||!(u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname))))throw new Error('Use HTTPS or loopback HTTP without credentials.');
    const key=await vscode.window.showInputBox({prompt:'n8n API key (stored in VS Code SecretStorage)',password:true,ignoreFocusOut:true});
    if(!key)return;
    await context.secrets.store('n8nKey',key);await context.workspaceState.update('n8nUrl',url);refresh();
  }
  async function adopt() {
    const page=JSON.parse(await cli(['n8n','list']));
    const choices=page.workflows.map(w=>({label:w.name,description:`${w.active?'Published':'Draft'} · ${w.id}`,id:w.id}));
    if(page.nextCursor)choices.push({label:'Enter workflow ID from a later page',id:null});
    const choice=await vscode.window.showQuickPick(choices,{placeHolder:'Adopt existing n8n workflow (read-only remote operation)'});
    if(!choice)return;
    const id=choice.id??await vscode.window.showInputBox({prompt:'Workflow ID'});if(!id)return;
    const filename=(choice.id?choice.label:'workflow').replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,80)||'workflow';
    const f=await vscode.window.showSaveDialog({defaultUri:vscode.Uri.file(path.join(root(),`${filename}.workflow.json`)),filters:{'Workflow JSON':['json']}});if(!f)return;
    const dest=await contained(f.fsPath,true);
    await cli(['n8n','adopt',dest,'--id',id]);await cli(['workspace','select',dest]);await context.workspaceState.update('workflow',dest);await vscode.window.showTextDocument(vscode.Uri.file(dest));
  }
  async function sharedSelection(){const state=JSON.parse(await cli(['workspace','status']));if(state.selected){const f=await contained(path.resolve(root(),state.selected));await context.workspaceState.update('workflow',f);return f;}return workflow()??await select();}
  async function profile(size){
    const state=JSON.parse(await cli(['workspace','status']));const provider=await vscode.window.showQuickPick(['openai','anthropic','gemini','openrouter','ollama'],{placeHolder:'Choose model provider'});if(!provider)return;
    const model=await vscode.window.showInputBox({prompt:'Model identifier',value:state.profile?.provider===provider?state.profile.model:undefined});if(!model)return;
    const teamSize=size??Number(await vscode.window.showQuickPick(['1','5','10'],{placeHolder:'Number of AI roles'}));if(![1,5,10].includes(teamSize))return;
    const rounds=teamSize===1?1:Number(await vscode.window.showQuickPick(['1','2','3','4','5'],{placeHolder:'Maximum repair rounds'}));if(!rounds)return;
    return JSON.parse(await cli(['workspace','profile','--provider',provider,'--model',model,'--team-size',String(teamSize),'--rounds',String(rounds)]));
  }
  async function generate(f,size) {
    const state=JSON.parse(await cli(['workspace','status']));let p=state.profile;
    if(!p||p.provider==='compatible')p=await profile(size);if(!p)return;
    const provider=p.provider,teamSize=size??p.teamSize;
    const prompt=await vscode.window.showInputBox({prompt:'Describe the workflow to create or revise'});if(!prompt)return;
    const keyNames={openai:'OPENAI_API_KEY',anthropic:'ANTHROPIC_API_KEY',gemini:'GEMINI_API_KEY',openrouter:'OPENROUTER_API_KEY'};
    const extra={};
    if(provider!=='ollama') { let key=await context.secrets.get(`provider.${provider}`);if(!key){key=await vscode.window.showInputBox({prompt:`${provider} API key`,password:true,ignoreFocusOut:true});if(!key)return;await context.secrets.store(`provider.${provider}`,key);}extra[keyNames[provider]]=key; }
    if(await vscode.window.showWarningMessage(`Send prompt, current workflow, repository metadata and recent prompt history to ${provider}? ${teamSize} AI role(s). Review for secrets. The local workflow may be replaced.`,{modal:true},'Continue')!=='Continue')return;
    saved(f);
    await vscode.window.withProgress({location:vscode.ProgressLocation.Notification,title:'Generating workflow',cancellable:true},
      (progress,token)=>cli(['prompt',f,'--provider',provider,'--model',p.model,'--team-size',String(teamSize),'--rounds',String(p.rounds),'--stdin','--yes'],extra,prompt,{progress,token}));
  }
  async function canvas(f){
    const panel=vscode.window.createWebviewPanel('a8nexus.canvas','A8N · Workflow Canvas',vscode.ViewColumn.Beside,{enableScripts:true,localResourceRoots:[]});
    let pending=Promise.resolve(),disposed=false;
    const post=m=>panel.webview.postMessage(m);
    let lastEdit;
    const showGraph = graph => post({ type: 'graph', graph, canUndo: !!lastEdit && lastEdit.undo.revision === graph.revision });
    const reload = async () => showGraph(JSON.parse(await cli(['editor', 'snapshot', f])));
    async function handle(m){if(disposed||!m||typeof m!=='object')return;try{guard();saved(f);
      if(m.action==='refresh')await reload();
      else if(m.action==='node'&&typeof m.id==='string')await post({type:'node',node:JSON.parse(await cli(['editor','node',f,'--id',m.id]))});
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
      else if(m.action==='build'){await cli(['build',f]);await vscode.window.showTextDocument(vscode.Uri.file(path.join(path.dirname(f),'generated','workflow.ts')));}
    }catch(e){if(!disposed)await post({type:'error',message:e.message});}}
    const sub=panel.webview.onDidReceiveMessage(m=>{pending=pending.then(()=>handle(m),()=>handle(m));});
    panel.onDidDispose(()=>{disposed=true;sub.dispose();});
    panel.webview.html=renderCanvas();
  }
  async function action(name) {
    if(busy)return;busy=true;refresh();
    try {
      guard();
      if(name==='configure'){await configure();return;}
      if(name==='select'){await select();return;}
      if(name==='adopt'){await adopt();return;}
      if(name==='profile'){await profile();return;}
      const selected=await sharedSelection();if(!selected)return;
      const f=await contained(selected);saved(f);
      if(name==='canvas'){await canvas(f);return;}
      if(name==='history'){const out=await cli(['workspace','history',f]);if(view)view.webview.postMessage({type:'status',text:out});return;}
      if(name==='local'){await vscode.window.showTextDocument(vscode.Uri.file(f));return;}
      if(name==='preview'){
        const graph=JSON.parse(await cli(['inspect',f]));
        const panel=vscode.window.createWebviewPanel('a8nexus.graph','A8N · Workflow Preview',vscode.ViewColumn.Beside,{enableScripts:true,localResourceRoots:[]});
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
        if(await vscode.window.showWarningMessage(name==='draft'?'Write an arbitrary draft to the configured sandbox? It may be unsupported by the compiler. Do not execute untrusted workflows.':'Write workflow to the configured n8n sandbox?',{modal:true},'Continue')!=='Continue')return;
        await cli(['n8n','push',f,'--yes',...(name==='draft'?['--draft']:[])]);
      } else if(name==='pull')await cli(['n8n','pull',f]);
      else if(name==='open') {
        const url=await cli(['n8n','open',f]);const target=new URL(url),configured=new URL(context.workspaceState.get('n8nUrl')??process.env.N8N_URL??'http://localhost:5678');
        if(target.origin!==configured.origin)throw new Error('Editor origin does not match configured sandbox.');
        await vscode.env.openExternal(await vscode.env.asExternalUri(vscode.Uri.parse(url)));
      } else if(name==='build') {
        await cli(['build',f]);await vscode.window.showTextDocument(vscode.Uri.file(path.join(path.dirname(f),'generated','workflow.ts')));
      } else if(name==='status'||name==='diff'||name==='executions') {
        const out=await cli(['n8n',name,f]);if(view)view.webview.postMessage({type:'status',text:out});log.show(true);return;
      } else if(name==='merge') {
        const preview=JSON.parse(await cli(['n8n','merge',f]));
        if(view)view.webview.postMessage({type:'status',text:JSON.stringify(preview,null,2)});
        if(!preview.clean)return;
        if(await vscode.window.showWarningMessage('Apply the clean merge locally? Both drafts are backed up; no remote push occurs.',{modal:true},'Apply')!=='Apply')return;
        saved(f);await cli(['n8n','merge',f,'--apply','--yes']);
      } else if(name==='resolve') {
        const choice=await vscode.window.showQuickPick([{label:'Keep local draft',description:'Back up remote version; push remains explicit.',value:'local'},{label:'Take remote draft',description:'Back up local version; replace local JSON.',value:'remote'}],{placeHolder:'Choose how to resolve the conflict'});
        if(!choice)return;
        if(await vscode.window.showWarningMessage(`Resolve by keeping the ${choice.value} draft?`,{modal:true},'Resolve')!=='Resolve')return;
        await cli(['n8n','resolve',f,'--take',choice.value,'--yes']);
      } else if(name==='generate'||name==='team'||name==='team10')await generate(f,name==='team10'?10:name==='team'?5:1);
      else if(name==='verify') {
        const fixtures=await vscode.window.showOpenDialog({defaultUri:vscode.Uri.file(path.dirname(f)),filters:{'Fixtures JSON':['json']},canSelectMany:false});if(!fixtures)return;
        const fixture=await contained(fixtures[0].fsPath);const out=await cli(['verify',f,'--fixtures',fixture]);if(view)view.webview.postMessage({type:'status',text:out});log.show(true);return;
      }
      if(name!=='open')vscode.window.showInformationMessage(`A8N: ${name} completed`);
    }catch(e){vscode.window.showErrorMessage(e.message);log.appendLine(e.message);}finally{busy=false;refresh();}
  }
  function refresh(){if(view)view.webview.postMessage({type:'state',workflow:workflow()?path.basename(workflow()):'No workflow selected',busy});}
  context.subscriptions.push(vscode.window.registerWebviewViewProvider('a8nexus.dashboard',{resolveWebviewView(v){
    view=v;v.webview.options={enableScripts:true,localResourceRoots:[]};const nonce=randomBytes(16).toString('hex');
    v.webview.html=`<!DOCTYPE html><html><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';"><style nonce="${nonce}">body{padding:12px;font:var(--vscode-font-size) var(--vscode-font-family);color:var(--vscode-foreground)}h2{font-size:19px;margin:6px 0}h3{font-size:11px;text-transform:uppercase;letter-spacing:.08em;margin:18px 0 5px;color:var(--vscode-descriptionForeground)}p{line-height:1.5;color:var(--vscode-descriptionForeground)}button{display:block;width:100%;margin:6px 0;padding:8px;border:0;background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);cursor:pointer}button.primary{background:var(--vscode-button-background);color:var(--vscode-button-foreground)}button:disabled{opacity:.55}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px}strong{overflow-wrap:anywhere}</style></head><body><h2>A8Nexus</h2><p>Intelligence, compiled.</p><strong id="workflow">No workflow selected</strong><h3>01 · Connect</h3><button data-action="configure">Connect n8n sandbox</button><button data-action="select">Select local workflow</button><button data-action="adopt">Adopt existing n8n workflow</button><h3>02 · Design</h3><button data-action="profile">Configure AI profile</button><button data-action="history">Prompt history</button><button class="primary" data-action="generate">Generate / revise with AI</button><button data-action="team">Five-role AI team</button><button data-action="team10">Ten-role AI team</button><button class="primary" data-action="canvas">Open editable workflow canvas</button><button data-action="local">Edit local JSON</button><button data-action="preview">Preview workflow graph</button><h3>03 · Visual editor</h3><button data-action="push">Push compilable workflow</button><button data-action="draft">Push arbitrary draft</button><button class="primary" data-action="open">Open real n8n editor ↗</button><button data-action="pull">Pull saved editor changes</button><button data-action="status">Check sync status</button><button data-action="diff">Inspect changed nodes</button><button data-action="executions">Recent n8n executions</button><button data-action="compare">Compare remote and local JSON</button><button data-action="merge">Preview / apply three-way merge</button><button data-action="resolve">Resolve conflict</button><h3>04 · Deliver</h3><button class="primary" data-action="build">Compile native TypeScript</button><button data-action="verify">Run acceptance fixtures</button><pre id="status" role="status"></pre><script nonce="${nonce}">const api=acquireVsCodeApi();document.querySelectorAll('button').forEach(b=>b.onclick=()=>api.postMessage({action:b.dataset.action}));window.addEventListener('message',e=>{const m=e.data;if(m.type==='state'){document.getElementById('workflow').textContent=m.workflow;document.querySelectorAll('button').forEach(b=>b.disabled=m.busy);}if(m.type==='status')document.getElementById('status').textContent=m.text;});api.postMessage({action:'ready'});</script></body></html>`;
    v.webview.onDidReceiveMessage(m=>{if(m.action==='ready')refresh();else if(actions.includes(m.action))action(m.action);},undefined,context.subscriptions);
  }}));
  for(const name of actions)context.subscriptions.push(vscode.commands.registerCommand(`a8nexus.${name}`,()=>action(name)));
}
module.exports={activate,deactivate(){}};
