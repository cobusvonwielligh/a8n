const { randomBytes } = require('node:crypto');
const {inspectorBounds,inspectorWidth,bindInspectorResize,bindMiddlePan}=require('./canvas.cjs');

// Metadata (paths, declared services and target) is owned by the host, not by the webview.
function editedGraph(original, draft) {
  if(original.partial)throw new Error('Incomplete graph is read-only');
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
function changeArity(graph,id,arity){
  const node=graph.nodes.find(n=>n.id===id&&n.kind==='call');
  if(!node||!Number.isInteger(arity)||arity<0||arity>12)throw new Error('Argument count must be 0–12.');
  const old=node.arity;
  node.arity=arity;
  const keep=p=>!p.startsWith('arg:')||Number(p.slice(4))<arity;
  node.literals=(node.literals??[]).filter(l=>keep(l.port));
  graph.edges=graph.edges.filter(e=>e.to!==id||keep(e.port));
  for(let i=old;i<arity;i++)setPort(graph,id,'arg:'+i,{ref:'input',path:[]});
}
function insertNode(graph,anchor,kind,arm){
  if(!['call','guard'].includes(kind)||graph.nodes.length+(kind==='guard'?2:1)>200)throw new Error('Invalid node or graph limit reached.');
  const source=graph.nodes.find(n=>n.id===anchor),membership=graph.edges.find(e=>e.to===anchor&&['then','else'].includes(e.port));
  if(!source)throw new Error('Select a node first.');
  if(kind==='guard'&&(arm||membership))throw new Error('Nested guards are not supported.');
  if(arm&&(!['then','else'].includes(arm)||source.kind!=='guard'))throw new Error('Select a guard for a branch call.');
  const previous=anchor==='return'?graph.edges.find(e=>e.to==='return'&&e.port==='next')?.from:anchor;
  const next=graph.edges.find(e=>e.from===previous&&e.port==='next'),originalNext=next?.to;
  if(!arm&&!membership&&!next)throw new Error('No insertion point.');
  let i=1;const id=()=>{while(graph.nodes.some(n=>n.id==='step'+i)||graph.meta.services.some(s=>s.name==='step'+i))i++;return 'step'+i++;};
  const makeCall=()=>{const template=source.kind==='call'?source:graph.nodes.find(n=>n.kind==='call');const service=template?.service??graph.meta.services[0]?.name;if(!service)throw new Error('No declared service.');return {id:id(),kind:'call',service,method:template?.method??'method',arity:0,literals:[]};};
  const node=kind==='guard'?{id:id(),kind:'guard',op:'truthy',literals:[{port:'left',value:true}]}:makeCall();
  const child=kind==='guard'?makeCall():null;
  graph.nodes.push(node);
  if(arm)graph.edges.push({from:anchor,to:node.id,port:arm});
  else if(membership)graph.edges.splice(graph.edges.indexOf(membership)+1,0,{from:membership.from,to:node.id,port:membership.port});
  else{next.to=node.id;graph.edges.push({from:node.id,to:originalNext,port:'next'});}
  if(child){graph.nodes.push(child);graph.edges.push({from:node.id,to:child.id,port:'then'});}
  return node.id;
}
function removeNode(graph,id){
  const node=graph.nodes.find(n=>n.id===id);
  if(!node||!['call','guard'].includes(node.kind))throw new Error('Input and return cannot be removed.');
  if(graph.edges.some(e=>e.from===id&&!['next','then','else'].includes(e.port)))throw new Error('Rebind dependent data ports before removing this node.');
  if(graph.edges.some(e=>e.from===id&&['then','else'].includes(e.port)))throw new Error('Remove branch calls before removing their guard.');
  const before=graph.edges.find(e=>e.to===id&&e.port==='next'),after=graph.edges.find(e=>e.from===id&&e.port==='next');
  graph.edges=graph.edges.filter(e=>e.from!==id&&e.to!==id);
  if(before&&after)graph.edges.push({from:before.from,to:after.to,port:'next'});
  graph.nodes=graph.nodes.filter(n=>n.id!==id);
}
function moveStep(graph,id,delta) {
  if(delta!==1&&delta!==-1)return false;
  const membership=graph.edges.find(e=>e.to===id&&['then','else'].includes(e.port));
  if(membership){const siblings=graph.edges.filter(e=>e.from===membership.from&&e.port===membership.port),i=siblings.indexOf(membership),other=siblings[i+delta];if(!other)return false;const a=graph.edges.indexOf(membership),b=graph.edges.indexOf(other);[graph.edges[a],graph.edges[b]]=[graph.edges[b],graph.edges[a]];return true;}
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
  let graph,original,selected='input',busy=false,dirty=false;
  bindInspectorResize(api,document.querySelector('main'),el('inspector-divider'));
  const viewportPan=bindMiddlePan(el('native-graph'));el('reset-view').onclick=()=>viewportPan.reset();
  function message(text,error=false){el('status').textContent=text;el('status').classList.toggle('error',error);}
  function mark(){dirty=true;message('Unverified graph edits. Validate before reviewing generated code.');}
  function controls(){el('validate').disabled=busy||!graph||graph.partial||!dirty;el('inspector').disabled=busy||!graph;el('reset').disabled=busy||!dirty;}
  function svg(tag,attrs,text){const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;return e;}
  function draw(){
    const surface=el('native-graph');surface.replaceChildren();
    const positions=new Map(graph.nodes.map((n,i)=>[n.id,[36+(i%3)*260,36+Math.floor(i/3)*160]]));
    const height=Math.max(320,Math.ceil(graph.nodes.length/3)*160+36);
    viewportPan.setBounds([0,0,820,height]);surface.style.minHeight=height+'px';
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
      const group=svg('g',{transform:'translate('+x+' '+y+')',class:'node '+n.kind+(selected===n.id?' selected':'')+(n.state?' '+n.state:''),tabindex:0,role:'button','aria-label':n.id+' '+label});
      group.append(svg('title',{},n.id+' · '+label+(n.typeText?' · '+n.typeText:'')),svg('rect',{width:200,height:70,rx:8}),svg('text',{x:12,y:20,class:'kind'},n.kind.toUpperCase()+' · '+n.id.slice(0,19)),svg('text',{x:12,y:41},String(label??n.id).slice(0,27)),svg('text',{x:12,y:59,class:'type'},String(n.state?n.state==='missing'?'! CONNECTION REQUIRED':n.state==='checked'?'TYPECHECKED PREFIX':n.state==='blocked'?'AWAITING DEPENDENCY':'PROPOSED':n.typeText??'').slice(0,28)));
      if(n.state==='missing')group.append(svg('text',{x:185,y:20,class:'warning-mark','text-anchor':'middle'},'!'));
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
    if(graph.partial){
      const notice=document.createElement('p');notice.className='binding-notice '+(n.state??'');notice.textContent=n.remediation??'Proposed step';panel.append(notice);
      el('nodes').replaceChildren(...graph.nodes.map(item=>{const o=document.createElement('option');o.value=item.id;o.textContent=item.label;o.selected=item.id===selected;return o;}));return;
    }
    if(n.kind==='call'){
      field('Service',n.service,graph.meta.services.map(s=>s.name),v=>{n.service=v;});
      field('Method',n.method,null,v=>{n.method=v;});
      field('Argument count',String(n.arity),null,v=>{changeArity(graph,n.id,Number(v));inspect();});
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
    const actions=document.createElement('div');actions.className='actions';
    function action(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>{try{fn();mark();draw();inspect();controls();}catch(error){message(error.message,true);}};actions.append(b);}
    action('Add call',()=>{selected=insertNode(graph,n.id,'call');});
    if(!graph.edges.some(e=>e.to===n.id&&['then','else'].includes(e.port)))action('Add guard',()=>{selected=insertNode(graph,n.id,'guard');});
    if(n.kind==='guard'){action('Add then call',()=>{selected=insertNode(graph,n.id,'call','then');});action('Add else call',()=>{selected=insertNode(graph,n.id,'call','else');});}
    if(['call','guard'].includes(n.kind))action('Remove node',()=>{removeNode(graph,n.id);selected='input';});
    panel.append(actions);
    const select=el('nodes');select.replaceChildren(...graph.nodes.map(n=>{const o=document.createElement('option');o.value=n.id;o.textContent=n.id;o.selected=n.id===selected;return o;}));
  }
  el('reset').onclick=()=>{graph=structuredClone(original);dirty=false;selected='input';draw();inspect();controls();message('Unverified edits discarded.');};
  el('nodes').onchange=()=>{selected=el('nodes').value;draw();inspect();};
  el('validate').onclick=()=>{if(!dirty||busy||graph.partial)return;busy=true;controls();message('Validating graph and typechecking project…');api.postMessage({action:'preview',graph});};
  window.addEventListener('message',e=>{
    const m=e.data;if(!m)return;
    if(m.type==='graph'){graph=m.graph;original=structuredClone(graph);busy=false;dirty=false;if(!graph.nodes.some(n=>n.id===selected))selected=graph.nodes[0]?.id??'input';el('title').textContent=graph.meta.name;draw();inspect();message(graph.partial?'Incomplete integration · resolve warning nodes and regenerate. Nothing can be applied.':m.verified?'Verified. Review generated patches in the A8N sidebar before applying.':'Preview loaded. Select a node to edit its bindings.');}
    else if(m.type==='invalid'){busy=false;message('Graph rejected: '+JSON.stringify(m.diagnostics?.length?m.diagnostics:m.verification?.errors??[]),true);}
    else if(m.type==='error'){busy=false;message(m.message,true);}
    controls();
  });
  controls();api.postMessage({action:'ready'});
}
function renderNativeCanvas(){
  const nonce=randomBytes(18).toString('base64');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'nonce-'+nonce+'\'"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+
    '*{box-sizing:border-box}body{margin:0;font-family:var(--vscode-font-family);color:var(--vscode-foreground);background:var(--vscode-editor-background);padding:16px}header,.actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}header h1{flex:1;font-size:20px}main{display:grid;grid-template-columns:minmax(0,1fr) 12px minmax(0,var(--inspector-width,320px));gap:0;align-items:start}section,fieldset{border:1px solid var(--vscode-panel-border);min-width:0;padding:12px}section{overflow:auto;max-height:calc(100vh - 150px);overscroll-behavior:contain;background-image:radial-gradient(var(--vscode-panel-border) 1px,transparent 1px);background-size:20px 20px}svg{width:100%;min-width:640px;display:block}.panning,.panning *{cursor:grabbing!important;user-select:none}.node{cursor:pointer}.node rect{fill:var(--vscode-sideBar-background);stroke:var(--vscode-charts-blue);stroke-width:1.4}.node.guard rect{stroke:var(--vscode-charts-yellow)}.node.input rect,.node.return rect{stroke:var(--vscode-charts-green)}.node.selected rect,.node:focus rect{stroke:var(--vscode-focusBorder);stroke-width:3}.node text{fill:var(--vscode-foreground);font-size:13px}.node .kind,.node .type{font-size:10px;fill:var(--vscode-descriptionForeground)}.control,.data{fill:none;stroke:var(--vscode-charts-green);stroke-width:1.5}.data{stroke:var(--vscode-charts-blue);stroke-dasharray:5 4}label{display:block;margin:10px 0}input,select{box-sizing:border-box;width:100%;display:block;margin-top:4px;padding:6px;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border)}button{padding:8px;color:var(--vscode-button-foreground);background:var(--vscode-button-background);border:0;cursor:pointer}button:disabled{opacity:.5;cursor:default}.node.missing rect{stroke:var(--vscode-editorWarning-foreground,#d9b44a);stroke-width:2;stroke-dasharray:5 3}.node.missing .warning-mark,.node.missing .type{fill:var(--vscode-editorWarning-foreground,#d9b44a);font-weight:700}.node.checked rect{stroke:var(--vscode-charts-green);stroke-width:2}.node.blocked rect,.node.unverified rect{stroke:var(--vscode-descriptionForeground);stroke-dasharray:3 3}.binding-notice{border:1px solid var(--vscode-panel-border);padding:12px;border-radius:6px;overflow-wrap:anywhere}.binding-notice.missing{border-color:var(--vscode-editorWarning-foreground,#d9b44a)}.error{color:var(--vscode-errorForeground)} #status,legend,label,h3{overflow-wrap:anywhere}#inspector{max-height:calc(100vh - 150px);overflow:auto;overscroll-behavior:contain;margin:0;min-width:0}#inspector-divider{align-self:stretch;position:relative;cursor:col-resize;touch-action:none;min-height:120px;background:transparent;outline-offset:-2px}#inspector-divider::before{content:"";position:absolute;inset:0 5px;background:var(--vscode-panel-border);border-radius:3px}#inspector-divider:hover::before,#inspector-divider:focus-visible::before,main.resizing #inspector-divider::before{background:var(--vscode-focusBorder);inset:0 4px}main.resizing,main.resizing *{cursor:col-resize!important;user-select:none} @media(max-width:650px){main{grid-template-columns:minmax(0,1fr);gap:12px}#inspector-divider{display:none}#inspector{max-height:none;overflow:visible}section{max-height:55vh}}'+
    '</style></head><body><header><div><small>A8N · NATIVE INTEGRATION</small><h1 id="title">Workflow graph</h1></div><button id="reset-view" type="button">Reset view</button><button id="reset" disabled>Discard edits</button><button id="validate" disabled>Validate edited graph</button></header><p>Middle-drag to pan · Solid: control flow · Dashed: data binding. No project files are written.</p><main><section aria-label="Native workflow graph"><svg id="native-graph" role="group" aria-label="Native workflow graph"></svg></section><div id="inspector-divider" role="separator" tabindex="0" aria-label="Resize node inspector" aria-orientation="vertical" aria-controls="inspector" title="Drag to resize; arrow keys to adjust; double-click to reset"></div><fieldset id="inspector"><legend>Node inspector</legend><label>Node<select id="nodes"></select></label><h3 id="node-title"></h3><div id="fields"></div><p>Data ports use JSON: {"literal":42} or {"ref":"input","path":["id"]}. Changes require validation and explicit patch review.</p></fieldset></main><p id="status" role="status" aria-live="polite">Loading graph…</p><script nonce="'+nonce+'">'+[inspectorBounds,inspectorWidth,bindInspectorResize,bindMiddlePan,setPort,changeArity,insertNode,removeNode,moveStep].map(fn=>fn.toString()).join('\n')+'\n('+client.toString()+')();</script></body></html>';
}
module.exports={renderNativeCanvas,editedGraph,setPort,moveStep,changeArity,insertNode,removeNode};
