const { randomBytes } = require('node:crypto');

const groups = [
  ['Workflow files', [['select','Select local workflow'],['adopt','Adopt n8n workflow'],['local','Edit local JSON'],['preview','Preview graph']]],
  ['Model and prompts', [['profile','Configure AI profile'],['history','Prompt history']]],
  ['n8n sandbox', [['configure','Connect sandbox'],['open','Open n8n editor'],['push','Push compilable workflow'],['draft','Push arbitrary draft'],['pull','Pull saved changes'],['executions','Recent executions']]],
  ['Changes and conflicts', [['status','Check sync status'],['diff','Inspect changed nodes'],['compare','Compare remote and local JSON'],['merge','Preview or apply merge'],['resolve','Resolve conflict']]],
  ['Native code', [['build','Compile TypeScript'],['verify','Run acceptance fixtures']]]
];
const paths = {
  graph:'<rect x="2" y="8" width="5" height="5" rx="1"/><rect x="16" y="3" width="5" height="5" rx="1"/><rect x="16" y="15" width="5" height="5" rx="1"/><path d="M7 10.5h3a2 2 0 0 0 2-2V7a1.5 1.5 0 0 1 1.5-1.5H16M7 10.5h3a2 2 0 0 1 2 2V16a1.5 1.5 0 0 0 1.5 1.5H16"/>',
  file:'<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 13h6M9 16h4"/>',
  arrow:'<path d="M12 19V5m-6 6 6-6 6 6"/>',
  right:'<path d="m9 6 6 6-6 6"/>'
};
function icon(name) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+paths[name]+'</svg>';
}
function renderSidebar() {
  const nonce = randomBytes(16).toString('hex');
  const tools = groups.map(([label, items]) => '<details><summary>'+icon('right')+label+'</summary><div class="commands">'+items.map(([action, title]) => '<button type="button" data-action="'+action+'">'+title+'</button>').join('')+'</div></details>').join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';"><style nonce="${nonce}">
:root {
  --a8n-accent:#fb8969;
  --a8n-border:var(--vscode-widget-border,var(--vscode-panel-border,#454a53));
  --a8n-surface:var(--vscode-editor-background);
  --a8n-muted:var(--vscode-descriptionForeground);
}
body.vscode-light { --a8n-accent:#a6442b; }
* { box-sizing:border-box; }
[hidden] { display:none!important; }
body { margin:0;padding:16px 12px 24px;color:var(--vscode-sideBar-foreground,var(--vscode-foreground));background:var(--vscode-sideBar-background);font:var(--vscode-font-size)/1.5 var(--vscode-font-family); }
main { max-width:38rem;margin:auto; }
button,textarea,select { font:inherit; }
button,summary,select { cursor:pointer; }
button { color:inherit;border:1px solid var(--a8n-border);background:transparent;border-radius:7px;min-height:30px; }
button:hover,summary:hover { background:var(--vscode-list-hoverBackground); }
:focus-visible { outline:2px solid var(--vscode-focusBorder);outline-offset:2px; }
button:disabled,select:disabled { cursor:default;opacity:.55; }
svg { width:17px;height:17px;flex:none; }
.brand { display:flex;align-items:center;gap:10px;margin-bottom:20px; }
.brand-tile { display:grid;place-items:center;width:38px;height:38px;flex:none;border:1px solid var(--a8n-border);border-radius:11px;background:var(--a8n-surface);color:var(--a8n-accent); }
.brand-mark { width:28px;height:28px; }
h1 { font-size:21px;font-weight:700;letter-spacing:-.045em;line-height:1.1;margin:0; }
.tagline { color:var(--a8n-muted);font-size:11px;margin-top:3px; }
h2,label { font-size:12px;font-weight:600;margin:0; }
section { margin:0 0 16px; }
.card { border:1px solid var(--a8n-border);border-radius:11px;padding:12px;background:var(--a8n-surface); }
.eyebrow { text-transform:uppercase;letter-spacing:.09em;font-size:10px;font-weight:650;color:var(--a8n-muted);margin:0 0 8px; }
.onboarding { border-left:3px solid var(--a8n-accent); }
.onboarding h2 { font-size:14px; }
.onboarding p { color:var(--a8n-muted);font-size:12px;margin:6px 0 12px; }
.context,.canvas,.toolbar,summary { display:flex;align-items:center;gap:8px; }
.context { min-width:0;margin:0 0 12px; }
.context span { overflow-wrap:anywhere;font-weight:600; }
.context svg { color:var(--a8n-accent);width:16px; }
.canvas { width:100%;text-align:left;justify-content:space-between;background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);padding:9px 10px; }
.canvas span { display:flex;align-items:center;gap:8px; }
.canvas:hover { background:var(--vscode-button-secondaryHoverBackground); }
.primary,.send { background:var(--vscode-button-background);color:var(--vscode-button-foreground);border-color:var(--vscode-button-border,transparent);font-weight:600; }
.primary:hover,.send:hover { background:var(--vscode-button-hoverBackground); }
.composer { margin-top:7px;border:1px solid var(--a8n-border);border-radius:10px;background:var(--vscode-input-background);color:var(--vscode-input-foreground);overflow:hidden; }
.composer:focus-within { border-color:var(--vscode-focusBorder); }
textarea { width:100%;min-height:108px;padding:11px 12px;border:0;display:block;resize:vertical;color:inherit;background:transparent; }
textarea:focus-visible { outline-offset:-2px; }
textarea::placeholder { color:var(--vscode-input-placeholderForeground); }
.toolbar { padding:7px;justify-content:space-between;flex-wrap:wrap;border-top:1px solid var(--a8n-border); }
.toolbar select { max-width:100%;min-width:0;background:var(--vscode-dropdown-background);color:var(--vscode-dropdown-foreground);border:1px solid var(--vscode-dropdown-border,var(--a8n-border));border-radius:6px;padding:5px; }
.send { display:flex;align-items:center;gap:4px;padding:5px 10px; }
.send svg { width:14px; }
.hint { color:var(--a8n-muted);font-size:11px;margin:6px 0 0; }
.sr { position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%); }
.notice { margin:9px 0 0;padding:9px 10px;border:1px solid var(--a8n-border);border-radius:7px;white-space:pre-wrap;overflow-wrap:anywhere;max-height:16rem;overflow:auto; }
.notice:empty { display:none; }
.error { color:var(--vscode-errorForeground);border-left:3px solid var(--vscode-errorForeground); }
.tools h2 { margin:0 0 8px; }
.tools details { border:1px solid var(--a8n-border);border-radius:8px;margin-bottom:5px;overflow:hidden; }
summary { list-style:none;padding:9px 8px;font-weight:500; }
summary::-webkit-details-marker { display:none; }
summary svg { width:12px;height:12px;color:var(--a8n-muted); }
details[open] summary svg { transform:rotate(90deg); }
.commands { display:grid;gap:3px;padding:0 5px 6px 18px; }
.commands button { text-align:left;padding:5px 7px;border-color:transparent; }
.onboarding .commands { padding:8px 0 0; }
.progress { font-size:12px;color:var(--a8n-muted); }
@media (max-width:220px) { body {padding:10px 7px;} .card{padding:8px;} .brand{gap:7px;} .toolbar{gap:5px;} }
</style></head><body><main><header class="brand"><div class="brand-tile"><svg class="brand-mark" aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M24 24C3 0 0 39 24 24S45 1 45 19 38 45 24 24Z"/><circle cx="24" cy="24" r="3" fill="currentColor"/></svg></div><div><h1>A8N</h1><div class="tagline">Intelligence, compiled.</div></div></header>
<section id="getting-started" class="card onboarding" aria-label="Getting started"><div class="eyebrow">Quick start</div><h2>Get started</h2><p>Try A8N locally. No API key or n8n server required.</p><button class="canvas primary" data-action="start">Create starter workflow ${icon('right')}</button><div class="commands"><button data-action="select">Use existing workflow</button><button data-action="installNode">Get Node.js 22+</button></div></section><section class="card" aria-label="Current workflow"><div class="eyebrow">Current workflow</div><div class="context">${icon('file')}<span id="workflow">Select a workflow</span></div><button class="canvas" data-action="canvas"><span>${icon('graph')}Open workflow canvas</span>${icon('right')}</button></section>
<section><form id="compose"><label for="prompt">Workflow prompt</label><div class="composer"><textarea id="prompt" maxlength="100000" placeholder="Describe a workflow or a change…" aria-describedby="shortcut"></textarea><div class="toolbar"><select id="roles" aria-label="AI team size"><option value="generate">Single role</option><option value="team">5-role team</option><option value="team10">10-role team</option></select><button class="send" id="send" type="submit" disabled>${icon('arrow')}Send</button></div></div><p id="shortcut" class="hint">Ctrl / Cmd + Enter to send</p></form><div class="progress notice" id="progress" role="status"></div><div class="notice" id="result" role="status"></div><div class="notice error" id="error" role="alert"></div></section>
<section class="tools"><h2 class="eyebrow">Workspace tools</h2>${tools}</section></main><script nonce="${nonce}">
const api=acquireVsCodeApi(),byId=id=>document.getElementById(id),prompt=byId('prompt'),roles=byId('roles'),form=byId('compose');
const stored=api.getState()||{};prompt.value=typeof stored.prompt==='string'?stored.prompt:'';if(['generate','team','team10'].includes(stored.roles))roles.value=stored.roles;
let busy=false;function save(){api.setState({prompt:prompt.value,roles:roles.value});}
function sync(){byId('send').disabled=busy||!prompt.value.trim();roles.disabled=busy;document.querySelectorAll('[data-action]').forEach(b=>b.disabled=busy);}
prompt.addEventListener('input',()=>{save();sync();});roles.addEventListener('change',save);
form.addEventListener('submit',e=>{e.preventDefault();if(busy||!prompt.value.trim())return;api.postMessage({action:roles.value,prompt:prompt.value});});
prompt.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.isComposing){e.preventDefault();form.requestSubmit();}});
document.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('click',()=>api.postMessage({action:b.dataset.action})));
window.addEventListener('message',e=>{const m=e.data;if(m.type==='state'){busy=Boolean(m.busy);byId('workflow').textContent=m.workflow;byId('getting-started').hidden=m.selected===true;byId('progress').textContent=m.progress||'';byId('error').textContent=m.error||'';byId('result').textContent=m.result||'';sync();}if(m.type==='sent'&&prompt.value===m.prompt){prompt.value='';save();sync();}});
sync();api.postMessage({action:'ready'});
</script></body></html>`;
}
module.exports={renderSidebar};
