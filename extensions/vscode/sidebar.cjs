const { randomBytes } = require('node:crypto');
const { themeCss, mark, icon } = require('./studio-ui.cjs');

const groups = [
  ['Workflow files', [['select','Select local workflow'],['adopt','Adopt n8n workflow'],['local','Edit local JSON'],['preview','Preview graph']]],
  ['Model and prompts', [['profile','Configure AI profile'],['testProvider','Test AI connection'],['history','Prompt history']]],
  ['n8n sandbox', [['configure','Connect sandbox'],['testN8n','Test saved connection'],['open','Open n8n editor'],['push','Push compilable workflow'],['draft','Push arbitrary draft'],['pull','Pull saved changes'],['executions','Recent executions']]],
  ['Changes and conflicts', [['status','Check sync status'],['diff','Inspect changed nodes'],['compare','Compare remote and local JSON'],['merge','Preview or apply merge'],['resolve','Resolve conflict']]],
  ['Native code', [['build','Compile TypeScript'],['verify','Run acceptance fixtures'],['integrationStatus','Integration status'],['integrationSourceGraph','Open applied native graph']]]
];
function renderSidebar() {
  const nonce = randomBytes(16).toString('hex');
  const groupIcons = ["file","spark","link","layers","code"];
  const groupAccents = ["files","models","sandbox","changes","native"];
  const tools = groups.map(([label, items],i) => '<details data-accent="'+groupAccents[i]+'"><summary>'+icon(groupIcons[i])+'<span>'+label+'</span>'+icon("right")+'</summary><div class="commands">'+items.map(([action, title]) => '<button type="button" data-action="'+action+'">'+title+'</button>').join('')+'</div></details>').join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';"><style nonce="${nonce}">
${themeCss}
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
.brand { display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 18px;padding-bottom:12px;border-bottom:1px solid var(--a8n-border); }
.brand-tile { display:grid;place-items:center;width:28px;height:28px;flex:none;border:1px solid var(--a8n-border);border-radius:8px;background:var(--a8n-surface);color:var(--a8n-accent); }
.brand-mark { width:21px;height:21px; }
h1 { font-size:17px;font-weight:650;letter-spacing:-.025em;line-height:1.2;margin:0; }
.tagline { color:var(--a8n-muted);font-size:11px;margin-top:3px; }
h2,label { font-size:12px;font-weight:600;margin:0; }
section { margin:0 0 16px; }
.card { border:1px solid var(--a8n-border);border-radius:10px;padding:11px;background:var(--a8n-surface); }
.eyebrow { text-transform:uppercase;letter-spacing:.09em;font-size:10px;font-weight:650;color:var(--a8n-muted);margin:0 0 8px; }
.onboarding { border-left:3px solid var(--a8n-accent); }
.onboarding h2 { font-size:14px; }
.onboarding p { color:var(--a8n-muted);font-size:12px;margin:6px 0 12px; }
.context,.canvas,.toolbar,summary { display:flex;align-items:center;gap:8px; }
.context { min-width:0;margin:0 0 12px; }
.context span { min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:600; }
.context svg { color:var(--a8n-accent);width:16px; }
.canvas { width:100%;text-align:left;justify-content:space-between;background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);padding:9px 10px; }
.canvas span { display:flex;align-items:center;gap:8px; }
.canvas:hover { background:var(--vscode-button-secondaryHoverBackground); }
.primary,.send { background:var(--vscode-button-background);color:var(--vscode-button-foreground);border-color:var(--vscode-button-border,transparent);font-weight:600; }
.primary:hover,.send:hover { background:var(--vscode-button-hoverBackground); }
.section-heading { display:flex;justify-content:space-between;align-items:center;gap:6px; }
.section-heading label { display:flex;align-items:center;gap:6px; }
.section-heading label svg { color:var(--a8n-accent);width:15px;height:15px; }
.icon-button { display:grid;place-items:center;border:0;min-height:25px;width:26px;color:var(--a8n-muted); }
.composer { margin-top:7px;border:1px solid var(--a8n-border);border-radius:11px;background:var(--vscode-input-background);color:var(--vscode-input-foreground);overflow:hidden; }
.composer:focus-within { border-color:var(--vscode-focusBorder); }
textarea { width:100%;min-height:132px;padding:11px 12px;border:0;display:block;resize:vertical;color:inherit;background:transparent; }
textarea:focus-visible { outline-offset:-2px; }
textarea::placeholder { color:var(--vscode-input-placeholderForeground); }
.toolbar { padding:6px;gap:5px;justify-content:flex-start;flex-wrap:wrap;border-top:1px solid var(--a8n-border); }
.model-button { display:flex;align-items:center;gap:4px;padding:3px 5px;min-height:27px;border:0;max-width:100%;font-size:11px;color:var(--a8n-muted); }
.model-button span { overflow:hidden;white-space:nowrap;text-overflow:ellipsis;min-width:0; }
.model-button svg { width:14px;height:14px; }
.toolbar select { max-width:100%;min-width:0;background:var(--vscode-dropdown-background);color:var(--vscode-dropdown-foreground);border:1px solid var(--vscode-dropdown-border,var(--a8n-border));border-radius:6px;padding:5px; }
.send { display:grid;place-items:center;width:29px;height:29px;min-height:29px;margin-left:auto;padding:5px;border-radius:8px; }
.send svg { width:14px; }
.hint { color:var(--a8n-muted);font-size:11px;margin:6px 0 0; }
.sr { position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%); }
.notice { margin:9px 0 0;padding:9px 10px;border:1px solid var(--a8n-border);border-radius:7px;white-space:pre-wrap;overflow-wrap:anywhere;max-height:16rem;overflow:auto; }
.notice:empty { display:none; }
.error { color:var(--vscode-errorForeground);border-left:3px solid var(--vscode-errorForeground); }
.quick-actions { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:7px; }
.quick-actions button { display:flex;justify-content:center;align-items:center;gap:4px;padding:5px;min-width:0; }
.quick-actions svg { width:14px;height:14px;color:var(--a8n-muted); }
.tool-filter { display:flex;align-items:center;gap:7px;border:1px solid var(--a8n-border);border-radius:7px;padding:0 7px;margin:0 0 8px;color:var(--a8n-muted); }
.tool-filter:focus-within { border-color:var(--a8n-focus); }
.tool-filter input { min-width:0;width:100%;padding:7px 0;border:0;background:transparent;color:var(--vscode-input-foreground); }
.tool-filter input:focus { outline:none; }
.tools h2 { margin:0 0 8px; }
.tools details { border:1px solid var(--a8n-border);border-radius:8px;margin-bottom:5px;overflow:hidden; }
summary { list-style:none;padding:9px 8px;font-weight:500; }
summary::-webkit-details-marker { display:none; }
summary span { flex:1; }
summary svg { width:14px;height:14px;color:var(--a8n-muted); }
summary svg:last-child { width:11px;height:11px; }
details[open] summary svg:last-child { transform:rotate(90deg); }
.commands { display:grid;gap:3px;padding:0 5px 6px 18px; }
.commands button { text-align:left;padding:5px 7px;border-color:transparent; }
.onboarding .commands { padding:8px 0 0; }
.progress { font-size:12px;color:var(--a8n-muted); }
@media (max-width:220px) { body {padding:10px 7px;} .card{padding:8px;} .brand{gap:7px;} .toolbar{gap:4px;} .canvas span{min-width:0;gap:4px;} .canvas span svg{display:none;} .quick-actions svg{display:none;} .model-button{max-width:100%;} }

/* Precision grid: 4px increments, consistent 16px icon cells and 32px controls. */
body { padding:12px 12px 24px;font:var(--a8n-type)/var(--a8n-line) var(--a8n-font); }
main { display:grid;gap:16px;min-width:0; }
section,form,h1,h2,p { margin:0;min-width:0; }
button { border-radius:4px;min-height:32px;padding:0 8px; }
svg.ui-icon { width:16px;height:16px;flex:0 0 16px;display:block; }
.brand { display:grid;grid-template-columns:minmax(0,1fr) 32px;gap:8px;align-items:center;margin:0;padding-bottom:12px; }
.brand-tile { width:32px;height:32px;border-radius:4px; }
.brand-mark { width:24px;height:24px; }
h1 { font-size:18px;line-height:24px;font-weight:650; }
h2,label { font-size:12px;line-height:20px; }
.tagline,.hint { font-size:11px;line-height:16px;margin:0; }
.eyebrow { font-size:10px;line-height:16px;margin:0; }
.card { display:grid;gap:8px;border-radius:4px;padding:12px; }
.onboarding { border-left:1px solid var(--a8n-border);border-top:2px solid var(--a8n-accent); }
.onboarding h2 { font-size:16px;line-height:24px; }
.onboarding p { margin:0;font-size:12px;line-height:20px; }
.starter-art { display:block;width:100%;height:64px;color:var(--a8n-accent); }
.context { display:grid;grid-template-columns:16px minmax(0,1fr);gap:8px;align-items:center;margin:0;min-height:24px; }
.canvas { display:grid;grid-template-columns:minmax(0,1fr) 16px;gap:8px;align-items:center;padding:4px 8px;min-height:32px;border-radius:4px; }
.canvas span { min-width:0;display:flex;align-items:center;gap:8px; }
.primary,.send { background:var(--a8n-primary);color:var(--a8n-primary-text); }
.primary:hover:not(:disabled),.send:hover:not(:disabled) { background:var(--a8n-primary-hover);color:var(--a8n-primary-hover-text); }
.section-heading { display:grid;grid-template-columns:minmax(0,1fr) 32px;gap:8px;align-items:center; }
.section-heading label { gap:8px; }
.icon-button { width:32px;height:32px;min-height:32px;padding:0; }
.composer { margin-top:4px;border-radius:4px; }
textarea { min-height:112px;padding:12px;line-height:20px; }
.toolbar { display:grid;grid-template-columns:minmax(0,1fr) 32px;gap:4px;padding:8px; }
.model-button { grid-column:1/-1;width:100%;min-height:32px;padding:0 4px;gap:8px;font-size:12px; }
.toolbar select { width:100%;height:32px;padding:0 4px;border-radius:4px; }
.send { width:32px;height:32px;min-height:32px;border-radius:4px;margin:0;padding:0; }
#shortcut { margin-top:8px; }
.notice { border-radius:4px;margin-top:8px;padding:8px; }
.error { border-left:2px solid var(--vscode-errorForeground); }
.quick-actions { gap:8px;margin-top:0; }
.quick-actions button { gap:4px;padding:0 4px; }
.tool-filter { padding:0 8px;gap:8px;border-radius:4px;margin:8px 0; }
.tool-filter input { height:32px;padding:0; }
.tools details { border:0;border-bottom:1px solid var(--a8n-border);border-radius:0;margin:0; }
 .tools details>summary { display:grid;grid-template-columns:16px minmax(0,1fr) 16px;gap:8px;min-height:36px;padding:4px 8px;align-items:center; }
summary span { min-width:0;overflow-wrap:anywhere; }
.commands { gap:4px;padding:0 8px 8px 32px; }
.commands button { padding:4px 8px; }
.onboarding .commands { padding:0; }
@media(max-width:220px) {
  body { padding:8px; }
  main { gap:12px; }
  .card { padding:8px; }
  .canvas span svg,.quick-actions svg { display:none; }
  .canvas { gap:4px; }
}

.workflow-actions { display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px; }
.workflow-actions .canvas { min-height:36px; }
.workflow-actions .canvas span { overflow-wrap:anywhere; }
.execution-summary { display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px; }
.composer-hint { margin:8px 0 0; }
.recovery-hint { padding:0 8px 8px;color:var(--vscode-descriptionForeground);overflow-wrap:anywhere; }
@media(max-width:300px) { .workflow-actions { grid-template-columns:minmax(0,1fr); } }
@media(prefers-reduced-motion:reduce) { *,*::before,*::after { animation-duration:.01ms!important;transition-duration:.01ms!important; } }

/* Context controls share the studio's 4px grid. */
.target-panel { display:grid;gap:8px;padding:12px;border:1px solid var(--a8n-border);border-radius:4px;background:var(--a8n-surface); }
.target-heading { display:flex;align-items:center;justify-content:space-between;gap:8px; }
.target-heading h2 { display:flex;align-items:center;gap:8px; }
.target-heading svg { color:var(--a8n-accent); }
.target-panel select { width:100%;height:32px;min-width:0;border:1px solid var(--a8n-border);border-radius:4px;padding:0 8px;background:var(--vscode-dropdown-background);color:var(--vscode-dropdown-foreground); }
.target-field { display:grid;gap:4px;min-width:0; }
.target-pills { display:flex;flex-wrap:wrap;gap:4px; }
.target-pills button { min-height:28px;display:inline-flex;align-items:center;gap:4px;padding:0 8px;border-radius:4px;font-size:11px;line-height:16px;max-width:100%; }
.target-pills button[aria-pressed="true"] { border-color:var(--a8n-accent);background:color-mix(in srgb,var(--a8n-accent) 13%,transparent); }
.target-pills button[aria-pressed="true"]::before { content:'✓';font-weight:650;color:var(--a8n-accent); }
.target-pills button[data-detected="true"] { text-decoration:underline;text-decoration-color:var(--a8n-muted);text-underline-offset:3px; }
.target-pills button[aria-pressed="true"][data-detected="true"] { text-decoration:none; }
.target-panel details { border-top:1px solid var(--a8n-border);padding-top:4px; }
.target-panel summary { display:flex;gap:8px;align-items:center;padding:4px 0; }
#system-prompt { min-height:112px;border:1px solid var(--a8n-border);border-radius:4px;background:var(--vscode-input-background);color:var(--vscode-input-foreground);padding:8px;font-family:var(--vscode-editor-font-family,monospace);font-size:12px; }
.target-actions { display:grid;grid-template-columns:1fr 1fr;gap:8px; }
.target-actions button { display:flex;align-items:center;justify-content:center;gap:4px;padding:0 4px; }
#target-status { white-space:pre-wrap;overflow-wrap:anywhere; }

.activity {border:1px solid var(--a8n-border);border-radius:4px;padding:12px;display:grid;gap:8px;margin-top:8px;background:var(--a8n-surface)}
.activity[data-running="true"] {border:2px solid transparent;padding:11px;background:linear-gradient(var(--a8n-surface),var(--a8n-surface)) padding-box,linear-gradient(110deg,#00A877,#d49aff,#51c9fb,#7df2c5,#00A877) border-box;background-size:100% 100%,300% 100%;animation:activity-spectrum 2.8s linear infinite}
@keyframes activity-spectrum {from{background-position:0 0,0% 50%}to{background-position:0 0,150% 50%}}
.activity-head {display:flex;align-items:center;justify-content:space-between;gap:8px}
.activity-head span {font-size:11px;color:var(--a8n-muted);font-variant-numeric:tabular-nums}
.activity-log {list-style:none;padding:0;margin:0;max-height:176px;overflow:auto;font-size:11px;line-height:16px}
.activity-log li {border-left:2px solid var(--a8n-border);padding:4px 8px;overflow-wrap:anywhere}
.activity-log li:last-child {border-color:var(--a8n-accent)}
.activity #progress {margin:0;padding:0;border:0;color:var(--vscode-foreground);font-size:12px}
.setup-actions {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px;margin-bottom:4px}
.setup-actions button {display:flex;align-items:center;justify-content:center;gap:4px}
body.vscode-high-contrast .activity[data-running="true"],body.vscode-high-contrast-light .activity[data-running="true"] {animation:none;background:var(--a8n-surface);border-color:var(--vscode-focusBorder)}
@media(prefers-reduced-motion:reduce){.activity[data-running="true"]{animation:none}}

/* One primary interaction surface; secondary settings remain available on demand. */
.brand {grid-template-columns:32px minmax(0,1fr);justify-content:start;align-items:center;gap:8px}
.brand-tile {border:0;background:transparent;border-radius:0}
.brand-mark {width:28px;height:28px}
main {gap:12px}
.setup-actions {margin-bottom:8px}
.prompt-section {min-width:0}
.composer {padding:1px;border:1px solid var(--a8n-border);border-radius:4px}
.composer[data-running="true"] {border:2px solid transparent;padding:0;background:linear-gradient(var(--vscode-input-background),var(--vscode-input-background)) padding-box,linear-gradient(110deg,#00A877,#d49aff,#51c9fb,#7df2c5,#00A877) border-box;background-size:100% 100%,300% 100%;animation:activity-spectrum 2.8s linear infinite}
.activity,.activity[data-running="true"] {margin:0;border:0;border-top:1px solid var(--a8n-border);border-radius:0;padding:8px;background:transparent;animation:none}
.composer .notice {margin:0;border:0;border-top:1px solid var(--a8n-border);border-radius:0;padding:8px;max-height:160px}
.composer .error {border-left:2px solid var(--vscode-errorForeground)}
.target-disclosure,.advanced-tools {border:1px solid var(--a8n-border);border-radius:4px}
.target-disclosure>summary,.advanced-tools-heading {display:flex;align-items:center;gap:8px;padding:8px;min-height:32px}
.target-disclosure>summary .hint {margin-left:auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.target-panel {border:0;border-top:1px solid var(--a8n-border);border-radius:0}
.advanced-tools .tools {padding:0 8px 8px}
#target-status {line-height:16px}
#integration-review{margin-top:8px;border:1px solid var(--a8n-border);border-radius:4px;padding:12px;overflow-wrap:anywhere}
#integration-files{padding-left:16px;font-size:11px;overflow-wrap:anywhere}
#integration-steps{margin:8px 0;padding-left:20px;line-height:20px;font-family:var(--vscode-editor-font-family,monospace);font-size:11px}
#inline-review{margin:12px 0;border:1px solid var(--a8n-border);border-radius:8px;overflow:hidden;background:var(--vscode-editor-background,var(--a8n-surface))}
.review-heading{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;align-items:center;padding:8px 10px;border-bottom:1px solid var(--a8n-border)}
.review-heading strong{font-size:12px}
#review-totals{font-size:11px;color:var(--a8n-muted);font-variant-numeric:tabular-nums}
.review-file-row{display:grid;gap:5px;padding:8px 10px;min-width:0}
#review-file-select{width:100%;min-width:0;font-size:11px;text-overflow:ellipsis;background:var(--vscode-dropdown-background);color:var(--vscode-dropdown-foreground);border:1px solid var(--a8n-border);border-radius:5px;padding:5px}
#review-file-meta,#review-truncated{font-size:11px;margin:0;color:var(--a8n-muted)}
#review-code{max-height:260px;overflow:auto;margin:0;padding:7px 0;background:var(--vscode-editor-background);color:var(--vscode-editor-foreground);font:11px/1.55 var(--vscode-editor-font-family,monospace);tab-size:2;white-space:pre}
#review-code:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:-1px}
.review-line{display:block;min-width:max-content;padding:0 10px;border-left:2px solid transparent}
.review-line[data-kind="added"]{border-color:var(--vscode-gitDecoration-addedResourceForeground,var(--a8n-accent));background:var(--vscode-diffEditor-insertedTextBackground)}
.review-line[data-kind="removed"]{border-color:var(--vscode-gitDecoration-deletedResourceForeground,var(--vscode-errorForeground));background:var(--vscode-diffEditor-removedTextBackground)}
.review-line[data-kind="hunk"]{color:var(--vscode-descriptionForeground);background:var(--vscode-editor-lineHighlightBackground)}
#review-truncated{padding:8px 10px;border-top:1px solid var(--a8n-border)}
#integration-review .quick-actions{margin-top:10px}
#integration-review .quick-actions button{min-height:34px}
@media(max-width:300px){#integration-review{padding:8px}#integration-review .quick-actions{grid-template-columns:1fr}.review-heading,.review-file-row{padding:7px}}
#integration-verification{color:var(--a8n-accent);font-size:11px}
#pattern-list span{border:1px solid var(--a8n-border);border-radius:4px;padding:3px 6px;overflow-wrap:anywhere}
/* Plain-text disclosures must not inherit the icon/label/icon grid. */
#context-evidence{margin-top:8px;min-width:0;width:100%}#context-evidence>summary{display:flex;align-items:center;gap:8px;width:100%;min-width:0;min-height:32px;overflow-wrap:normal;word-break:normal;padding:6px 8px}#context-evidence>summary>span{flex:1;min-width:0;overflow-wrap:anywhere}#context-evidence>summary>svg:last-child{flex:0 0 12px;transition:transform 120ms ease}#context-evidence:not([open])>summary>svg:last-child{transform:none}#context-evidence[open]>summary>svg:last-child{transform:rotate(90deg)}#evidence-files{display:grid;gap:4px}.evidence-file{border:1px solid var(--a8n-border);border-radius:4px;padding:8px;overflow-wrap:anywhere}.evidence-file strong{display:block;font-size:11px}.evidence-file p{margin:4px 0 0;font-size:11px;line-height:16px}
body.vscode-high-contrast .composer[data-running="true"],body.vscode-high-contrast-light .composer[data-running="true"] {animation:none;background:var(--vscode-input-background);border-color:var(--vscode-focusBorder)}
@media(prefers-reduced-motion:reduce){.composer[data-running="true"]{animation:none}}
.canvas {background:var(--a8n-primary);color:var(--a8n-primary-text);border-color:transparent}.canvas:hover:not(:disabled){background:var(--a8n-primary-hover);color:var(--a8n-primary-hover-text)}.ui-icon{color:var(--a8n-accent)}.primary .ui-icon,.send .ui-icon,.canvas .ui-icon{color:inherit}
#inline-question{display:grid;gap:8px;min-width:0;overflow-wrap:anywhere}
#inline-question input{width:100%;min-width:0;padding:7px 8px;font:inherit;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border,var(--a8n-border));border-radius:4px}
#inline-choices{display:grid;gap:6px;min-width:0}
#inline-choices button{display:grid;text-align:left;padding:8px;gap:3px;min-width:0;white-space:normal;overflow-wrap:anywhere}
#inline-question .hint{margin:0}
#inline-question form{display:grid;gap:8px}
/* Quiet, semantic colour accents. Only titles and the user's prompt are tinted. */
body {
  --a8n-prompt-ink:#b7e8df;
  --a8n-section-files:#a8c9f0;
  --a8n-section-models:#cbb7e9;
  --a8n-section-sandbox:#a3d9c4;
  --a8n-section-changes:#e7c3a2;
  --a8n-section-native:#e2b4cc;
  --a8n-section-context:#b0bfe9;
  --a8n-section-evidence:#a5d5dc;
  --a8n-section-architecture:#b7c7e9;
  --a8n-section-technologies:#b4d5b5;
  --a8n-section-system:#d3b9e7;
}
body.vscode-light {
  --a8n-prompt-ink:#17665c;
  --a8n-section-files:#365f90;
  --a8n-section-models:#69508a;
  --a8n-section-sandbox:#286b57;
  --a8n-section-changes:#835527;
  --a8n-section-native:#89476c;
  --a8n-section-context:#4c5e97;
  --a8n-section-evidence:#286672;
  --a8n-section-architecture:#465d8b;
  --a8n-section-technologies:#466b44;
  --a8n-section-system:#725089;
}
#prompt { color:var(--a8n-prompt-ink,var(--vscode-input-foreground));caret-color:currentColor; }
#prompt::placeholder { color:var(--vscode-input-placeholderForeground); }
.tools details[data-accent="files"] { --section-ink:var(--a8n-section-files); }
.tools details[data-accent="models"] { --section-ink:var(--a8n-section-models); }
.tools details[data-accent="sandbox"] { --section-ink:var(--a8n-section-sandbox); }
.tools details[data-accent="changes"] { --section-ink:var(--a8n-section-changes); }
.tools details[data-accent="native"] { --section-ink:var(--a8n-section-native); }
.target-disclosure { --section-ink:var(--a8n-section-context); }
#context-evidence { --section-ink:var(--a8n-section-evidence); }
#detected-architecture { --section-ink:var(--a8n-section-architecture); }
#all-technologies { --section-ink:var(--a8n-section-technologies); }
#system-instructions { --section-ink:var(--a8n-section-system); }
.tools details>summary,.target-disclosure>summary,#context-evidence>summary,
#detected-architecture>summary,#all-technologies>summary,#system-instructions>summary {
  color:var(--section-ink,var(--vscode-sideBar-foreground,var(--vscode-foreground)));
  font-weight:600;
}
.tools details>summary>svg:first-child,#context-evidence>summary>svg:first-child,
.target-disclosure>summary>svg:first-child,#system-instructions>summary>svg:first-child {
  color:inherit;
}
.target-disclosure>summary .hint { color:var(--a8n-muted); }
/* Keep native VS Code contrast colours in accessibility themes. */
body.vscode-high-contrast #prompt,body.vscode-high-contrast-light #prompt {color:var(--vscode-input-foreground);}
body.vscode-high-contrast details>summary,body.vscode-high-contrast-light details>summary {
  color:var(--vscode-sideBar-foreground,var(--vscode-foreground));
}
/* Keep the approved sidebar palette; make the composer and evidence easier to scan. */
.card,.composer { border-radius:9px; }
.composer { box-shadow:0 2px 8px #0000000d; }
#prompt { font-size:13px;line-height:21px;padding:12px; }
#prompt::selection { background:var(--vscode-editor-selectionBackground);color:var(--vscode-editor-selectionForeground,var(--vscode-input-foreground)); }
.section-heading label { font-size:13px;letter-spacing:-.01em; }
.toolbar { padding:8px; }
.model-button { border-radius:5px; }
.tools details,#context-evidence,.target-disclosure { border-radius:7px; }
.tools details[open]>summary { border-bottom:1px solid var(--a8n-border); }
.tools details[open] .commands { padding-top:4px; }
.tools details>summary:hover,#context-evidence>summary:hover,.target-disclosure>summary:hover { background:var(--a8n-hover); }
.evidence-file { border-radius:6px;background:var(--a8n-surface); }
.evidence-file strong { color:var(--a8n-section-evidence);line-height:17px; }
.evidence-file p { color:var(--a8n-muted); }
body.vscode-high-contrast .evidence-file strong,body.vscode-high-contrast-light .evidence-file strong {color:var(--vscode-foreground);}

/* Extension-first workbench: one prompt surface, one review surface. */
#compose {display:grid;gap:10px;min-width:0;}
.prompt-card {padding:11px;border:1px solid color-mix(in srgb,var(--a8n-accent) 62%,var(--a8n-border));border-radius:10px;background:var(--a8n-surface);}
.prompt-card .section-heading {grid-template-columns:minmax(0,1fr) auto;margin-bottom:8px;}
.prompt-card .section-heading label {color:var(--vscode-foreground);font-size:14px;font-weight:650;line-height:1.45;}
.composer {margin:0;border-radius:8px;box-shadow:none;}
#prompt {min-height:96px;line-height:1.55;resize:vertical;}
.toolbar {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:6px;padding:7px;}
.toolbar .model-button {grid-column:1/-1;width:100%;min-width:0;border:1px solid var(--a8n-border);padding:0 7px;min-height:32px;font-size:11px;color:var(--vscode-foreground);}
.toolbar select {width:100%;max-width:100%;min-width:0;height:32px;font-size:11px;}
.toolbar .send {display:flex;gap:5px;align-items:center;justify-content:center;width:auto;min-width:64px;flex:0 0 auto;height:32px;padding:0 9px;border-radius:7px;font-size:12px;}
 .toolbar .send svg {flex:0 0 16px;width:16px;height:16px;}
@media(min-width:420px){.toolbar{grid-template-columns:minmax(0,1.15fr) minmax(0,1fr) auto}.toolbar .model-button{grid-column:auto}}
.activity,.activity[data-running="true"] {margin:0;padding:9px 10px;border:1px solid var(--a8n-border);border-radius:8px;background:var(--a8n-surface);gap:5px;}
.activity-head strong,.advanced-tools-heading,.brand h1 {color:var(--vscode-foreground);}
.activity-log {max-height:100px;font-size:12px;line-height:1.4;}
.activity-log li {padding:3px 8px;}
#result,#error {margin:0;font-size:12px;line-height:1.5;}
.composer-hint {margin:0;}
#integration-review {margin:0;min-width:0;padding:11px;border-radius:10px;background:var(--a8n-surface);}
.review-title {display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;min-width:0;}
.review-title strong {display:flex;align-items:center;gap:6px;color:var(--vscode-foreground);font-size:14px;line-height:1.5;}
.review-title strong svg {color:var(--a8n-section-native);}
#integration-verification {flex:0 1 auto;max-width:100%;font-size:11px;font-weight:600;white-space:normal;overflow-wrap:normal;word-break:normal;line-height:1.4;color:var(--a8n-accent);}
.review-summary {display:flex;flex-wrap:wrap;gap:6px;margin:6px 0;padding:7px 9px;background:var(--vscode-editor-background);border-radius:6px;border:1px solid var(--a8n-border);}
#review-totals {font-size:12px;color:var(--vscode-foreground);}
#integration-file {margin:0;min-width:0;}
#integration-steps {padding:0 0 0 15px;margin:8px 0;line-height:1.5;font:inherit;font-size:12px;list-style:disc;}
#integration-steps li {padding:2px 0;line-height:1.5;}
#integration-steps li::marker {color:var(--a8n-accent);}
.review-paths {border:0;margin:4px 0;}
.review-paths>summary {display:block;color:var(--a8n-section-files);font-size:11px;cursor:pointer;padding:4px 0;min-height:0;}
#integration-files {margin:5px 0;padding-left:14px;}
#inline-review {margin:6px 0;border:0;background:transparent;overflow:visible;}
.review-file-row {padding:0 0 6px;gap:4px;}
.review-file-row label {font-size:11px;color:var(--a8n-section-changes);}
#review-file-select {font-size:12px;padding:6px;min-height:30px;}
#review-code {max-height:clamp(110px,23vh,230px);border:1px solid var(--a8n-border);border-radius:6px;font-size:11px;}
#integration-review .review-actions {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-top:8px;}
#integration-review .review-actions button {min-height:30px;height:auto;padding:5px 3px;font-size:11px;white-space:normal;overflow-wrap:normal;line-height:1.3;}
.review-graph {width:100%;display:flex;align-items:center;justify-content:center;gap:6px;min-height:30px;margin:6px 0;color:var(--a8n-section-context);}
.review-foot {font-size:11px;margin:6px 0 0;line-height:1.4;}
@media(max-width:245px){.prompt-card,#integration-review{padding:8px}.toolbar .model-button{flex-basis:100%}.toolbar .send{min-width:56px;padding:0 5px}.review-title{align-items:flex-start}.review-actions{gap:3px!important}}
body.vscode-high-contrast .prompt-card,body.vscode-high-contrast-light .prompt-card{border-color:var(--vscode-contrastBorder,var(--vscode-focusBorder))}

</style></head><body><main><header class="brand"><div class="brand-tile" title="A8N: Intelligence, compiled.">${mark}</div><div><h1>A8N</h1><div class="tagline">Workflow studio</div></div></header>
<section id="inline-question" class="card" aria-labelledby="inline-title" hidden><h2 id="inline-title" tabindex="-1">A8N setup</h2><p id="inline-description" class="hint"></p><div id="inline-choices"></div><form id="inline-form" hidden><label for="inline-value" id="inline-label">Value</label><input id="inline-value" type="text" autocomplete="off" spellcheck="false"><button id="inline-submit" type="submit" class="primary">Continue</button></form><p id="inline-error" role="alert" class="error"></p><button type="button" id="inline-cancel">Cancel</button></section><section id="getting-started" class="card onboarding" aria-label="Getting started"><div class="eyebrow">Quick start</div><svg class="starter-art" viewBox="0 0 192 64" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><path opacity=".28" d="M0 16H192M0 32H192M0 48H192M32 0V64M64 0V64M96 0V64M128 0V64M160 0V64"/><path d="M44 32H76V16H108M76 32V48H108"/><rect x="12" y="20" width="32" height="24" rx="2"/><rect x="108" y="4" width="32" height="24" rx="2"/><rect x="108" y="36" width="32" height="24" rx="2"/><path d="M140 16H160V48H140M160 32H180M20 32H36M24 28L20 32L24 36M28 28L32 32L28 36M116 16L122 22L132 10M116 48L122 54L132 42"/></svg><h2>Get started</h2><p>Try A8N locally. No API key or n8n server required.</p><button class="canvas primary" data-action="start">Create starter workflow ${icon('right')}</button><div class="commands"><button data-action="select">Use existing workflow</button><button data-action="installNode">Get Node.js 22+</button></div></section><section id="current-workflow" class="card" aria-label="Current workflow" hidden><div class="eyebrow">Current workflow</div><div class="context">${icon('file')}<span id="workflow">Select a workflow</span></div><div class="workflow-actions"><button class="canvas" data-action="canvas" title="Open workflow canvas"><span>${icon('graph')}Canvas</span>${icon('right')}</button><button class="canvas primary" type="button" data-action="run" title="Open execution console"><span>Run workflow</span>${icon("right")}</button></div><p id="workflow-hint" class="hint">Local execution · review input before running.</p></section>
<section class="prompt-section"><form id="compose"><div class="prompt-card"><div class="section-heading"><label for="prompt">${icon("spark")} What do you want to automate?</label><button type="button" class="icon-button" data-action="history" title="Prompt history" aria-label="Prompt history">${icon("history")}</button></div><div class="composer" id="composer"><textarea id="prompt" maxlength="100000" placeholder="Describe what should happen…" aria-describedby="composer-hint shortcut"></textarea><div class="toolbar"><button type="button" class="model-button" data-action="setup" title="Configure AI and execution">${icon("gear")}<span id="model-label">Model setup</span></button><select id="roles" aria-label="Generation mode"><option value="generate">Build a workflow</option><option value="integrate">Use my existing code</option><optgroup label="Advanced AI review (more time and cost)"><option value="team">5-role review</option><option value="team10">10-role review</option></optgroup></select><button class="send" id="send" type="submit" title="Generate workflow or integration" aria-label="Generate workflow or integration" disabled>${icon('arrow')}<span>Send</span></button></div></div></div><div class="activity" id="activity" hidden><div class="activity-head"><strong id="activity-title">Activity</strong><span id="elapsed"></span></div><div class="progress" id="progress" role="status"></div><ol class="activity-log" id="activity-log" aria-label="Actual execution events"></ol><button id="cancel-run" type="button" hidden>Cancel generation</button></div><div class="notice" id="result" role="status"></div><div class="notice error" id="error" role="alert"></div><p id="recovery-hint" class="hint recovery-hint" hidden></p><p id="composer-hint" class="hint composer-hint" role="status"></p><section id="integration-review" class="target-panel" aria-label="Native integration review" hidden><div class="review-title"><strong>${icon("layers")} Review &amp; apply</strong><span id="integration-verification" role="status"></span></div><div class="review-summary"><span id="review-totals" aria-live="polite"></span><p id="integration-file" class="hint"></p></div><ul id="integration-steps" aria-label="Integration summary"></ul><details class="review-paths"><summary>Changed files</summary><ul id="integration-files" aria-label="Proposed file changes"></ul></details><section id="inline-review" aria-label="Inline file review" hidden><div class="review-file-row"><label for="review-file-select" class="hint">Review a file</label><select id="review-file-select" aria-label="Select proposed file"></select><p id="review-file-meta"></p></div><pre id="review-code" tabindex="0" aria-label="Proposed file content"></pre><p id="review-truncated" hidden>Excerpt only. Use Review code for the complete changes.</p></section><button type="button" id="integration-graph" class="review-graph" data-action="integrationGraph" hidden>${icon("graph")} Open native graph</button><div class="quick-actions review-actions"><button type="button" id="integration-open" data-action="integrationReview">Review code</button><button type="button" id="integration-apply" class="primary" data-action="integrationApply">Apply</button><button type="button" id="integration-discard" data-action="integrationDiscard">Discard</button></div><p class="hint review-foot">Review changes before applying. No files are changed until Apply.</p></section><section id="integration-receipt" class="target-panel" aria-label="Applied integration receipt" hidden><p class="hint" id="integration-receipt-text"></p><button type="button" id="integration-rollback" data-action="integrationRollback">Roll back last applied integration</button><p class="hint">Restores reviewed originals and removes generated files only if unchanged since apply.</p></section><details id="context-evidence"><summary>${icon("layers")}<span>Prompt context evidence</span>${icon("right")}</summary><div class="target-panel"><button type="button" id="inspect-context">Inspect relevant files</button><p id="evidence-status" class="hint" role="status">Local analysis only. No AI request.</p><div id="evidence-files"></div></div></details><p id="shortcut" class="hint">Send shares your prompt, workflow, selected project context (relevant exported declarations and paths), system instructions and recent requirements with the chosen provider. Review for secrets. Changes save locally after validation. Ctrl / Cmd + Enter to send.</p></form></section>
<div class="execution-summary" aria-label="Execution configuration"><span id="run-mode" class="hint">Local execution</span><span id="n8n-status" class="hint">Not connected</span></div><details class="target-disclosure"><summary>${icon("layers")} Project context <span id="context-brief" class="hint"></span></summary><section class="target-panel" aria-label="Repository context"><div class="target-heading"><h2>${icon("layers")} Project context</h2><button id="target-detect" class="icon-button" type="button" title="Refresh repository detection" aria-label="Refresh repository detection">${icon("refresh")}</button></div>
<label class="target-field">Selection mode<select id="target-mode" disabled><option value="auto">Detect from repository</option><option value="manual">Manual selection</option></select></label>
<label class="target-field">Preferred language<select id="target-language" disabled><option value="auto">Auto-detect</option><option value="typescript">TypeScript</option><option value="javascript">JavaScript</option></select></label>
<label class="target-field">Native adapter<select id="target-adapter" disabled><option value="auto">Auto-select if unambiguous</option><option value="none">Core library only</option><option value="express">Express</option><option value="fastify">Fastify</option><option value="next">Next.js route handler</option><option value="hono">Hono</option><option value="react">React hook</option><option value="vue">Vue composable</option><option value="svelte">Svelte controller</option></select></label>
<p class="hint" id="target-summary">Loading project context...</p><p id="index-status" class="hint">Indexing repository...</p><details id="detected-architecture"><summary>Detected architecture</summary><div id="pattern-list" class="target-pills"></div></details><div class="target-pills" id="target-pills" aria-label="Technology selectors"></div>
<details id="all-technologies"><summary>All technologies</summary><div class="target-pills" id="target-catalog"></div></details>
<details id="system-instructions"><summary>${icon("gear")} System prompt</summary><p class="hint">Optional instructions for every AI role. A8N validation and output constraints remain enforced. Do not include secrets.</p><textarea id="system-prompt" maxlength="12000" aria-label="Custom system prompt" placeholder="Use project naming conventions, strict types, and explicit validation." disabled></textarea></details>
<div class="target-actions"><button id="target-reset" type="button" disabled>Reset</button><button id="target-save" class="primary" type="button" disabled>${icon("check")} Save</button></div><p id="target-status" class="hint" role="status"></p></section></details>

<section id="advanced-tools" class="advanced-tools" aria-labelledby="advanced-tools-heading"><h2 id="advanced-tools-heading" class="advanced-tools-heading">${icon("gear")} More actions</h2><div class="tools"><div class="tool-filter">${icon("search")}<input id="tool-search" type="search" aria-label="Filter workspace tools" placeholder="Find a tool"></div>${tools}<p id="no-tools" class="hint" role="status" hidden>No matching tools.</p></div></section></main><script nonce="${nonce}">
const api=acquireVsCodeApi(),byId=id=>document.getElementById(id),prompt=byId('prompt'),roles=byId('roles'),form=byId('compose');
const stored=api.getState()||{};prompt.value=typeof stored.prompt==='string'?stored.prompt:'';if(['generate','team','team10','integrate'].includes(stored.roles))roles.value=stored.roles;
let question=null,answerPending=false,returnFocus=null;
const questionPanel=byId('inline-question'),questionInput=byId('inline-value'),questionForm=byId('inline-form');
function clearQuestion(){questionInput.value='';questionInput.type='text';byId('inline-choices').replaceChildren();byId('inline-error').textContent='';questionPanel.hidden=true;question=null;answerPending=false;}
function answer(value,cancel=false,id=question?.id){
 if(!question||id!==question.id||answerPending)return;
 answerPending=true;if(question.kind==='secret'||cancel)questionInput.value='';byId('inline-submit').disabled=true;byId('inline-cancel').disabled=true;
 if(typeof document.createElement==='function')for(const button of byId('inline-choices').querySelectorAll('button'))button.disabled=true;
 api.postMessage(cancel?{action:'inlineCancel',id:question.id}:{action:'inlineAnswer',id:question.id,value});
}
questionForm.addEventListener('submit',event=>{event.preventDefault();answer(questionInput.value);});
byId('inline-cancel').addEventListener('click',()=>answer(undefined,true));
questionPanel.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();answer(undefined,true);}});
function showQuestion(m){
 if(question?.id===m.id)return;
 if(!question)returnFocus=document.activeElement;
 clearQuestion();question=m;questionPanel.hidden=false;byId('inline-title').textContent=m.title;byId('inline-description').textContent=m.prompt||'';
 byId('inline-cancel').disabled=false;byId('inline-submit').disabled=false;
 questionForm.hidden=m.kind==='choice';byId('inline-choices').hidden=m.kind!=='choice';
 if(m.kind==='choice'){
  if(typeof document.createElement==='function'){
   byId('inline-choices').replaceChildren(...m.choices.map(choice=>{const button=document.createElement('button');button.type='button';button.dataset.choiceId=choice.id;const label=document.createElement('strong');label.textContent=choice.label;button.append(label);if(choice.description){const text=document.createElement('span');text.className='hint';text.textContent=choice.description;button.append(text);}button.addEventListener('click',()=>answer(choice.id,false,m.id));return button;}));
  }
  byId('inline-title').focus?.();
 }else{
  byId('inline-label').textContent=m.prompt||'Value';questionInput.type=m.kind==='secret'?'password':'text';questionInput.value=m.kind==='secret'?'':m.initial||'';questionInput.placeholder=m.placeholder||'';questionInput.maxLength=m.maxLength;questionInput.focus?.();
 }
}
let targetData=null,targetDirty=false,targetPending=false;
const mode=byId('target-mode'),language=byId('target-language'),adapter=byId('target-adapter'),systemPrompt=byId('system-prompt');
let selectedTech=new Set();
function targetConfig(){return {mode:mode.value,language:language.value,adapter:adapter.value,technologies:[...selectedTech],systemPrompt:systemPrompt.value};}
function targetChanged(){targetDirty=true;byId('target-status').textContent='Unsaved context changes. Save before sending a prompt.';renderPills();sync();}
function renderPills(){if(!targetData)return;const detected=new Set(targetData.detected.technologies);const active=mode.value==='auto'?detected:selectedTech;byId('context-brief').textContent=active.size?active.size+' detected/selected':'';
  const make=tech=>{const b=document.createElement('button');b.type='button';b.textContent=tech.label;b.dataset.detected=String(detected.has(tech.id));b.setAttribute('aria-pressed',String(active.has(tech.id)));b.disabled=busy||targetPending;b.addEventListener('click',()=>{if(busy||targetPending)return;if(mode.value==='auto'){selectedTech=new Set(detected);mode.value='manual';}if(selectedTech.has(tech.id))selectedTech.delete(tech.id);else selectedTech.add(tech.id);targetChanged();});return b;};
  byId('target-pills').replaceChildren(...targetData.catalog.filter(t=>active.has(t.id)).map(make));
  byId('target-catalog').replaceChildren(...targetData.catalog.map(make));
  byId('target-summary').textContent=(active.size?active.size+' technologies selected':'No known technologies selected')+' · '+(language.value==='auto'?((mode.value==='auto'?targetData.detected.language:active.has('typescript')?'typescript':active.has('javascript')?'javascript':null)||'language not detected'):language.value)+(targetData.detected.limited?' · scan limited':'');
}
function syncTarget(){const disabled=busy||targetPending;for(const id of ['target-mode','target-language','target-adapter','system-prompt','target-reset'])byId(id).disabled=disabled||!targetData;byId('target-detect').disabled=disabled||targetDirty;byId('target-save').disabled=disabled||!targetData||!targetDirty;document.querySelectorAll('.target-pills button').forEach(b=>b.disabled=disabled);}
function loadTarget(data){targetData=data;targetPending=false;targetDirty=false;mode.value=data.config.mode;language.value=data.config.language;adapter.value=data.config.adapter;systemPrompt.value=data.config.systemPrompt;selectedTech=new Set(data.config.technologies);renderPills();byId('target-status').textContent='Context ready. '+(data.effective.adapter?'Generated adapter: '+data.effective.adapter+'. ':'Core library output. ')+'Relevant declaration and architecture metadata is shared.';const idx=data.index;byId('index-status').textContent=idx?idx.files+' files · '+idx.symbols+' symbols · '+idx.dependencies+' dependencies · '+idx.reused+' reused'+(idx.limited?' · limited scan':''):'Index unavailable';byId('pattern-list').replaceChildren(...(idx?.patterns??[]).slice(0,80).map(p=>{const span=document.createElement('span');span.textContent=p;return span;}));sync();}
mode.addEventListener('change',()=>{if(mode.value==='manual'&&targetData)selectedTech=new Set(targetData.detected.technologies);targetChanged();});language.addEventListener('change',targetChanged);adapter.addEventListener('change',targetChanged);systemPrompt.addEventListener('input',()=>{targetDirty=true;byId('target-status').textContent='Unsaved system prompt. Save before sending.';sync();});
byId('target-reset').addEventListener('click',()=>{mode.value='auto';language.value='auto';adapter.value='auto';selectedTech.clear();systemPrompt.value='';targetChanged();});
byId('target-detect').addEventListener('click',()=>{if(busy||targetPending||targetDirty)return;targetPending=true;sync();api.postMessage({action:'targetLoad'});});
byId('target-save').addEventListener('click',()=>{if(busy||targetPending||!targetDirty)return;targetPending=true;sync();api.postMessage({action:'targetSave',target:targetConfig()});});
let canCancel=false,activeRunId=null,cancelRequestedId=null,lastEvents='';
byId('cancel-run').addEventListener('click',()=>{if(canCancel){cancelRequestedId=activeRunId;canCancel=false;byId('cancel-run').disabled=true;api.postMessage({action:'cancelRun',runId:activeRunId});}});
function showActivity(m){const running=Boolean(m.running);byId('composer').dataset.running=String(running);activeRunId=Number.isSafeInteger(m.runId)?m.runId:null;canCancel=running&&Boolean(m.canCancel)&&activeRunId!==null&&activeRunId!==cancelRequestedId;const events=Array.isArray(m.events)?m.events:[];const panel=byId('activity');panel.hidden=!running&&!events.length&&!m.progress;panel.dataset.running=String(running);byId('activity-title').textContent=running?'Working…':m.error?'Run failed':m.cancelled?'Run cancelled':m.nativePreview?.kind==='partial-native'?'Partial integration ready':'Activity';byId('elapsed').textContent=Number.isFinite(m.elapsed)?Math.floor(m.elapsed/60)+'m '+m.elapsed%60+'s':'';byId('cancel-run').hidden=!running;byId('cancel-run').disabled=!canCancel;
const log=byId('activity-log'),signature=JSON.stringify(events);if(signature!==lastEvents&&typeof document.createElement==='function'){const bottom=log.scrollHeight-log.scrollTop-log.clientHeight<32;log.replaceChildren(...events.map(event=>{const li=document.createElement('li');li.textContent=event;return li;}));if(bottom)log.scrollTop=log.scrollHeight;lastEvents=signature;}}
let busy=false,pendingIntegration=null,lastApplied=null,evidenceRequest=0,evidencePending=false,hasWorkflow=false;function save(){api.setState({prompt:prompt.value,roles:roles.value});}
let reviewSignature='',reviewFiles=[];
function showReviewFile(){
 const index=Number(byId('review-file-select').value),file=reviewFiles[index];
 const code=byId('review-code'),meta=byId('review-file-meta');
 if(!file){code.textContent='';meta.textContent='';byId('review-truncated').hidden=true;return;}
 byId('review-file-select').title=file.path;
 meta.textContent=(file.status==='modified'?'Modified':'New')+' · '+(file.format==='diff'?'Diff':'Proposed source')+(Number.isInteger(file.added)?' · +'+file.added+' / −'+file.removed:'');
 byId('review-truncated').hidden=!file.truncated;
 if(typeof document.createElement==='function'){
  let hunk=false;
  code.replaceChildren(...String(file.excerpt??'').split('\\n').map(line=>{
   const span=document.createElement('span');span.className='review-line';
   if(file.format==='diff'&&line.startsWith('@@')){hunk=true;span.dataset.kind='hunk';}
   else if(file.format==='diff'&&hunk&&line.startsWith('+'))span.dataset.kind='added';
   else if(file.format==='diff'&&hunk&&line.startsWith('-'))span.dataset.kind='removed';
   span.textContent=line||' ';return span;
  }));
 }else code.textContent=file.excerpt??'';
 code.scrollTop=0;code.scrollLeft=0;
}
function renderInlineReview(review){
 const files=Array.isArray(review?.entries)?review.entries:[];
 byId('inline-review').hidden=!files.length;
 const signature=JSON.stringify(review??null);
 if(signature===reviewSignature)return;
 reviewSignature=signature;reviewFiles=files;
 const known=files.every(f=>Number.isInteger(f.added)&&Number.isInteger(f.removed));
 byId('review-totals').textContent=files.length+' file'+(files.length===1?'':'s')+(known&&files.length?' · +'+files.reduce((n,f)=>n+f.added,0)+' / −'+files.reduce((n,f)=>n+f.removed,0):'');
 const select=byId('review-file-select');
 if(typeof document.createElement==='function')select.replaceChildren(...files.map((f,i)=>{
  const option=document.createElement('option');option.value=String(i);option.textContent=files.filter(other=>other.path.split('/').pop()===f.path.split('/').pop()).length>1?f.path:f.path.split('/').pop();option.title=f.path;return option;
 }));
 select.value=files.length?'0':'';
 showReviewFile();
}
byId('review-file-select').addEventListener('change',showReviewFile);
function sync(){const hint=busy?'Working on the current action…':targetPending?'Loading project context…':targetDirty?'Save project context before sending.':roles.value==='integrate'?'Reuse existing services and types. Nothing is written until you review and apply.':!hasWorkflow?'Create or select a workflow first. Native integration is also available.':roles.value==='team'||roles.value==='team10'?'Multiple AI review roles may take longer and cost more for standalone workflows. Project integrations use the native planner and deterministic verification.':'Create or edit a workflow, then try it with sample data.';byId('composer-hint').textContent=hint;byId('composer-hint').hidden=Boolean(pendingIntegration)&&!busy;byId('send').disabled=busy||targetPending||targetDirty||!prompt.value.trim();syncTarget();roles.disabled=busy;byId('review-file-select').disabled=busy||!reviewFiles.length;document.querySelectorAll('[data-action]').forEach(b=>b.disabled=busy||(['run','canvas'].includes(b.dataset.action)&&!hasWorkflow));byId('integration-apply').disabled=busy||!pendingIntegration?.passed||pendingIntegration?.canApply===false;byId('integration-graph').hidden=!pendingIntegration?.hasGraph||pendingIntegration?.kind==='persistence-scaffold';byId('integration-rollback').disabled=busy||!lastApplied;byId('inspect-context').disabled=busy||evidencePending||!prompt.value.trim();}
function resetEvidence(){evidenceRequest++;evidencePending=false;byId('evidence-files').replaceChildren();byId('evidence-status').textContent='Inspect the current prompt locally. No AI request.';}
byId('inspect-context').addEventListener('click',()=>{if(busy||evidencePending||!prompt.value.trim())return;evidencePending=true;byId('evidence-files').replaceChildren();byId('evidence-status').textContent='Ranking repository declarations and dependencies…';api.postMessage({action:'inspectContext',prompt:prompt.value,requestId:++evidenceRequest});sync();});
prompt.addEventListener('input',()=>{resetEvidence();save();sync();});roles.addEventListener('change',()=>{save();sync();});
form.addEventListener('submit',e=>{e.preventDefault();if(busy||targetPending||targetDirty||!prompt.value.trim())return;api.postMessage({action:roles.value,prompt:prompt.value});});
prompt.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.isComposing){e.preventDefault();form.requestSubmit();}});
document.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('click',()=>{if(!busy)api.postMessage({action:b.dataset.action});}));
const search=byId('tool-search');let openGroups=null;
search.addEventListener('input',()=>{const query=search.value.trim().toLowerCase();const groups=[...document.querySelectorAll('.tools details')];if(query&&!openGroups)openGroups=groups.map(g=>g.open);let count=0;groups.forEach((g,i)=>{const groupMatch=g.querySelector('summary').textContent.toLowerCase().includes(query);let matches=0;g.querySelectorAll('button').forEach(b=>{const show=groupMatch||b.textContent.toLowerCase().includes(query);b.hidden=!show;if(show)matches++;});g.hidden=matches===0;if(matches)count++;if(query)g.open=matches>0;else if(openGroups)g.open=openGroups[i];});if(!query)openGroups=null;byId('no-tools').hidden=count>0||!query;});
window.addEventListener('message',e=>{const m=e.data;if(m.type==='inlineQuestion'){showQuestion(m);return;}if(m.type==='inlineClose'){if(question?.id===m.id){clearQuestion();returnFocus?.focus?.();returnFocus=null;}return;}if(m.type==='inlineError'){if(question?.id===m.id){answerPending=false;byId('inline-error').textContent=m.message;byId('inline-submit').disabled=false;byId('inline-cancel').disabled=false;if(typeof document.createElement==='function')for(const b of byId('inline-choices').querySelectorAll('button'))b.disabled=false;(question.kind==='choice'?byId('inline-title'):questionInput).focus?.();}return;}if(m.type==='contextEvidence'||m.type==='contextEvidenceError'){if(m.requestId!==evidenceRequest)return;evidencePending=false;if(m.type==='contextEvidenceError'){byId('evidence-status').textContent=m.message;sync();return;}const data=m.evidence,items=Array.isArray(data.items)?data.items:[];byId('evidence-status').textContent=items.length?items.length+' relevant files · '+(data.bytes??0)+' context bytes · local only':'No matching declarations. Try naming a service, store, type or feature.';if(typeof document.createElement==='function'){byId('evidence-files').replaceChildren(...items.map(file=>{const card=document.createElement('div');card.className='evidence-file';const title=document.createElement('strong');title.textContent=file.path;const reason=document.createElement('p');reason.textContent=file.reason==='dependency'?'Related dependency':'Intent match';const symbols=document.createElement('p');symbols.textContent=(file.symbols??[]).map(s=>s.name+(s.methods?.length?' ('+s.methods.map(m=>m.name).join(', ')+')':'')).join(' · ')||'Architecture or path evidence';card.append(title,reason,symbols);return card;}));}sync();return;}if(m.type==='target'){loadTarget(m.target);return;}if(m.type==='targetError'){targetPending=false;byId('target-status').textContent=m.message;sync();return;}if(m.type==='state'){busy=Boolean(m.busy);hasWorkflow=m.selected===true;pendingIntegration=m.nativePreview??null;renderInlineReview(pendingIntegration?.inlineReview);lastApplied=m.lastApplied??null;byId('integration-receipt').hidden=!lastApplied;byId('integration-receipt-text').textContent=lastApplied?lastApplied.count+' files applied · backup available':'';byId('integration-review').hidden=!pendingIntegration;byId('integration-file').textContent=pendingIntegration?.file??'';byId('integration-file').hidden=Boolean(pendingIntegration?.files?.length);byId('integration-apply').textContent=pendingIntegration?.kind==='partial-native'?'Connect missing contracts':pendingIntegration?.kind==='persistence-scaffold'?'Install local scaffold':'Apply';byId('integration-verification').textContent=pendingIntegration?(pendingIntegration.kind==='partial-native'?'! Incomplete · connection required':pendingIntegration.passed?'Typecheck passed':pendingIntegration.diagnostics+' diagnostics'):'';if(typeof document.createElement==='function'){byId('integration-files').replaceChildren(...(pendingIntegration?.files??[]).map(file=>{const li=document.createElement('li');li.textContent=(file.status==='modified'?'Modified · ':'New · ')+file.path;return li;}));byId('integration-steps').replaceChildren(...(pendingIntegration?.steps??[]).map(step=>{const item=document.createElement('li');item.textContent=step;return item;}));}byId('workflow').textContent=m.workflow;byId('workflow').title=m.workflow;byId('getting-started').hidden=hasWorkflow;byId('current-workflow').hidden=!hasWorkflow;byId('n8n-status').textContent=m.n8nLabel||'Not connected';byId('model-label').textContent=m.modelLabel||'Model setup';byId('model-label').title=m.modelLabel||'Configure AI and execution';byId('run-mode').textContent=m.executionMode==='remote'?'Linked n8n execution':'Local execution';byId('workflow-hint').textContent=m.executionMode==='remote'?'Linked n8n · review input and confirm before running.':'Local execution · review input before running.';byId('progress').textContent=m.progress||'';showActivity(m);byId('error').textContent=m.error||'';const recovery=byId('recovery-hint');const error=String(m.error||'');recovery.hidden=!error;recovery.textContent=!error?'':/n8n API key/i.test(error)?'Reconnect the n8n sandbox in Setup.':/(?:^|[^0-9])(?:401|403)(?:[^0-9]|$)|API credentials/i.test(error)?'Check the provider credentials in Setup. Your prompt is retained.':/(?:^|[^0-9])429(?:[^0-9]|$)|rate limit or quota/i.test(error)?'The provider is rate limiting requests. Retry after its cooldown.':error.includes('E2203')?'Choose a higher-output model in Setup if the automatic retry could not complete. Your prompt is retained.':/timeout|timed out/i.test(error)?'Check the connection or retry with a smaller request.':error.includes('Node.js 22+')?'Install Node.js 22+ using Get Node.js, then restart VS Code.':'Review the error above, correct the input or configuration, then retry.';byId('result').textContent=m.result||'';sync();}if(m.type==='sent'&&prompt.value===m.prompt){prompt.value='';resetEvidence();save();sync();}});
sync();api.postMessage({action:'ready'});
</script></body></html>`;
}
module.exports={renderSidebar};
