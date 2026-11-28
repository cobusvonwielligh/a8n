const { randomBytes } = require('node:crypto');
const { themeCss,mark,icon } = require('./studio-ui.cjs');
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function renderPreview(graph) {
  const nonce = randomBytes(16).toString('hex');
  const nodes = graph.nodes;
  const minX = Math.min(0,...nodes.map(n=>n.position[0])) - 70;
  const minY = Math.min(0,...nodes.map(n=>n.position[1])) - 70;
  const width = Math.max(600, Math.max(0,...nodes.map(n=>n.position[0])) - minX + 250);
  const height = Math.max(320, Math.max(0,...nodes.map(n=>n.position[1])) - minY + 140);
  const names = new Map(nodes.map(n=>[n.name,n]));
  const links = graph.edges.map(edge=>{
    const a=names.get(edge.source), b=names.get(edge.target);if(!a||!b)return '';
    const [x,y]=a.position,[tx,ty]=b.position;
    return `<path class="link" d="M ${x+164} ${y+30} C ${x+204} ${y+30}, ${tx-40} ${ty+30}, ${tx} ${ty+30}"/><circle class="port" cx="${tx}" cy="${ty+30}" r="3"/>`;
  }).join('');
  const boxes = nodes.map(n=>{const [x,y]=n.position;return `<g transform="translate(${x},${y})"${n.disabled?' opacity=".5"':''}><title>${esc(n.name)} / ${esc(n.type)}</title><rect class="node" width="164" height="60" rx="8"/><text class="name" x="10" y="23">${esc(n.name.length>23?n.name.slice(0,20)+'…':n.name)}</text><text class="type" x="10" y="42">${esc(n.type.split('.').pop().slice(0,23))} · v${esc(n.version??'?')}</text><circle class="port" cx="164" cy="30" r="3"/></g>`;}).join('');
  const status=graph.compilable?'Supported compiler subset':'Not compilable: '+(graph.diagnostic?.message??'unsupported draft');
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';"><style nonce="${nonce}">${themeCss}body{font:var(--vscode-font-size) var(--vscode-font-family);color:var(--vscode-foreground);margin:0;padding:18px}header{display:flex;justify-content:space-between;align-items:center;gap:12px}h1{font-size:18px;margin:0;overflow-wrap:anywhere}.heading{display:flex;align-items:center;gap:8px;min-width:0}.brand-mark{width:30px;height:30px;color:var(--a8n-accent);flex:none}.heading small{font-size:10px;letter-spacing:.08em;color:var(--a8n-muted)}.ui-icon{width:15px;height:15px;flex:none}header button{display:flex;gap:5px;align-items:center;flex:none}p{color:var(--vscode-descriptionForeground)}.summary{border:1px solid var(--a8n-border);border-radius:8px;padding:9px 10px;font-size:12px}button{border:1px solid var(--vscode-panel-border,#555);border-radius:7px;background:var(--vscode-button-background);color:var(--vscode-button-foreground);padding:8px 14px;cursor:pointer}.canvas{overflow:auto;border-radius:11px;border:1px solid var(--vscode-panel-border,#555);background-image:radial-gradient(var(--vscode-panel-border,#555) 1px,transparent 1px);background-size:20px 20px;background:var(--vscode-editor-background);min-height:300px;max-height:72vh}.node{fill:var(--vscode-sideBar-background);stroke:var(--vscode-input-border,#888);stroke-width:1.5}.link{fill:none;stroke:var(--vscode-descriptionForeground);stroke-width:1.5}.port{fill:#f48b6b}.name{fill:var(--vscode-foreground);font-size:12px;font-weight:600}.type{fill:var(--vscode-descriptionForeground);font-size:10px}</style></head><body><header><div class="heading">${mark}<div><small>WORKFLOW PREVIEW</small><h1>${esc(graph.name)}</h1></div></div><button id="open">${icon('external')} Edit in n8n</button></header><p class="summary">${esc(status)} · ${nodes.length} nodes · ${graph.edges.length} connections</p><div class="canvas"><svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${minX} ${minY} ${width} ${height}">${links}${boxes}</svg></div><p>Read-only preview of the local draft. Save changes in the full n8n editor, then pull to update this view.</p><script nonce="${nonce}">const api=acquireVsCodeApi();document.getElementById('open').onclick=()=>api.postMessage({action:'open'});</script></body></html>`;
}
module.exports={renderPreview};
