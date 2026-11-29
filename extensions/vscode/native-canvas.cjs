const { randomBytes } = require('node:crypto');

// Metadata (paths, declared services and target) is owned by the host, not by the webview.
function editedGraph(original, draft) {
  if (!draft || draft.version !== 1 || !Array.isArray(draft.nodes) || !Array.isArray(draft.edges) ||
      draft.nodes.length > 200 || draft.edges.length > 600) throw new Error('Invalid native graph edit.');
  const result = {version:1,meta:structuredClone(original.meta),nodes:draft.nodes,edges:draft.edges};
  if (JSON.stringify(result).length > 350000) throw new Error('Native graph edit is too large.');
  return result;
}

// Shared by the webview and regression tests. Edits replace one data port atomically.
function setPort(graph,id,port,value) {
  const node=graph.nodes.find(n=>n.id===id);
  if(!node)throw new Error('Node no longer exists.');
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Use a literal or a reference object.');
  const literal=Object.hasOwn(value,'literal');
  if(literal?Object.keys(value).length!==1||!['string','boolean','number'].includes(typeof value.literal)||(typeof value.literal==='number'&&!Number.isFinite(value.literal)):Object.keys(value).length!==2||typeof value.ref!=='string'||!graph.nodes.some(n=>n.id===value.ref)||!Array.isArray(value.path)||!value.path.every(p=>typeof p==='string'))throw new Error('Expected {"literal": value} or {"ref":"nodeId","path":["property"]}.');
  node.literals=(node.literals??[]).filter(l=>l.port!==port);
  graph.edges=graph.edges.filter(e=>e.to!==id||e.port!==port);
  if(literal)node.literals.push({port,value:value.literal});
  else graph.edges.push({from:value.ref,to:id,port,path:value.path});
}
function moveStep(graph,id,delta) {
  if(delta!==1&&delta!==-1)return false;
  const next=new Map(graph.edges.filter(e=>e.port==='next').map(e=>[e.from,e.to]));
  const order=[],seen=new Set(['input']);
  for(let at=next.get('input');at&&at!=='return';at=next.get(at)){
    if(seen.has(at))return false;seen.add(at);order.push(at);
  }
  const i=order.indexOf(id),j=i+delta;
  if(i<0||j<0||j>=order.length)return false;
  [order[i],order[j]]=[order[j],order[i]];
  const chain=['input',...order,'return'];
  graph.edges=graph.edges.filter(e=>e.port!=='next').concat(chain.slice(1).map((to,k)=>({from:chain[k],to,port:'next'})));
  return true;
}

function client(){
  const api=acquireVsCodeApi(), el=id=>document.getElementById(id), ns='http://www.w3.org/2000/svg';
  let graph,selected='input',busy=false,dirty=false;
  function message(text,error=false){el('status').textContent=text;el('status').classList.toggle('error',error);}
  function mark(){dirty=true;message('Unverified graph edits. Validate before reviewing generated code.');}
  function controls(){el('validate').disabled=busy||!graph||!dirty;el('inspector').disabled=busy||!graph;}
  function svg(tag,attrs,text){const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;return e;}
  function draw(){
    const surface=el('native-graph');surface.replaceChildren();
    const positions=new Map(graph.nodes.map((n,i)=>[n.id,[36+(i%3)*260,36+Math.floor(i/3)*160]]));
    const height=Math.max(320,Math.ceil(graph.nodes.length/3)*160+36);
    surface.setAttribute('viewBox','0 0 820 '+height);surface.style.minHeight=height+'px';
    for(const [i,e] of graph.edges.entries()){
      const a=positions.get(e.from),b=positions.get(e.to);if(!a||!b)continue;
      const control=['next','then','else'].includes(e.port),offset=(i%5)*6;
      const x1=a[0]+100,y1=a[1]+70,x2=b[0]+100,y2=b[1],mid=(y1+y2)/2+offset;
      const d='M '+x1+' '+y1+' C '+x1+' '+mid+', '+x2+' '+mid+', '+x2+' '+y2;
      const edge=svg('path',{d,class:control?'control':'data','marker-end':'url(#arrow)'});
      edge.append(svg('title',{},e.from+' → '+e.to+' · '+e.port+(e.path?.length?' · '+e.path.join('.') :'')));surface.append(edge);
    }
    const defs=svg('defs',{}),marker=svg('marker',{id:'arrow',markerWidth:7,markerHeight:7,refX:6,refY:3,orient:'auto'});marker.append(svg('path',{d:'M0 0 L6 3 L0 6 Z',fill:'currentColor'}));defs.append(marker);surface.prepend(defs);
    for(const n of graph.nodes){
      const [x,y]=positions.get(n.id),label=n.kind==='call'?n.service+'.'+n.method:n.kind==='guard'?n.op:n.label;
      const group=svg('g',{transform:'translate('+x+' '+y+')',class:'node '+n.kind+(selected===n.id?' selected':''),tabindex:0,role:'button','aria-label':n.id+' '+label});
      group.append(svg('title',{},n.id+' · '+label+(n.typeText?' · '+n.typeText:'')),svg('rect',{width:200,height:70,rx:8}),svg('text',{x:12,y:20,class:'kind'},n.kind.toUpperCase()+' · '+n.id.slice(0,19)),svg('text',{x:12,y:41},String(label??n.id).slice(0,27)),svg('text',{x:12,y:59,class:'type'},String(n.typeText??'').slice(0,28)));
      const pick=()=>{if(busy)return;selected=n.id;draw();inspect();};
      group.addEventListener('click',pick);group.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pick();}});surface.append(group);
    }
  }
  function inspect(){
    const panel=el('fields');panel.replaceChildren();const n=graph.nodes.find(n=>n.id===selected);if(!n)return;
    el('node-title').textContent=n.id+' · '+n.kind;
    function field(label,initial,options,onChange){
      const wrap=document.createElement('label');wrap.textContent=label;
      const input=document.createElement(options?'select':'input');
      if(options)for(const option of options){const o=document.createElement('option');o.value=option;o.textContent=option;input.append(o);}
      input.value=initial;let lastValid=initial;input.addEventListener('change',()=>{try{onChange(input.value);lastValid=input.value;mark();draw();controls();}catch(error){input.value=lastValid;message(error.message,true);}});wrap.append(input);panel.append(wrap);
    }
    if(n.kind==='call'){
      field('Service',n.service,graph.meta.services.map(s=>s.name),v=>{n.service=v;});
      field('Method',n.method,null,v=>{n.method=v;});
    }
    if(n.kind==='guard')field('Operator',n.op,['truthy','falsy','===','!==','<','<=','>','>='],v=>{
      n.op=v;if(['truthy','falsy'].includes(v)){n.literals=(n.literals??[]).filter(l=>l.port!=='right');graph.edges=graph.edges.filter(e=>e.to!==n.id||e.port!=='right');}else if(!(n.literals??[]).some(l=>l.port==='right')&&!graph.edges.some(e=>e.to===n.id&&e.port==='right'))setPort(graph,n.id,'right',{literal:0});inspect();
    });
    const ports=n.kind==='call'?Array.from({length:n.arity},(_,i)=>'arg:'+i):n.kind==='guard'?['left',...(['truthy','falsy'].includes(n.op)?[]:['right'])]:n.kind==='return'?['value']:[];
    for(const port of ports){
      const literal=(n.literals??[]).find(l=>l.port===port),edge=graph.edges.find(e=>e.to===n.id&&e.port===port);
      const value=literal?{literal:literal.value}:edge?{ref:edge.from,path:edge.path??[]}:null;
      field(port,JSON.stringify(value),null,v=>setPort(graph,n.id,port,JSON.parse(v)));
    }
    if(n.kind==='call'||n.kind==='guard'){
      const row=document.createElement('div');row.className='actions';
      for(const [label,delta] of [['Move earlier',-1],['Move later',1]]){
        const b=document.createElement('button');b.textContent=label;b.type='button';b.onclick=()=>{if(moveStep(graph,n.id,delta)){mark();draw();inspect();controls();}else message('This node cannot move in that direction.');};row.append(b);
      }
      panel.append(row);
    }
    const select=el('nodes');select.replaceChildren(...graph.nodes.map(n=>{const o=document.createElement('option');o.value=n.id;o.textContent=n.id;o.selected=n.id===selected;return o;}));
  }
  el('nodes').onchange=()=>{selected=el('nodes').value;draw();inspect();};
  el('validate').onclick=()=>{if(!dirty||busy)return;busy=true;controls();message('Validating graph and typechecking project…');api.postMessage({action:'preview',graph});};
  window.addEventListener('message',e=>{
    const m=e.data;if(!m)return;
    if(m.type==='graph'){graph=m.graph;busy=false;dirty=false;if(!graph.nodes.some(n=>n.id===selected))selected='input';el('title').textContent=graph.meta.name;draw();inspect();message(m.verified?'Verified. Review generated patches in the A8N sidebar before applying.':'Preview loaded. Select a node to edit its bindings.');}
    else if(m.type==='invalid'){busy=false;message('Graph rejected: '+JSON.stringify(m.diagnostics?.length?m.diagnostics:m.verification?.errors??[]),true);}
    else if(m.type==='error'){busy=false;message(m.message,true);}
    controls();
  });
  controls();api.postMessage({action:'ready'});
}
function renderNativeCanvas(){
  const nonce=randomBytes(18).toString('base64');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'nonce-'+nonce+'\'"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+
    'body{font-family:var(--vscode-font-family);color:var(--vscode-foreground);background:var(--vscode-editor-background);padding:16px}header,.actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}header h1{flex:1;font-size:20px}main{display:grid;grid-template-columns:minmax(0,2fr) minmax(220px,1fr);gap:14px}section,fieldset{border:1px solid var(--vscode-panel-border);min-width:0;padding:12px}section{overflow:auto;background-image:radial-gradient(var(--vscode-panel-border) 1px,transparent 1px);background-size:20px 20px}svg{width:100%;min-width:640px;display:block}.node{cursor:pointer}.node rect{fill:var(--vscode-sideBar-background);stroke:var(--vscode-charts-blue);stroke-width:1.4}.node.guard rect{stroke:var(--vscode-charts-yellow)}.node.input rect,.node.return rect{stroke:var(--vscode-charts-green)}.node.selected rect,.node:focus rect{stroke:var(--vscode-focusBorder);stroke-width:3}.node text{fill:var(--vscode-foreground);font-size:13px}.node .kind,.node .type{font-size:10px;fill:var(--vscode-descriptionForeground)}.control,.data{fill:none;stroke:var(--vscode-charts-green);stroke-width:1.5}.data{stroke:var(--vscode-charts-blue);stroke-dasharray:5 4}label{display:block;margin:10px 0}input,select{box-sizing:border-box;width:100%;display:block;margin-top:4px;padding:6px;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border)}button{padding:8px;color:var(--vscode-button-foreground);background:var(--vscode-button-background);border:0;cursor:pointer}button:disabled{opacity:.5;cursor:default}.error{color:var(--vscode-errorForeground)}#status{overflow-wrap:anywhere} @media(max-width:650px){main{grid-template-columns:1fr}}'+
    '</style></head><body><header><div><small>A8N · NATIVE INTEGRATION</small><h1 id="title">Workflow graph</h1></div><button id="validate" disabled>Validate edited graph</button></header><p>Solid: control flow · Dashed: data binding. This editor does not write project files.</p><main><section aria-label="Native workflow graph"><svg id="native-graph" role="group" aria-label="Native workflow graph"></svg></section><fieldset id="inspector"><legend>Node inspector</legend><label>Node<select id="nodes"></select></label><h3 id="node-title"></h3><div id="fields"></div><p>Data ports use JSON: {"literal":42} or {"ref":"input","path":["id"]}. Changes require validation and explicit patch review.</p></fieldset></main><p id="status" role="status" aria-live="polite">Loading graph…</p><script nonce="'+nonce+'">'+setPort.toString()+'\n'+moveStep.toString()+'\n('+client.toString()+')();</script></body></html>';
}
module.exports={renderNativeCanvas,editedGraph,setPort,moveStep};
