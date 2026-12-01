const {randomBytes}=require('node:crypto');
const {themeCss,mark,icon}=require('./studio-ui.cjs');
// Port indices are an internal detail: users interact with the visible endpoints.
function nodePorts(node, edges) {
  const type = node.type.split('.').pop();
  const count = (direction, base) => Math.min(32, Math.max(base, ...edges
    .filter(e => e.type === 'main' && e[direction === 'input' ? 'target' : 'source'] === node.name)
    .map(e => Number.isInteger(e[direction]) ? e[direction] + 1 : 0)));
  const inputs = count('input', ['webhook','manualTrigger','scheduleTrigger','stickyNote'].includes(type) ? 0 : type === 'merge' ? 2 : 1);
  const outputs = count('output', ['respondToWebhook','stickyNote'].includes(type) ? 0 : ['if','switch'].includes(type) ? 2 : 1);
  return {input: Array.from({length:inputs}, (_,i)=>i), output: Array.from({length:outputs}, (_,i)=>i)};
}
function portOperation(first, second, graph) {
  if (!first || !second || first.direction === second.direction || first.id === second.id) return null;
  const out = first.direction === 'output' ? first : second;
  const input = first.direction === 'input' ? first : second;
  const source = graph.nodes.find(n=>n.id===out.id), target = graph.nodes.find(n=>n.id===input.id);
  if (!source || !target || !nodePorts(source,graph.edges).output.includes(out.index) || !nodePorts(target,graph.edges).input.includes(input.index)) return null;
  if (graph.edges.some(e=>e.type==='main'&&e.source===source.name&&e.target===target.name&&e.output===out.index&&e.input===input.index)) return null;
  return {kind:'connect',source:source.id,target:target.id,output:out.index,input:input.index};
}
// A form edits the actual supplied sample, not a guessed request schema.
function executionInput(text){
 const value=JSON.parse(text);
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Enter a valid JSON object.');
 return value;
}
function scalarEntries(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const entries=Object.entries(value);
 if(!entries.length||entries.length>32||entries.some(([,v])=>!['string','number','boolean'].includes(typeof v)||typeof v==='number'&&!Number.isFinite(v)))return null;
 return entries;
}
function scalarValue(type,value){
 if(type==='boolean')return value===true;
 if(type==='string')return String(value);
 if(type==='number'&&String(value).trim()!==''&&Number.isFinite(Number(value)))return Number(value);
 throw Error('Enter a finite number.');
}
// Readable parameter controls are derived from the saved values, never from
// model-generated markup. Unknown fields keep their exact representation.
function expressionSummary(value){
 if(typeof value!=='string')return JSON.stringify(value);
 const match=/^=\{\{([\s\S]*)\}\}$/.exec(value);
 if(!match)return value;
 const expr=match[1].trim();
 if(expr==='$json')return 'All incoming data';
 // Only prettify the small arithmetic/path subset. Preserve quoted text and
 // unsupported syntax rather than suggesting it has been evaluated.
 if(!/^(?:\$json\b|[A-Za-z_][A-Za-z0-9_]*|[0-9]+|[().+*/% \t-])+$/.test(expr))return 'Expression: '+expr;
 return expr.replace(/\$json\b/g,'Input').replace(/\*/g,'×').replace(/\//g,'÷').replace(/-/g,'−');
}
// Field choices come only from the supplied hypothetical JSON, not model
// suggestions or a claimed intermediate node trace.
function expressionFields(sample){
 const out=[];function walk(v,path,depth){
  if(depth>6||out.length>=64||!v||typeof v!=='object'||Array.isArray(v))return;
  for(const [key,item] of Object.entries(v)){
   if(out.length>=64)break;
   if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)||['__proto__','constructor','prototype'].includes(key))continue;
   const p=[...path,key];if(item!==null&&['string','number','boolean'].includes(typeof item))out.push({path:'$json.'+p.join('.'),type:typeof item});else walk(item,p,depth+1);
  }
 }
 walk(sample,[],0);return out;
}
function expressionModeValue(value,mode,expected){
 if(mode==='expression')return typeof value==='string'&&value.startsWith('=')?value:'={{ '+JSON.stringify(value)+' }}';
 if(typeof value!=='string'||!value.startsWith('='))return value;
 const match=/^=\{\{([\s\S]*)\}\}$/.exec(value);
 if(match){try{const literal=JSON.parse(match[1].trim());if(typeof literal===expected&&['number','string','boolean'].includes(expected)&&!(expected==='number'&&!Number.isFinite(literal)))return literal;}catch{}}
 return expected==='number'?0:expected==='boolean'?false:'';
}
function parameterControls(parameters,type){
 const rows=[],labels={leftValue:'Left operand',rightValue:'Right operand',operation:'Comparison',combinator:'Match conditions',httpMethod:'HTTP method',responseMode:'Response mode',respondWith:'Response format',responseBody:'Response body',responseCode:'HTTP status code',name:'Field name',value:'Value',type:'Data type',path:'Webhook path'};
 const comparisons={equals:'Equals (=)',notEquals:'Not equal (≠)',gt:'Greater than (>)',gte:'Greater than or equal (≥)',lt:'Less than (<)',lte:'Less than or equal (≤)',contains:'Contains',notContains:'Does not contain',startsWith:'Starts with',endsWith:'Ends with'};
 // The parity test checks these webview-safe choices against the compiler catalog.
 const operations={number:['equals','notEquals','gt','gte','lt','lte'],string:['equals','notEquals','contains','notContains','startsWith','endsWith'],boolean:['equals','notEquals']};
 const choices=(path,key,parent)=>{
  if(key==='operation'&&parent.type)return Object.hasOwn(operations,parent.type)?operations[parent.type].map(k=>[k,comparisons[k]]):null;
  if(key==='combinator')return [['and','All conditions (AND)'],['or','Any condition (OR)']];
  if(key==='type'&&(path.includes('assignments')||path.includes('operator')))return [['number','Number'],['string','Text'],['boolean','Boolean']];
  if(type==='webhook'&&key==='httpMethod')return [['POST','POST']];
  if(type==='webhook'&&key==='responseMode')return [['responseNode','Respond to Webhook']];
  if(type==='respondToWebhook'&&key==='respondWith')return [['json','JSON']];
  if(type==='respondToWebhook'&&key==='responseBody')return [['={{ $json }}','All incoming data']];
  return null;
 };
 function walk(value,path,parent,depth){
  if(depth>10||rows.length>=100)return;
  if(Array.isArray(value)){value.forEach((item,i)=>walk(item,[...path,i],value,depth+1));return;}
  if(value&&typeof value==='object'){Object.entries(value).forEach(([key,item])=>{if(key!=='id'&&!['__proto__','constructor','prototype'].includes(key))walk(item,[...path,key],value,depth+1);});return;}
  if(!path.length||value===null||!['string','boolean','number'].includes(typeof value))return;
  const key=path.at(-1),group=path.includes('conditions')&&typeof path[2]==='number'?'Condition '+(path[2]+1):path.includes('assignments')&&typeof path[2]==='number'?'Field '+(path[2]+1):path.slice(0,-1).join(' / ');
  const operand=(type==='if'&&['leftValue','rightValue'].includes(key))||(type==='set'&&key==='value'&&path.includes('assignments'));
  const expected=operand?(type==='if'?parent.operator?.type:parent.type):null;
  rows.push({path,label:labels[key]??String(key).replace(/([a-z])([A-Z])/g,'$1 $2'),group,value,choices:choices(path,key,parent),summary:typeof value==='string'&&value.startsWith('={{')?expressionSummary(value):null,...(operand&&['number','string','boolean'].includes(expected)?{expected}: {})});
 }
 walk(parameters,[],null,0);return rows;
}
function renderParameterControls(container,raw,type,onUpdate,preview){
 const settingsOpen=container.querySelector?.('.parameter-settings')?.open??false;
 container.replaceChildren();let parameters;
 try{parameters=JSON.parse(raw.value);}catch{const p=document.createElement('p');p.textContent='Correct the advanced JSON before editing these controls.';container.append(p);return;}
 if(!parameters||typeof parameters!=='object'||Array.isArray(parameters))return;
 const rows=parameterControls(parameters,type);
 if(!rows.length){const p=document.createElement('p');p.textContent='No existing parameters to edit. Advanced JSON is available below.';container.append(p);return;}
 let group=null,section=container;
 const update=(path,value)=>{let next;try{next=JSON.parse(raw.value);}catch{return;}let target=next;for(const key of path.slice(0,-1)){if(!target||!Object.hasOwn(target,key))return;target=target[key];}if(!target||!Object.hasOwn(target,path.at(-1)))return;target[path.at(-1)]=value;raw.value=JSON.stringify(next,null,2);onUpdate();};
 for(const row of rows){
  if(row.group!==group){
   section=container;
   if(row.group==='conditions / options'){
    const details=document.createElement('details');details.className='parameter-settings';details.open=settingsOpen;
    const summary=document.createElement('summary');summary.textContent='Condition settings';details.append(summary);
    section=document.createElement('div');section.className='parameter-group';details.append(section);container.append(details);
   }else if(row.group){
    section=document.createElement('section');section.className='parameter-group';
    const h=document.createElement('h4');h.textContent=row.group==='conditions'?'Branch logic':row.group;section.append(h);container.append(section);
   }
   group=row.group;
  }
  const label=document.createElement('label');label.textContent=row.label;label.className='parameter-field';
  let control;
  const choice=row.choices;
  if(row.expected&&preview){
   const isExpression=typeof row.value==='string'&&row.value.startsWith('=');
   const mode=document.createElement('select');mode.setAttribute('aria-label',row.label+' mode');
   mode.append(new Option('Fixed value','fixed'),new Option('Expression','expression'));mode.value=isExpression?'expression':'fixed';
   const refresh=()=>renderParameterControls(container,raw,type,onUpdate,preview);
   mode.onchange=()=>{update(row.path,expressionModeValue(row.value,mode.value,row.expected));refresh();};
   label.append(mode);
   if(isExpression){
    control=document.createElement('input');control.type='text';
    const wrapped=/^=\{\{([\s\S]*)\}\}$/.exec(row.value);
    control.value=wrapped?wrapped[1].trim():row.value;
    const summary=document.createElement('small');summary.className='expression-summary';summary.textContent=row.summary??'Unsupported expression syntax';label.append(summary);
    const value=()=>control.value.startsWith('=')?control.value:'={{ '+control.value+' }}';
    const result=document.createElement('small');result.setAttribute('role','status');result.className='expression-summary';
    const invalidate=()=>{result.textContent='Preview not run for current expression';};
    control.oninput=invalidate;
    control.onchange=()=>{update(row.path,value());summary.textContent=expressionSummary(value());invalidate();};
    const fields=document.createElement('select');fields.setAttribute('aria-label',row.label+' sample field');
    const populate=()=>{fields.replaceChildren(new Option('Choose sample field…',''));for(const field of expressionFields(preview.sample()))fields.append(new Option(field.path+' · '+field.type,field.path));};
    populate();fields.onfocus=populate;
    fields.onchange=()=>{if(!fields.value)return;control.value=fields.value;control.onchange();fields.value='';control.focus();};
    const run=document.createElement('button');run.type='button';run.textContent='Preview expression';run.setAttribute('aria-label','Preview '+row.label.toLowerCase()+' expression');
    run.onclick=()=>{const sample=preview.sample(),expression=value();if(sample===null){result.textContent='Enter valid sample input JSON first.';return;}const snapshot=JSON.stringify(sample);result.textContent='Checking sample…';preview.run({value:expression,sample,expected:row.expected},response=>{if(!result.isConnected||expression!==value()||snapshot!==JSON.stringify(preview.sample()))return;const error=response.error??(response.result?.valid===false?response.result.error:null);result.textContent=error?'Preview unavailable: '+error:'Sample result: '+JSON.stringify(response.result.value);});};
    label.append(control,fields,run,result);
   }else if(typeof row.value==='boolean'){
    control=document.createElement('select');control.append(new Option('Yes','true'),new Option('No','false'));control.value=String(row.value);control.onchange=()=>{update(row.path,control.value==='true');refresh();};
   }else{
    control=document.createElement('input');control.type=typeof row.value==='number'?'number':'text';if(control.type==='number')control.step='any';control.value=String(row.value);
    control.onchange=()=>{const v=control.type==='number'?control.valueAsNumber:control.value;if(typeof v==='number'&&!Number.isFinite(v)){control.setCustomValidity('Enter a finite number');control.reportValidity();return;}control.setCustomValidity('');update(row.path,v);};
   }
  }else if(choice||typeof row.value==='boolean'){
   control=document.createElement('select');const options=choice??[['true','Yes'],['false','No']];
   if(!options.some(([v])=>v===String(row.value)))options.unshift([String(row.value),'Current: '+String(row.value)]);
   for(const [v,name] of options){const option=document.createElement('option');option.value=v;option.textContent=name;control.append(option);}
   control.value=String(row.value);control.onchange=()=>{update(row.path,typeof row.value==='boolean'?control.value==='true':control.value);renderParameterControls(container,raw,type,onUpdate,preview);};
  }else{
   control=document.createElement('input');control.type=typeof row.value==='number'?'number':'text';if(control.type==='number')control.step='any';
   const isExpression=row.summary!==null;control.value=isExpression?row.value.slice(3,-2).trim():String(row.value);
   if(isExpression){const summary=document.createElement('small');summary.textContent=row.summary;summary.className='expression-summary';label.append(summary);}
   control.onchange=()=>{const v=control.type==='number'?control.valueAsNumber:isExpression?'={{ '+control.value+' }}':control.value;if(typeof v==='number'&&!Number.isFinite(v)){control.setCustomValidity('Enter a finite number');control.reportValidity();return;}control.setCustomValidity('');update(row.path,v);renderParameterControls(container,raw,type,onUpdate,preview);};
  }
  control.setAttribute('data-parameter',row.path.join('.'));if(!label.contains(control))label.append(control);section.append(label);
 }
}

// Shared layout state: clamp in CSS pixels, preserve preferred size across narrow views.
// Data provenance is explicit. Local execution currently returns the workflow
// response only, not intermediate node traces. Remote last-attempt output is
// never represented as the selected node's actual input.
// A remote history entry is owned by the linked workflow, but does not prove
// that its saved graph revision matches the current local draft.
function acceptsInspection(mode,selectedId,requestedId,requestedRevision,currentRevision,resultId){
 return mode==='remote'&&typeof requestedId==='string'&&requestedId===selectedId&&requestedId===resultId&&typeof requestedRevision==='string'&&requestedRevision===currentRevision;
}
function nodeDataView(graph,node,execution,sample){
 if(!graph||!node)return {input:{label:'Select a node',value:null},output:{label:'Select a node',value:null}};
 const incoming=graph.edges.filter(e=>e.target===node.name&&e.type==='main');
 const entry=node.type.split('.').pop()==='webhook'&&!incoming.length;
 const input=entry&&sample!==null?{label:'Sample webhook body · not executed input',value:sample}:{label:incoming.length?'Incoming connections · actual input not captured':'No recorded input',value:incoming.length?incoming.map(e=>({node:e.source,output:e.output+1,input:e.input+1})):null};
 let output={label:'Run or inspect an execution to see output',value:null};
 if(execution?.mode==='remote'&&execution.viewRevision!==graph.revision)output={label:'Workflow changed · inspect again',value:null};
 else if(execution?.mode==='local'&&execution.revision!==graph.revision)output={label:'Workflow changed · run again',value:null};
 else if(execution?.mode==='remote'){
  const trace=execution.nodes?.find(n=>n.name===node.name);
  if(!trace)output={label:'Node not recorded in selected execution',value:null};
  else if(trace.output?.kind==='recorded')output={label:'Historical remote output · last recorded attempt · revision unverified',value:trace.output.value};
  else if(trace.output?.kind==='excerpt')output={label:'Historical remote output · truncated excerpt · revision unverified',value:trace.output.text,excerpt:true};
  else output={label:'Historical remote node '+trace.status+' · output unavailable',value:null};
 }else if(execution?.mode==='local'){const step=execution.trace?.find(n=>n.name===node.name);output={label:step?'Local node '+step.status+' · payload not captured':execution.trace?.length?'Node not reached in this run':'Local run completed · node-level trace not captured',value:null};}
 return {input,output};
}
function inspectorBounds(width){const max=Math.max(232,Math.floor(width)-288-12);return {min:232,max};}
function inspectorWidth(width,preferred){const {min,max}=inspectorBounds(width);return Math.max(min,Math.min(max,Number.isFinite(preferred)?preferred:320));}
function bindMiddlePan(surface,viewport=surface.parentElement){
 let bounds=[0,0,1,1],offset=[0,0],active=null;
 function paint(){surface.setAttribute('viewBox',[bounds[0]+offset[0],bounds[1]+offset[1],bounds[2],bounds[3]].join(' '));}
 function finish(event){if(!active||event.pointerId!==active.id)return;const id=active.id;active=null;viewport.classList.remove('panning');if(viewport.hasPointerCapture?.(id))viewport.releasePointerCapture(id);}
 // Capture on the viewport before node/port handlers; middle-drag never edits the graph.
 viewport.addEventListener('pointerdown',event=>{
  if(event.button!==1||active)return;
  event.preventDefault();event.stopImmediatePropagation();
  const matrix=surface.getScreenCTM();if(!matrix)return;
  let inverse;try{inverse=matrix.inverse();}catch{return;}
  if(![inverse.a,inverse.b,inverse.c,inverse.d].every(Number.isFinite))return;
  active={id:event.pointerId,x:event.clientX,y:event.clientY,offset:[...offset],inverse};
  viewport.classList.add('panning');viewport.setPointerCapture(event.pointerId);
 },true);
 viewport.addEventListener('pointermove',event=>{
  if(!active||event.pointerId!==active.id)return;
  if(!(event.buttons&4)){finish(event);return;}
  event.preventDefault();event.stopImmediatePropagation();
  const dx=event.clientX-active.x,dy=event.clientY-active.y,m=active.inverse;
  offset=[active.offset[0]-m.a*dx-m.c*dy,active.offset[1]-m.b*dx-m.d*dy];paint();
 },true);
 for(const type of ['pointerup','pointercancel','lostpointercapture'])viewport.addEventListener(type,event=>{
  if(active&&event.pointerId===active.id){event.preventDefault();event.stopImmediatePropagation();finish(event);}
 },true);
 viewport.addEventListener('auxclick',event=>{if(event.button===1)event.preventDefault();},true);
 return {setBounds(next){bounds=[...next];paint();},reset(){offset=[0,0];paint();},isPanning(){return active!==null;}};
}

function bindInspectorResize(api,main,divider){
 const narrow=matchMedia('(max-width: 650px)');
 let preferred=api.getState()?.inspectorWidth;
 if(!Number.isFinite(preferred))preferred=320;
 let active=null;
 function layout(){
  const width=main.clientWidth,{min,max}=inspectorBounds(width),value=inspectorWidth(width,preferred);
  main.style.setProperty('--inspector-width',value+'px');
  divider.setAttribute('aria-valuemin',String(min));
  divider.setAttribute('aria-valuemax',String(max));
  divider.setAttribute('aria-valuenow',String(Math.round(value)));
  divider.setAttribute('aria-valuetext',Math.round(value)+' pixels');
 }
 function choose(value){preferred=inspectorWidth(main.clientWidth,value);layout();}
 function save(){api.setState({...api.getState(),inspectorWidth:preferred});}
 function finish(e){if(!active||active.id!==e.pointerId)return;active=null;main.classList.remove('resizing');save();}
 divider.addEventListener('pointerdown',e=>{
  if(narrow.matches||active||e.button!==0)return;
  e.preventDefault();divider.focus({preventScroll:true});active={id:e.pointerId,start:e.clientX,width:inspectorWidth(main.clientWidth,preferred)};
  divider.setPointerCapture(e.pointerId);main.classList.add('resizing');
 });
 divider.addEventListener('pointermove',e=>{if(active?.id===e.pointerId)choose(active.width+active.start-e.clientX);});
 for(const name of ['pointerup','pointercancel','lostpointercapture'])divider.addEventListener(name,finish);
 divider.addEventListener('keydown',e=>{
  if(narrow.matches||active)return;
  const {min,max}=inspectorBounds(main.clientWidth),value=inspectorWidth(main.clientWidth,preferred),step=e.shiftKey?48:16;
  const next=e.key==='ArrowLeft'?value+step:e.key==='ArrowRight'?value-step:e.key==='Home'?min:e.key==='End'?max:null;
  if(next!==null){e.preventDefault();choose(next);save();}
 });
 divider.addEventListener('dblclick',()=>{choose(320);save();});
 new ResizeObserver(layout).observe(main);layout();
}

// Canvas confirmations contain only host-issued choices. Cancel never executes.
function bindCanvasQuestions(api,doc){
 const el=id=>doc.getElementById(id),panel=el('canvas-question'),choices=el('canvas-question-choices'),title=el('canvas-question-title'),cancel=el('canvas-question-cancel'),error=el('canvas-question-error');
 let active=null,waiting=false,previousFocus=null;
 function submit(value,aborted=false,id=active){
  if(!active||id!==active||waiting)return;
  waiting=true;cancel.disabled=true;
  for(const button of choices.querySelectorAll('button'))button.disabled=true;
  api.postMessage(aborted?{action:'inlineCancel',id:active}:{action:'inlineAnswer',id:active,value});
 }
 cancel.addEventListener('click',()=>submit(undefined,true));
 panel.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();submit(undefined,true);}});
 function restoreFocus(){if(!active&&previousFocus&&!previousFocus.disabled){previousFocus.focus?.();previousFocus=null;}}
 function receive(message){
  if(message.type==='inlineQuestion'){
   if(message.id===active)return true;
   if(!active&&!previousFocus)previousFocus=doc.activeElement;
   active=message.id;waiting=false;panel.hidden=false;cancel.disabled=false;error.textContent='';
   title.textContent=message.title;
   el('canvas-question-description').textContent=message.prompt||'';
   choices.replaceChildren(...(message.kind==='choice'?message.choices:[]).map(choice=>{
    const button=doc.createElement('button');button.type='button';button.textContent=choice.label;
    button.addEventListener('click',()=>submit(choice.id,false,message.id));return button;
   }));
   title.focus();return true;
  }
  if(message.type==='inlineError'){
   if(message.id===active){waiting=false;error.textContent=message.message;cancel.disabled=false;for(const button of choices.querySelectorAll('button'))button.disabled=false;title.focus();}
   return true;
  }
  if(message.type==='inlineClose'){
   if(message.id===active){active=null;waiting=false;choices.replaceChildren();error.textContent='';panel.hidden=true;restoreFocus();}
   return true;
  }
  return false;
 }
 receive.restoreFocus=restoreFocus;
 receive.rememberFocus=trigger=>{if(!active)previousFocus=trigger;};
 return receive;
}

// No workflow data is interpolated into executable HTML. All content arrives via messages.
// Local traces contain only compiler-observed node identities and outcomes.
function recordedPath(graph,trace){
 if(!graph||trace?.revision!==graph.revision||!graph.compilable||!Array.isArray(trace.nodes)||trace.nodes.length>500)return [];
 const byId=new Map(graph.nodes.map(n=>[n.id,n])),seen=new Set(),path=[];
 for(const item of trace.nodes){
  const n=byId.get(item.id);
  if(!n||seen.has(n.id)||!['success','error'].includes(item.status)||path.at(-1)?.status==='error')return [];
  const prev=path.at(-1);
  const edges=prev?graph.edges.filter(e=>e.type==='main'&&e.source===prev.name&&e.target===n.name):[];
  if(prev&&edges.length!==1)return [];
  if(!prev&&(n.type.split('.').pop()!=='webhook'||graph.edges.some(e=>e.type==='main'&&e.target===n.name)))return [];
  seen.add(n.id);path.push({name:n.name,status:item.status,edge:edges[0]??null});
 }
 return path;
}
function renderCanvas(){const nonce=randomBytes(16).toString('hex');return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'"><style nonce="${nonce}">
${themeCss}
* { box-sizing:border-box; }
body { margin:0;padding:16px;font:var(--vscode-font-size)/1.45 var(--vscode-font-family);color:var(--vscode-foreground);background:var(--vscode-editor-background); }
header,nav { display:flex;gap:7px;align-items:center;flex-wrap:wrap; }
header { display:block;border-bottom:1px solid var(--a8n-border);padding-bottom:12px; }
.header-title { display:flex;align-items:center;gap:12px;justify-content:space-between;margin-bottom:12px; }
.header-actions { display:flex;flex-wrap:wrap;gap:7px; }
.header-actions button,#build,.graph-toolbar button { display:inline-flex;align-items:center;justify-content:center;gap:5px; }
.ui-icon { width:15px;height:15px;flex:none; }
.graph-panel { min-width:0;border:1px solid var(--a8n-border);border-radius:11px;overflow:hidden; }
.graph-toolbar { display:flex;align-items:center;gap:5px;padding:6px;background:var(--a8n-raised);border-bottom:1px solid var(--a8n-border);flex-wrap:wrap; }
.graph-toolbar button { min-height:27px;padding:3px 7px;font-size:11px; }
.graph-toolbar .zoom-label { min-width:42px;text-align:center;font-variant-numeric:tabular-nums;color:var(--a8n-muted);font-size:11px; }
.graph-toolbar .graph-label { margin-right:auto;color:var(--a8n-muted);font-size:11px;font-weight:600; }
.canvas-heading { display:flex;gap:9px;align-items:center;flex:1 1 190px;min-width:0; }
.brand-mark { width:29px;height:29px;flex:none;color:var(--a8n-accent); }
.eyebrow { color:var(--a8n-muted);font-size:10px;text-transform:uppercase;letter-spacing:.08em;font-weight:650; }
h1 { font-size:18px;margin:0;overflow-wrap:anywhere;font-weight:650;line-height:1.25; }
h2 { font-size:15px;margin:0 0 12px; }
h3 { font-size:12px;margin:14px 0 8px; }
button,select,textarea,input { font:inherit;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--a8n-border);padding:7px 8px;border-radius:7px; }
button { cursor:pointer;background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);min-height:31px; }
button:hover:not(:disabled) { background:var(--vscode-button-secondaryHoverBackground); }
#build,#save { background:var(--vscode-button-background);color:var(--vscode-button-foreground);font-weight:600;border-color:var(--vscode-button-border,transparent); }
#build:hover:not(:disabled),#save:hover:not(:disabled) { background:var(--vscode-button-hoverBackground); }
button:disabled,input:disabled,select:disabled,textarea:disabled { opacity:.55;cursor:default; }
:focus-visible { outline:2px solid var(--vscode-focusBorder);outline-offset:2px; }
main { display:grid;grid-template-columns:minmax(0,1fr) minmax(220px,300px);gap:12px;margin-top:12px;align-items:start; }
.canvas { height:60vh;overflow:auto;background:var(--vscode-editor-background);background-image:radial-gradient(var(--a8n-border) 1px,transparent 1px);background-size:20px 20px; }
#graph { display:block;touch-action:none; }
.canvas.fit svg { width:100%;height:100%; }
.node rect { fill:var(--vscode-sideBar-background);stroke:var(--a8n-border);stroke-width:1.5; }
.node.selected rect,.node:focus-visible rect { stroke:var(--vscode-focusBorder);stroke-width:2.5; }
.node:hover rect { stroke:var(--vscode-focusBorder); }
.node text { fill:var(--vscode-foreground);pointer-events:none;font-size:12px; }
.node .node-name { font-weight:650; }
.node .node-type { fill:var(--a8n-muted);font-size:10px; }
.node { cursor:grab; }
.node:active { cursor:grabbing; }
.edge { fill:none;stroke:var(--a8n-muted);stroke-width:1.8; }
.port { fill:var(--a8n-accent);stroke:var(--vscode-editor-background);stroke-width:1.4; }
.node-indicator { fill:var(--a8n-accent);pointer-events:none; }
.node-branch .node-indicator { fill:var(--vscode-charts-yellow,#d9b44a); }
.node-transform .node-indicator { fill:var(--vscode-charts-blue,#569cd6); }
.node-response .node-indicator { fill:var(--vscode-charts-green,#73c991); }
textarea { width:100%;min-height:160px;font-family:var(--vscode-editor-font-family,monospace);resize:vertical; }
aside { min-width:0;background:var(--vscode-sideBar-background);border:1px solid var(--a8n-border);border-radius:11px;padding:12px; }
label { display:block;margin:8px 0;font-size:12px; }
label select,label textarea { display:block;width:100%;margin-top:4px; }
label input:not([type=checkbox]) { min-height:29px;max-width:100%; }
fieldset { border:1px solid var(--a8n-border);border-radius:8px;margin:12px 0;padding:8px;min-width:0; }
fieldset label { display:inline-block; }
fieldset input { width:6em; }
legend { color:var(--a8n-muted);font-weight:600;font-size:11px; }
#diagnostic,#status { white-space:pre-wrap;overflow-wrap:anywhere;color:var(--a8n-muted);font-size:12px; }
#diagnostic { border:1px solid var(--a8n-border);border-radius:8px;padding:9px 11px;margin:12px 0 0; }
#status:not(:empty) { border:1px solid var(--a8n-border);border-radius:8px;padding:10px;border-left:3px solid var(--a8n-accent); }
#status.error { color:var(--vscode-errorForeground);border-left-color:var(--vscode-errorForeground); }
.inspector-hint { font-size:11px;color:var(--a8n-muted); }
.inspector-heading { display:flex;justify-content:space-between;gap:7px;align-items:center;margin-bottom:12px; }
.inspector-heading h2 { display:flex;align-items:center;gap:6px;margin:0; }
.inspector-heading .ui-icon { color:var(--a8n-accent); }
.inspector-section { border-top:1px solid var(--a8n-border);margin-top:12px;padding-top:2px; }
.field-pair { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px; }
.field-pair label { min-width:0; }
.field-pair input { display:block;width:100%;margin-top:4px; }
.checkbox-label { display:flex;align-items:center;gap:5px; }
.full-width { width:100%; }
.connection-actions { display:grid;grid-template-columns:repeat(2,minmax(0,1fr)); }
#inspector-state { overflow-wrap:anywhere; }
@media(max-width:650px) { main{grid-template-columns:1fr;} .canvas{height:45vh;} }

body { padding:16px;font:var(--a8n-type)/var(--a8n-line) var(--a8n-font); }
header,nav,.header-actions,.header-title,.canvas-heading { gap:8px; }
.header-title { margin-bottom:12px; }
h1 { font-size:18px;line-height:24px; }
h2 { font-size:14px;line-height:20px; }
h3 { font-size:12px;line-height:20px;margin:12px 0 8px; }
.eyebrow,.inspector-hint { line-height:16px; }
.brand-mark { width:24px;height:24px; }
.ui-icon { width:16px;height:16px;flex:0 0 16px;display:block; }
button,select,textarea,input { border-radius:4px;padding:4px 8px; }
button,select,label input:not([type=checkbox]) { min-height:32px; }
.header-actions button,#build,.graph-toolbar button { gap:8px; }
#build,#save { background:var(--a8n-primary);color:var(--a8n-primary-text); }
#build:hover:not(:disabled),#save:hover:not(:disabled) { background:var(--a8n-primary-hover);color:var(--a8n-primary-hover-text); }
main { grid-template-columns:minmax(0,1fr) minmax(232px,288px);gap:12px; }
main.inspector-hidden { grid-template-columns:minmax(0,1fr); }
.graph-panel,aside { border-radius:4px; }
.graph-toolbar { gap:4px;padding:8px; }
.graph-toolbar button { min-height:32px;padding:4px 8px; }
.graph-toolbar .zoom-label { min-width:48px; }
.canvas { height:64vh;background-image:linear-gradient(to right,color-mix(in srgb,var(--a8n-border) 45%,transparent) 1px,transparent 1px),linear-gradient(to bottom,color-mix(in srgb,var(--a8n-border) 45%,transparent) 1px,transparent 1px);background-size:24px 24px; }
.node > rect:first-of-type { stroke-width:1; }
.node .node-indicator { stroke:none; }
.node.selected rect,.node:focus-visible rect { stroke-width:2; }
.node .node-name { font-size:12px; }
.node .node-type { font-size:10px; }
.edge { stroke-width:1.5;stroke-linejoin:round; }
textarea { line-height:20px;min-height:144px; }
.inspector-heading { gap:8px; }
.inspector-heading h2 { gap:8px; }
fieldset { border-radius:4px; }
#diagnostic,#status:not(:empty) { border-radius:4px;padding:8px 12px; }
#diagnostic { line-height:20px; }
#diagnostic[data-compatible="true"] { border-left:2px solid var(--vscode-charts-green,#73c991); }
#diagnostic[data-compatible="false"] { border-left:2px solid var(--vscode-editorWarning-foreground,#d9b44a); }
.checkbox-label { gap:8px; }
@media(max-width:650px) { main { grid-template-columns:minmax(0,1fr); } .canvas{height:48vh;} }

.canvas {height:max(64vh,360px);overscroll-behavior:contain}
#graph {overflow:visible}
.json-editor {position:relative;margin-top:4px;background:var(--vscode-editor-background);border:1px solid var(--a8n-border);border-radius:4px;overflow:hidden}
.json-editor:focus-within {border-color:var(--vscode-focusBorder)}
.json-editor pre,.json-editor textarea {font-family:var(--vscode-editor-font-family,monospace);font-size:var(--vscode-editor-font-size,12px);line-height:20px;letter-spacing:normal;tab-size:2;padding:8px;margin:0;border:0;white-space:pre;overflow-wrap:normal;word-break:normal}
.json-editor pre {position:absolute;inset:0;overflow:hidden;pointer-events:none;color:var(--vscode-editor-foreground)}
.json-editor textarea {position:relative;display:block;width:100%;height:248px;min-height:144px;resize:vertical;overflow:auto;background:transparent;color:transparent;caret-color:var(--vscode-editor-foreground);outline:0}
.json-editor textarea::selection {background:var(--vscode-editor-selectionBackground);color:transparent}
.json-key {color:#9cdcfe}.json-string {color:#ce9178}.json-number {color:#b5cea8}.json-literal {color:#569cd6}
body.vscode-light .json-key {color:#0451a5}body.vscode-light .json-string {color:#a31515}body.vscode-light .json-number {color:#098658}body.vscode-light .json-literal {color:#0000ff}
body.vscode-high-contrast .json-editor textarea,body.vscode-high-contrast-light .json-editor textarea {color:var(--vscode-editor-foreground)}
body.vscode-high-contrast .json-editor pre,body.vscode-high-contrast-light .json-editor pre {visibility:hidden}
.json-tools {display:flex;align-items:center;justify-content:space-between;gap:8px}
.ui-icon{color:var(--a8n-accent)}#build .ui-icon,#save .ui-icon{color:inherit}

.node {--node-color:var(--a8n-accent)}
.node-branch{--node-color:var(--vscode-charts-yellow,#d9b44a)}
.node-transform{--node-color:var(--vscode-charts-blue,#569cd6)}
.node-response{--node-color:var(--vscode-charts-green,#73c991)}
.node-integration{--node-color:var(--vscode-charts-purple,#b180d7)}
.node .node-card{fill:var(--a8n-raised);stroke:var(--a8n-border);stroke-width:1.25}
.node.selected .node-card,.node:focus-visible .node-card{stroke:var(--a8n-accent);stroke-width:2}
.node:hover .node-card{stroke:var(--a8n-accent)}
.node .node-icon-tile{fill:color-mix(in srgb,var(--node-color) 17%,var(--a8n-raised));stroke:none}
.node .node-icon-path{fill:none;stroke:var(--node-color);stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round}
.node .node-name{font-size:12px;font-weight:650}
.node .node-type{font-size:10px}
.edge{stroke-width:1.8;stroke:var(--vscode-descriptionForeground)}
.port{r:3.5}
.canvas{background-image:radial-gradient(color-mix(in srgb,var(--a8n-border) 70%,transparent) 1px,transparent 1px);background-size:24px 24px}

.run-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
#execution-toggle,#exec-run{display:inline-flex;gap:8px;align-items:center;justify-content:center;background:var(--a8n-primary);color:var(--a8n-primary-text);font-weight:650}
#execution-toggle .ui-icon{color:inherit}
#execution-toggle:hover:not(:disabled),#exec-run:hover:not(:disabled){background:var(--a8n-primary-hover);color:var(--a8n-primary-hover-text)}
#execution-panel{padding:16px;border-top:1px solid var(--a8n-border);background:var(--a8n-raised);display:grid;gap:8px}
#execution-panel h2,#execution-panel h3,#execution-panel label,#execution-panel p{margin:0}
.execution-head,.exec-controls{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.exec-controls label{display:grid;gap:4px;flex:1}
.exec-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
#exec-input{min-height:72px;height:96px;resize:vertical}
#exec-state{font-size:12px;color:var(--a8n-accent);font-weight:650}
#exec-error{color:var(--vscode-errorForeground);overflow-wrap:anywhere}
#remote-controls{border-top:1px solid var(--a8n-border);padding-top:12px;display:grid;gap:8px}
#remote-controls select{width:100%;margin-top:4px}
.execution-output{display:grid;gap:8px;min-width:0}
.execution-output pre{margin:0;max-height:240px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;background:var(--vscode-editor-background);padding:12px;border:1px solid var(--a8n-border);border-radius:8px;font:12px/20px var(--vscode-editor-font-family,monospace)}
#execution-panel[data-running="true"]{border-top:2px solid transparent;background:linear-gradient(var(--a8n-raised),var(--a8n-raised)) padding-box,linear-gradient(90deg,#00A877,#51c9fb,#d49aff,#00A877) border-box;background-size:100% 100%,200% 100%;animation:execution-spectrum 3s linear infinite}
@keyframes execution-spectrum{to{background-position:0 0,200% 0}}
.node[data-execution="success"] .node-card{stroke:var(--a8n-accent);stroke-width:2}
.node[data-execution="error"] .node-card{stroke:var(--vscode-errorForeground);stroke-width:2}
.node[data-execution="recorded"] .node-card{stroke-dasharray:4 3}
body.vscode-high-contrast #execution-panel[data-running="true"],body.vscode-high-contrast-light #execution-panel[data-running="true"]{background:var(--a8n-raised);border-color:var(--vscode-focusBorder);animation:none}
@media(max-width:650px){.exec-controls{align-items:stretch}.exec-actions button{flex:1}}
.port-hit{cursor:crosshair;outline:none;pointer-events:bounding-box}.port-hit .port{r:5;fill:var(--vscode-editor-background);stroke:var(--a8n-accent);stroke-width:2}.port-hit:hover .port,.port-hit:focus .port,.port-hit.active .port{fill:var(--a8n-accent);stroke:var(--vscode-foreground);stroke-width:2.5}.port-hit.incompatible{opacity:.32}.port-label{font-size:9px;fill:var(--vscode-descriptionForeground);pointer-events:none}.edge-hit{fill:none;stroke:transparent;stroke-width:14;cursor:pointer;outline:none}.edge-hit:hover,.edge-hit:focus{stroke:var(--a8n-accent);stroke-opacity:.35}.edge.chosen{stroke:var(--a8n-accent);stroke-width:3}.wire-preview{fill:none;stroke:var(--a8n-accent);stroke-width:2;stroke-dasharray:6 4;pointer-events:none}.wire-toolbar{display:flex;align-items:center;gap:8px;padding:7px 12px;border-bottom:1px solid var(--a8n-border);flex-wrap:wrap}.wire-toolbar span{flex:1;font-size:12px}.wire-toolbar button[hidden]{display:none}.node-card{pointer-events:all}
[hidden]{display:none!important}
#canvas-more,#position-details,#raw-input,#raw-result{min-width:0}
#canvas-more summary,#position-details summary,#raw-input summary,#raw-result summary{cursor:pointer;padding:8px;color:var(--vscode-foreground)}
.canvas-more-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:0;min-width:0}.canvas-more-actions button{display:inline-flex;align-items:center;gap:6px}#build{background:var(--a8n-primary);color:var(--a8n-primary-text);border-color:transparent}#build:hover:not(:disabled){background:var(--a8n-primary-hover);color:var(--a8n-primary-hover-text)}#build .ui-icon{color:inherit}@media(max-width:480px){.canvas-more-actions{flex-basis:100%}}
#sample-fields,#result-fields{display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr))}
#sample-fields label,#result-fields div{min-width:0;overflow-wrap:anywhere;display:grid;gap:4px}
#sample-fields input:not([type=checkbox]){width:100%;min-width:0}
#sample-fields input[type=checkbox]{justify-self:start}
#result-fields div{border:1px solid var(--a8n-border);border-radius:8px;padding:8px}
#result-fields strong{font-size:16px;overflow-wrap:anywhere}
#position-details{margin-top:12px}
@media(max-width:320px){body{padding:8px}.header-title{flex-wrap:wrap}.canvas-heading{flex-basis:100%}.run-actions{width:100%}#execution-toggle{width:100%}.graph-toolbar{gap:4px}#execution-panel{padding:8px;min-width:0}.exec-controls label,#remote-controls label{min-width:0}.exec-actions button{flex:1 1 100%;min-width:0}#remote-controls select{min-width:0}.graph-panel:has(#execution-panel:not([hidden])) .canvas{height:clamp(120px,24vh,200px)}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;transition-duration:.01ms!important}}
#visual-parameters {border:0;padding:0;margin:0;min-width:0}
#node-data{display:grid;gap:8px;margin:12px 0}
.node-data-panel{border:1px solid var(--a8n-border);border-radius:8px;min-width:0;overflow:hidden;background:var(--vscode-editor-background)}
.node-data-panel h3{margin:0;padding:8px 10px;background:var(--a8n-surface);border-bottom:1px solid var(--a8n-border);font-size:12px}
.node-data-panel p{margin:0;padding:7px 10px;font-size:11px;color:var(--a8n-muted);overflow-wrap:anywhere}
.node-data-panel pre{margin:0;padding:8px 10px;max-height:190px;overflow:auto;white-space:pre;font:11px/1.55 var(--vscode-editor-font-family,monospace);color:var(--vscode-editor-foreground);border-top:1px solid var(--a8n-border)}
@media(min-width:1250px){#node-data{grid-template-columns:repeat(2,minmax(0,1fr))}}
.parameter-field {display:grid;gap:5px;margin:9px 0;min-width:0}
.parameter-field input,.parameter-field select {width:100%;min-width:0}
#visual-parameters h4 {font-size:11px;color:var(--a8n-muted);margin:12px 0 4px}
.expression-summary {font-family:var(--vscode-editor-font-family,monospace);color:var(--vscode-charts-blue,#569cd6);overflow-wrap:anywhere}
#advanced-parameters {margin:12px 0}
#node-type-version {overflow-wrap:anywhere}
/* Accessible adjustable split: graph gets remaining space; the inspector scrolls independently. */
main {grid-template-columns:minmax(0,1fr) 12px minmax(0,var(--inspector-width,320px));gap:0;align-items:start}
main.inspector-hidden {grid-template-columns:minmax(0,1fr)}
main.inspector-hidden #inspector-divider {display:none}
#inspector {min-width:0;max-height:calc(100vh - 150px);overflow:auto;overscroll-behavior:contain}
#inspector-divider {align-self:stretch;position:relative;cursor:col-resize;touch-action:none;min-height:120px;background:transparent;outline-offset:-2px}
#inspector-divider::before {content:'';position:absolute;inset:0 5px;background:var(--a8n-border);border-radius:3px}
#inspector-divider:hover::before,#inspector-divider:focus-visible::before,main.resizing #inspector-divider::before {background:var(--vscode-focusBorder);inset:0 4px}
main.resizing,main.resizing * {cursor:col-resize!important;user-select:none}
@media(max-width:650px){main,main.inspector-hidden{grid-template-columns:minmax(0,1fr);gap:12px}#inspector-divider{display:none}#inspector{max-height:none;overflow:visible}}
#canvas-question{display:grid;gap:8px;padding:12px;margin:12px 0;border:1px solid var(--vscode-focusBorder);border-radius:4px;background:var(--a8n-raised);overflow-wrap:anywhere}#canvas-question h2,#canvas-question p{margin:0}#canvas-question-choices,#canvas-question-actions{display:flex;gap:8px;flex-wrap:wrap;min-width:0}#canvas-question-choices button{font-weight:600}#canvas-question-error{color:var(--vscode-errorForeground)}
/* Studio finish: quiet surfaces, category colour and readable inspector groups. */
body {
  --studio-branch:#e5c290;
  --studio-transform:#a8c9f0;
  --studio-response:#a3d9c4;
  --studio-integration:#cbb7e9;
  --studio-expression:#a8c9f0;
  --studio-input:#a5d5dc;
  --studio-output:#b4d5b5;
  --studio-grid:color-mix(in srgb,var(--a8n-muted) 23%,transparent);
}
body.vscode-light {
  --studio-branch:#835527;
  --studio-transform:#365f90;
  --studio-response:#286b57;
  --studio-integration:#69508a;
  --studio-expression:#365f90;
  --studio-input:#286672;
  --studio-output:#466b44;
  --studio-grid:color-mix(in srgb,var(--a8n-muted) 26%,transparent);
}
header { padding-bottom:12px; }
.canvas-heading .brand-mark { width:28px;height:28px; }
.header-title h1 { font-size:19px;letter-spacing:-.025em;line-height:26px; }
.header-actions button,.graph-toolbar button,.run-actions button { border-radius:6px; }
.header-actions button:not(#build) { background:transparent; }
.header-actions button:not(#build):hover:not(:disabled) { background:var(--a8n-hover); }
.graph-panel,#inspector { border-radius:9px; }
.graph-toolbar { padding:8px 10px; }
.graph-toolbar .graph-label { color:var(--vscode-foreground);font-size:12px;letter-spacing:.015em; }
.wire-toolbar { background:var(--a8n-raised);padding:6px 12px; }
.wire-toolbar span { color:var(--a8n-muted);font-size:11px; }
.canvas { background-image:radial-gradient(var(--studio-grid) .85px,transparent 1px);background-size:24px 24px; }
.node-branch { --node-color:var(--studio-branch); }
.node-transform { --node-color:var(--studio-transform); }
.node-response { --node-color:var(--studio-response); }
.node-integration { --node-color:var(--studio-integration); }
.node .node-card { fill:color-mix(in srgb,var(--a8n-raised) 94%,var(--node-color));stroke:color-mix(in srgb,var(--a8n-border) 80%,var(--node-color)); }
.node.selected .node-card { fill:color-mix(in srgb,var(--a8n-raised) 94%,var(--a8n-accent)); }
.node .node-icon-tile { fill:color-mix(in srgb,var(--node-color) 20%,var(--a8n-raised)); }
.node .node-type { fill:var(--node-color);font-size:10.5px; }
.node .node-name { font-weight:650; }
.edge:not(.chosen) { stroke:color-mix(in srgb,var(--a8n-muted) 82%,var(--vscode-editor-background)); }
.port-label { font-size:10px; }
#inspector { scrollbar-gutter:stable;padding:12px; }
.inspector-heading { margin-bottom:8px; }
.inspector-heading h2 { font-size:14px;letter-spacing:-.01em; }
#inspector-state { margin:6px 0 8px; }
#inspector label { color:var(--vscode-foreground);font-weight:500; }
#inspector input:not([type=checkbox]),#inspector select { border-radius:6px; }
#node-name { display:block;width:100%;margin-top:4px; }
#node-type-version { color:var(--studio-expression);font-size:11px; }
.node-data-panel { border-radius:7px; }
.node-data-panel:first-child h3 { color:var(--studio-input); }
.node-data-panel:last-child h3 { color:var(--studio-output); }
.inspector-section>h3 { color:var(--studio-transform);font-size:13px; }
.parameter-group { border:1px solid var(--a8n-border);border-radius:7px;padding:9px;margin:8px 0;background:var(--vscode-editor-background);min-width:0; }
#visual-parameters .parameter-group h4 { font-size:12px;font-weight:650;color:var(--studio-branch);margin:0 0 8px;text-transform:none; }
.parameter-group .parameter-field { margin:8px 0;gap:4px; }
.parameter-group .parameter-field:last-child { margin-bottom:0; }
.parameter-settings { border:1px solid var(--a8n-border);border-radius:7px;margin:8px 0; }
.parameter-settings>summary { padding:8px;color:var(--studio-integration);cursor:pointer;font-weight:600; }
.parameter-settings .parameter-group { border:0;margin:0;border-radius:0 0 7px 7px; }
.expression-summary { color:var(--studio-expression);font-size:11px;line-height:16px; }
.parameter-field button { border-radius:6px; }
#advanced-parameters,#position-details,#raw-input,#raw-result { border:1px solid var(--a8n-border);border-radius:7px;padding:0 8px; }
#advanced-parameters>summary,#position-details>summary,#raw-input>summary,#raw-result>summary { color:var(--studio-integration);font-weight:600;cursor:pointer;padding:8px 0; }
#advanced-parameters[open],#position-details[open],#raw-input[open],#raw-result[open] { padding-bottom:8px; }
#save { border-radius:6px;min-height:36px; }
#execution-panel .execution-head h2 { color:var(--studio-input); }
#execution-panel .execution-output>h3 { color:var(--studio-output); }
#result-fields strong { color:var(--studio-output); }
body.vscode-high-contrast,body.vscode-high-contrast-light {
  --studio-branch:var(--vscode-foreground);--studio-transform:var(--vscode-foreground);
  --studio-response:var(--vscode-foreground);--studio-integration:var(--vscode-foreground);
  --studio-expression:var(--vscode-foreground);--studio-input:var(--vscode-foreground);
  --studio-output:var(--vscode-foreground);--studio-grid:var(--vscode-contrastBorder,var(--a8n-border));
}
body.vscode-high-contrast .node .node-card,body.vscode-high-contrast-light .node .node-card { fill:var(--a8n-raised);stroke:var(--a8n-border); }
body.vscode-high-contrast .node.selected .node-card,body.vscode-high-contrast-light .node.selected .node-card { stroke:var(--vscode-focusBorder); }
body.vscode-high-contrast .node[data-execution="error"] .node-card,body.vscode-high-contrast-light .node[data-execution="error"] .node-card { stroke:var(--vscode-errorForeground); }
/* Actual execution path replay: only observed edges receive directional motion. */
#flow-status { font-size:11px;color:var(--a8n-muted);min-width:0;overflow-wrap:anywhere; }
.edge[data-flow="active"],.edge[data-flow="done"] { stroke:var(--a8n-accent);stroke-width:2.5; }
.edge[data-flow="active"] { stroke-dasharray:8 7;animation:flow-forward .65s linear infinite; }
@keyframes flow-forward { to { stroke-dashoffset:-30; } }
.node[data-execution="running"] .node-card { stroke:var(--a8n-accent);stroke-width:2.6;filter:drop-shadow(0 0 5px color-mix(in srgb,var(--a8n-accent) 40%,transparent)); }
.node .execution-mark { fill:var(--a8n-accent);font-size:13px;font-weight:700; }
.node[data-execution="error"] .execution-mark { fill:var(--vscode-errorForeground); }
.node[data-execution="error"] .node-card { stroke:var(--vscode-errorForeground);stroke-width:2.5; }
.node[data-execution="success"] .node-card { stroke:var(--a8n-accent); }
@media(prefers-reduced-motion:reduce){.edge[data-flow="active"]{animation:none;stroke-dasharray:none}.node[data-execution="running"] .node-card{filter:none}}
 .canvas.panning,.canvas.panning *{cursor:grabbing!important;user-select:none}.canvas{overscroll-behavior:contain}.graph-toolbar{row-gap:5px}.inspector-heading h2{color:var(--vscode-foreground)}
</style></head><body><header><div class="header-title"><div class="canvas-heading">${mark}<div><div class="eyebrow">A8N workflow canvas</div><h1 id="title">Workflow</h1></div></div><div class="run-actions"><button id="execution-toggle" aria-expanded="false" aria-controls="execution-panel"><svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M8 5v14l12-7Z"/></svg> Run</button></div></div><nav class="header-actions" aria-label="Workflow actions"><button id="undo" disabled>${icon("undo")} Undo</button><button id="refresh">${icon("refresh")} Refresh</button><div id="canvas-more" class="canvas-more-actions" role="group" aria-label="More actions"><button id="build">${icon("code")} Generate code</button><button id="compareEdit" disabled>${icon("layers")} View edit diff</button><button id="open">${icon("external")} Open in n8n</button></div></nav></header><section id="canvas-question" aria-labelledby="canvas-question-title" hidden><h2 id="canvas-question-title" tabindex="-1">Confirm action</h2><p id="canvas-question-description"></p><div id="canvas-question-actions"><div id="canvas-question-choices"></div><button type="button" id="canvas-question-cancel">Cancel</button></div><p id="canvas-question-error" role="alert"></p></section><p id="diagnostic" role="status"></p><main><section class="graph-panel" aria-label="Workflow graph panel"><nav class="graph-toolbar" aria-label="Graph view controls"><span class="graph-label">Graph</span><span id="flow-status" role="status"></span><button id="replay-flow" type="button" disabled title="Replay the recorded local execution path">Replay path</button><button id="zoom-out" aria-label="Zoom out" title="Zoom out">${icon("minus")}</button><span id="zoom-level" class="zoom-label" aria-live="polite">100%</span><button id="zoom-in" aria-label="Zoom in" title="Zoom in">${icon("plus")}</button><button id="zoom-reset" aria-label="Reset zoom">Reset</button><button id="fit" aria-pressed="false">Fit graph</button><button id="toggle-inspector" aria-controls="inspector" aria-expanded="true">${icon("layers")} Inspector</button></nav><div class="wire-toolbar"><span id="wire-hint" role="status">Click an output and an input to connect. Select a line to remove it.</span><button id="wire-cancel" hidden>Cancel</button><button id="wire-remove" hidden>Remove connection</button></div><div class="canvas"><svg id="graph" xmlns="http://www.w3.org/2000/svg" aria-label="Workflow graph"></svg></div><section id="execution-panel" aria-label="Workflow executions" hidden><div class="execution-head"><h2>Test your workflow</h2><span id="exec-state" role="status">Ready</span></div><div class="exec-controls"><label for="exec-mode">Target<select id="exec-mode"><option value="local">Local native code</option><option value="remote">Linked n8n sandbox</option></select></label><button id="exec-run">Run workflow</button></div><div id="sample-fields" aria-label="Sample input values" hidden></div><details id="raw-input" open><summary>Input data (JSON)</summary><label for="exec-input" class="inspector-hint">Edit the complete input object</label><textarea id="exec-input" spellcheck="false" aria-label="Execution input JSON">{}</textarea></details><p id="sample-hint" class="inspector-hint"></p><p id="exec-hint" class="inspector-hint">Runs the current compiler-compatible workflow locally. No AI or n8n account required.</p><div id="remote-controls" hidden><div class="execution-head"><h3>Recent remote executions</h3><button id="exec-refresh">Refresh</button></div><label class="checkbox-label"><input type="checkbox" id="exec-monitor"> Live monitoring</label><label for="exec-select">Execution<select id="exec-select"><option value="">Select an execution</option></select></label><div class="exec-actions"><button id="exec-inspect" disabled>Inspect execution</button><button id="exec-stop" disabled>Stop selected run</button></div><p class="inspector-hint">Confirm the execution ID before stopping. HTTP response does not imply workflow completion.</p></div><p id="exec-error" role="alert" hidden></p><div class="execution-output"><h3>Result</h3><div id="result-fields" aria-label="Result values" hidden></div><details id="raw-result" open><summary>Full result</summary><pre id="exec-output" tabindex="0">No execution yet.</pre></details><h3 id="exec-details-title" hidden>Selected remote execution</h3><pre id="exec-details" tabindex="0" hidden></pre></div></section></section><div id="inspector-divider" role="separator" tabindex="0" aria-label="Resize node inspector" aria-orientation="vertical" aria-controls="inspector" title="Drag to resize; arrow keys to adjust; double-click to reset"></div><aside id="inspector" aria-label="Node inspector"><div class="inspector-heading"><h2>${icon("layers")} Node inspector</h2><span class="eyebrow">Local</span></div><label>Node <select id="nodes"></select></label><div id="inspector-state" role="status" class="inspector-hint">Loading node...</div><section id="node-data" aria-label="Node input and output"><section class="node-data-panel"><h3>Input</h3><p id="node-input-label">Select a node</p><pre id="node-input" tabindex="0" aria-label="Input data" hidden></pre></section><section class="node-data-panel"><h3>Output</h3><p id="node-output-label">Select a node</p><pre id="node-output" tabindex="0" aria-label="Output data" hidden></pre></section></section><div class="inspector-section"><label>Node name<input id="node-name" maxlength="200"></label><p id="node-type-version" class="inspector-hint"></p><h3>Parameters</h3><p class="inspector-hint">Expression previews use hypothetical input {body: sample webhook JSON}, not recorded node input. Apply parameters to save.</p><fieldset id="visual-parameters" aria-label="Visual parameters" disabled></fieldset><details id="advanced-parameters"><summary>Advanced JSON</summary><div class="json-tools"><label for="params">JSON</label><button id="format-json" type="button">Format</button></div><div class="json-editor"><pre id="params-highlight" aria-hidden="true"></pre><textarea id="params" aria-label="JSON parameters" spellcheck="false" wrap="off"></textarea></div></details><label class="checkbox-label"><input id="disabled" type="checkbox"> Disable node</label><button id="save" class="full-width">Apply parameters</button></div><details id="position-details"><summary>Exact position</summary><fieldset><legend>Coordinates</legend><div class="field-pair"><label>X <input id="posX" type="number" min="-100000" max="100000"></label><label>Y <input id="posY" type="number" min="-100000" max="100000"></label></div><button id="move" class="full-width">Move node</button></fieldset></details><p class="inspector-hint">Edits save locally with a backup. Remote push is explicit.</p></aside></main><p id="status" role="status"></p><script nonce="${nonce}">
${nodePorts.toString()}\n${portOperation.toString()}\n${executionInput.toString()}\n${scalarEntries.toString()}\n${scalarValue.toString()}\n${expressionSummary.toString()}\n${expressionFields.toString()}\n${expressionModeValue.toString()}\n${parameterControls.toString()}\n${renderParameterControls.toString()}\n${acceptsInspection.toString()}\n${nodeDataView.toString()}\n${recordedPath.toString()}
${inspectorBounds.toString()}\n${inspectorWidth.toString()}\n${bindInspectorResize.toString()}\n${bindMiddlePan.toString()}\n${bindCanvasQuestions.toString()}\nconst api=acquireVsCodeApi(), el=id=>document.getElementById(id), svg=el('graph'), ns='http://www.w3.org/2000/svg';let graph,selected,node,busy=false,canUndo=false,drag=null,nodeRequest=0,stale=false,zoom=1,baseSize=[650,380];\nbindInspectorResize(api,document.querySelector('main'),el('inspector-divider'));const viewportPan=bindMiddlePan(svg);const receiveQuestion=bindCanvasQuestions(api,document);
let expressionRequest=0,expressionPending;
const expressionPreview={sample:()=>{try{return {body:executionInput(el('exec-input').value)};}catch{return null;}},run:(payload,callback)=>{expressionPending?.callback({error:'Superseded by another preview. Preview again.'});expressionPending={request:++expressionRequest,callback};send('expressionPreview',{request:expressionRequest,payload});}};
function renderVisualParameters(){renderParameterControls(el('visual-parameters'),el('params'),node.type.split('.').pop(),paintJson,expressionPreview);}
function resizeGraph(){svg.setAttribute('width',Math.round(baseSize[0]*zoom));svg.setAttribute('height',Math.round(baseSize[1]*zoom));const fit=svg.parentElement.classList.contains('fit');el('zoom-level').textContent=fit?'Fit':Math.round(zoom*100)+'%';el('fit').setAttribute('aria-pressed',String(fit));el('fit').textContent=fit?'Actual size':'Fit graph';el('zoom-in').disabled=!graph||(!fit&&zoom>=2);el('zoom-out').disabled=!graph||(!fit&&zoom<=.25);el('zoom-reset').disabled=!graph;}
function changeZoom(value){if(!graph||drag)return;svg.parentElement.classList.remove('fit');zoom=Math.min(2,Math.max(.25,value));resizeGraph();}
function send(action,data={}){api.postMessage({action,...data});}function status(s,error=false){el('status').textContent=s;el('status').classList.toggle('error',error);}function element(tag,attrs={},text){const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;return e;}
function options(select,nodes,value){select.replaceChildren();for(const n of nodes){const o=document.createElement('option');o.value=n.id;o.textContent=n.name;select.append(o);}if(nodes.some(n=>n.id===value))select.value=value;}
function paintJson(){const input=el('params'),pre=el('params-highlight'),value=input.value,parts=[];const pattern=/"(?:\\\\.|[^"\\\\])*"(?=\\s*:)|"(?:\\\\.|[^"\\\\])*"|-?(?:0|[1-9]\\d*)(?:\\.\\d+)?(?:[eE][+-]?\\d+)?|\\b(?:true|false|null)\\b/g;let at=0;for(const match of value.matchAll(pattern)){const index=match.index;parts.push(document.createTextNode(value.slice(at,index)));const token=document.createElement('span');token.className=match[0][0]==='"'?(/^\\s*:/.test(value.slice(index+match[0].length))?'json-key':'json-string'):/^-?\\d/.test(match[0])?'json-number':'json-literal';token.textContent=match[0];parts.push(token);at=index+match[0].length;}parts.push(document.createTextNode(value.slice(at)+'\\n'));pre.replaceChildren(...parts);pre.scrollTop=input.scrollTop;pre.scrollLeft=input.scrollLeft;}
el('params').addEventListener('input',()=>{paintJson();if(node)renderVisualParameters();});el('params').addEventListener('scroll',()=>{el('params-highlight').scrollTop=el('params').scrollTop;el('params-highlight').scrollLeft=el('params').scrollLeft;});el('format-json').onclick=()=>{try{el('params').value=JSON.stringify(JSON.parse(el('params').value),null,2);paintJson();status('JSON formatted locally. Apply parameters to save.');}catch{status('Parameters must contain valid JSON.',true);}};
function portY(index,count){return count<=1?32:12+40*index/(count-1);}
function portPoint(n,direction,index,position=n.position){const ports=nodePorts(n,graph.edges)[direction];return [position[0]+(direction==='output'?176:0),position[1]+portY(index,ports.length)];}
function curve(a,b){const [sx,sy]=a,[tx,ty]=b,offset=Math.max(32,Math.min(180,Math.abs(tx-sx)*.55));return 'M '+sx+' '+sy+' C '+(sx+offset)+' '+sy+' '+(tx-offset)+' '+ty+' '+tx+' '+ty;}
function edgePath(a,b,e,ap=a.position,bp=b.position){return curve(portPoint(a,'output',e.output,ap),portPoint(b,'input',e.input,bp));}
function wireControls(){el('wire-cancel').hidden=!pendingPort&&!chosenEdge;el('wire-remove').hidden=!chosenEdge;el('wire-remove').disabled=busy||stale;el('wire-hint').textContent=pendingPort?'Select a '+(pendingPort.direction==='output'?'destination input':'source output')+' · Esc to cancel':chosenEdge?'Connection selected · Remove or press Delete':'Middle-drag to pan · Connect ports · Select a wire to remove it.';}
function clearWire(){pendingPort=null;chosenEdge=null;wireControls();}
function selectPort(p){if(busy||stale)return;chosenEdge=null;if(!pendingPort||pendingPort.direction===p.direction){pendingPort=p;draw();for(const port of svg.querySelectorAll('.port-hit'))if(port.dataset.node===p.id&&port.dataset.direction===p.direction&&Number(port.dataset.index)===p.index){port.focus({preventScroll:true});break;}return;}const operation=portOperation(pendingPort,p,graph);if(!operation){status('Choose a different node and an unconnected compatible port.',true);return;}clearWire();apply([operation]);draw();}
function selectEdge(e){if(busy||stale||e.type!=='main')return;pendingPort=null;chosenEdge=e;draw();svg.querySelector('.edge-hit[data-selected="true"]')?.focus({preventScroll:true});}
function removeWire(){if(!chosenEdge||busy||stale)return;const e=chosenEdge,a=graph.nodes.find(n=>n.name===e.source),b=graph.nodes.find(n=>n.name===e.target);if(!a||!b)return;clearWire();apply([{kind:'disconnect',source:a.id,target:b.id,output:e.output,input:e.input}]);draw();}
function activate(g,fn){g.addEventListener('pointerdown',e=>e.stopPropagation());g.addEventListener('click',e=>{e.stopPropagation();fn();});g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();fn();}});}
function makePort(n,direction,index,count){const p={id:n.id,direction,index},active=pendingPort?.id===n.id&&pendingPort.direction===direction&&pendingPort.index===index,compatible=!pendingPort||active||portOperation(pendingPort,p,graph)!==null;const type=n.type.split('.').pop(),label=direction==='output'&&type==='if'&&index<2?(index===0?'True':'False'):count>1?(direction==='input'?'In ':'Out ')+(index+1):direction==='input'?'Input':'Output';const title=n.name+' · '+label;const x=direction==='output'?176:0,y=portY(index,count);const g=element('g',{class:'port-hit'+(active?' active':'')+(!compatible?' incompatible':''),transform:'translate('+x+' '+y+')',tabindex:busy||stale?-1:0,role:'button','aria-label':title,'data-node':n.id,'data-direction':direction,'data-index':index,'aria-pressed':String(active)});g.append(element('title',{},title),element('circle',{r:12,fill:'transparent'}),element('circle',{class:'port',r:5}));if(count>1)g.append(element('text',{class:'port-label',x:direction==='output'?9:-9,y:-7,'text-anchor':direction==='output'?'start':'end'},label));activate(g,()=>selectPort(p));return g;}
el('wire-cancel').onclick=()=>{clearWire();draw();};el('wire-remove').onclick=removeWire;
svg.addEventListener('click',e=>{if(e.target===svg&&(pendingPort||chosenEdge)){clearWire();draw();}});
svg.addEventListener('pointermove',e=>{if(!pendingPort||!wirePreview||drag)return;const n=graph.nodes.find(n=>n.id===pendingPort.id);if(!n)return;const anchor=portPoint(n,pendingPort.direction,pendingPort.index),p=point(e),other=[p.x,p.y];wirePreview.setAttribute('d',pendingPort.direction==='output'?curve(anchor,other):curve(other,anchor));});
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&(pendingPort||chosenEdge)){e.preventDefault();clearWire();draw();}else if(e.key==='Delete'&&chosenEdge&&!['INPUT','TEXTAREA','SELECT'].includes(e.target?.tagName)){e.preventDefault();removeWire();}});
const nodeIcons={"webhook":"M10 8a3 3 0 1 1 4 4M14 10l4 5M17 14a3 3 0 1 1-3 4H9M8 16a3 3 0 1 1-3-3l3-5","if":"M5 12h5m0 0 6-6m-6 6 6 6m-3-12h5v5m-5 7h5v-5","set":"M4 7h16M4 12h16M4 17h16M8 5v4m8 1v4m-8 1v4","respondToWebhook":"M4 6h16v12H4zM8 10l4 3 4-3M8 15h8","httpRequest":"M3 12h18M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18M12 3c-4 4-4 14 0 18m0-18c4 4 4 14 0 18","code":"M8 6 2 12l6 6m8-12 6 6-6 6m-3-14-2 16","manualTrigger":"M9 5v14l11-7z","scheduleTrigger":"M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18m0 4v5l3 2","merge":"M5 5v3q0 4 5 4h8m-13 7v-3q0-4 5-4m4-4 4 4-4 4","switch":"M4 12h7m0 0 6-6m-6 6h7m-7 0 6 6","default":"M4 4h16v16H4zM8 8h8M8 12h8M8 16h5"};
const typeLabels={webhook:'Webhook',if:'If / condition',set:'Edit fields',respondToWebhook:'Respond to webhook',httpRequest:'HTTP request',code:'Code',manualTrigger:'Manual trigger',scheduleTrigger:'Schedule trigger',merge:'Merge',switch:'Switch',noOp:'No operation'};
function nodeGlyph(type){const group=element('g',{class:'node-glyph',transform:'translate(12 20)','aria-hidden':'true'});group.append(element('rect',{class:'node-icon-tile',width:28,height:28,rx:7}),element('path',{class:'node-icon-path',d:Object.hasOwn(nodeIcons,type)?nodeIcons[type]:nodeIcons.default,transform:'translate(4 4) scale(.833333)'}));return group;}
let edgeViews=[],pendingPort=null,chosenEdge=null,wirePreview=null;const executionNodes=new Map(),flowEdges=new Map();let replayTimer=null,lastPath=[];
const flowKey=e=>JSON.stringify([e.source,e.target,e.output,e.input]);
function paintExecution(){
 for(const g of svg.querySelectorAll('.node')){
  const state=executionNodes.get(g.getAttribute('aria-label'));
  if(state)g.dataset.execution=state;else delete g.dataset.execution;
  const mark=g.querySelector('.execution-mark');if(mark)mark.textContent=state==='success'?'✓':state==='error'?'!':state==='running'?'›':'';
 }
 for(const v of edgeViews){
  const state=flowEdges.get(flowKey(v.e));
  if(state){v.path.dataset.flow=state;v.path.setAttribute('marker-end','url(#flow-arrow)');}
  else{delete v.path.dataset.flow;v.path.removeAttribute('marker-end');}
 }
}
function stopReplay(clear=true){
 if(replayTimer!==null)clearTimeout(replayTimer);replayTimer=null;
 if(clear){lastPath=[];flowEdges.clear();executionNodes.clear();el('flow-status').textContent='';el('replay-flow').disabled=true;paintExecution();}
}
function replayPath(path){
 if(!path.length)return;
 stopReplay(false);lastPath=path;executionNodes.clear();flowEdges.clear();el('replay-flow').disabled=true;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const complete=(step)=>{executionNodes.set(step.name,step.status);if(step.edge)flowEdges.set(flowKey(step.edge),'done');};
 const finish=()=>{replayTimer=null;el('flow-status').textContent=path.length+' recorded nodes · '+(path.at(-1).status==='error'?'failed':'completed');el('replay-flow').disabled=false;paintExecution();};
 if(reduced){path.forEach(complete);finish();return;}
 const delay=Math.max(30,Math.min(320,Math.floor(6500/path.length)));
 let index=0;
 const next=()=>{
  const step=path[index];executionNodes.set(step.name,'running');
  if(step.edge)flowEdges.set(flowKey(step.edge),'active');
  el('flow-status').textContent='Replaying recorded path · '+(index+1)+'/'+path.length;paintExecution();
  replayTimer=setTimeout(()=>{complete(step);paintExecution();index++;if(index===path.length)finish();else next();},delay);
 };
 next();
}
el('replay-flow').onclick=()=>{if(lastPath.length)replayPath(lastPath);};
function updateEdges(id,position){for(const v of edgeViews){if(v.a.id===id||v.b.id===id){const d=edgePath(v.a,v.b,v.e,v.a.id===id?position:v.a.position,v.b.id===id?position:v.b.position);v.path.setAttribute('d',d);v.hit?.setAttribute('d',d);}}}
function draw(){if(!graph)return;svg.replaceChildren();const defs=element('defs'),arrow=element('marker',{id:'flow-arrow',viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:5,markerHeight:5,orient:'auto-start-reverse'});arrow.append(element('path',{d:'M 0 0 L 10 5 L 0 10 z',fill:'var(--a8n-accent)'}));defs.append(arrow);svg.append(defs);edgeViews=[];const ns=graph.nodes;const minX=Math.min(0,...ns.map(n=>n.position[0]))-160,minY=Math.min(0,...ns.map(n=>n.position[1]))-160,w=Math.max(1000,Math.max(0,...ns.map(n=>n.position[0]))-minX+336),h=Math.max(680,Math.max(0,...ns.map(n=>n.position[1]))-minY+224);viewportPan.setBounds([minX,minY,w,h]);baseSize=[w,h];resizeGraph();const names=new Map(ns.map(n=>[n.name,n]));for(const e of graph.edges){const a=names.get(e.source),b=names.get(e.target);if(!a||!b)continue;const d=edgePath(a,b,e),path=element('path',{class:'edge'+(chosenEdge===e?' chosen':''),d,'pointer-events':'none'});svg.append(path);let hit;if(e.type==='main'){hit=element('path',{class:'edge-hit',d,tabindex:busy||stale?-1:0,role:'button','aria-label':'Connection '+e.source+' to '+e.target+' (output '+(e.output+1)+', input '+(e.input+1)+')','data-source':a.id,'data-target':b.id,'data-output':e.output,'data-input':e.input,'data-selected':String(chosenEdge===e)});activate(hit,()=>selectEdge(e));svg.append(hit);}edgeViews.push({a,b,e,path,hit});}wirePreview=element('path',{class:'wire-preview'});svg.append(wirePreview);wireControls();for(const n of ns){const type=n.type.split('.').pop();const category=['if','switch','merge'].includes(type)?'branch':['set','code'].includes(type)?'transform':type==='respondToWebhook'?'response':['webhook','manualTrigger','scheduleTrigger'].includes(type)?'trigger':'integration';const g=element('g',{class:'node node-'+category+(selected===n.id?' selected':''),transform:'translate('+n.position.join(',')+')',tabindex:0,role:'button','aria-label':n.name});g.append(element('title',{},n.name+' / '+type),element('rect',{class:'node-card',width:176,height:64,rx:10}),nodeGlyph(type),element('text',{class:'execution-mark',x:161,y:17,'aria-hidden':'true','text-anchor':'middle'}),element('text',{class:'node-name',x:48,y:27},n.name.length>17?n.name.slice(0,16)+'…':n.name),element('text',{class:'node-type',x:48,y:45},(Object.hasOwn(typeLabels,type)?typeLabels[type]:type).slice(0,20)));const ports=nodePorts(n,graph.edges);for(const direction of ['input','output'])for(const index of ports[direction])g.append(makePort(n,direction,index,ports[direction].length));if(n.disabled)g.setAttribute('opacity','.5');const executionState=executionNodes.get(n.name);if(executionState)g.dataset.execution=executionState;g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pick(n.id);}});g.addEventListener('pointerdown',e=>{if(e.button!==0||busy||stale||pendingPort||viewportPan.isPanning())return;e.preventDefault();const p=point(e);drag={id:n.id,start:p,original:n.position.slice(),revision:graph.revision,g,pointer:e.pointerId};g.setPointerCapture(e.pointerId);});g.addEventListener('pointermove',e=>{if(!drag||drag.g!==g)return;const panel=svg.parentElement,box=panel.getBoundingClientRect();if(!panel.classList.contains('fit')){if(e.clientX>box.right-24)panel.scrollLeft+=16;else if(e.clientX<box.left+24)panel.scrollLeft-=16;if(e.clientY>box.bottom-24)panel.scrollTop+=16;else if(e.clientY<box.top+24)panel.scrollTop-=16;}const p=point(e),position=[Math.max(-100000,Math.min(100000,drag.original[0]+p.x-drag.start.x)),Math.max(-100000,Math.min(100000,drag.original[1]+p.y-drag.start.y))];g.setAttribute('transform','translate('+position.join(',')+')');updateEdges(n.id,position);});g.addEventListener('pointercancel',()=>{drag=null;draw();});g.addEventListener('pointerup',e=>{if(!drag||drag.g!==g)return;const d=drag,p=point(e);drag=null;const x=p.x-d.start.x,y=p.y-d.start.y;if(Math.hypot(x,y)<3){pick(n.id);return;}apply([{kind:'move',id:n.id,position:[Math.max(-100000,Math.min(100000,d.original[0]+x)),Math.max(-100000,Math.min(100000,d.original[1]+y))]}],d.revision);});svg.append(g);}paintExecution();}
function point(e){const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(svg.getScreenCTM().inverse());}function requestNode(){send('node',{id:selected,request:++nodeRequest});}function pick(id){selected=id;node=null;renderNodeData();el('node-name').value='';el('node-type-version').textContent='';el('visual-parameters').replaceChildren();el('params').value='';paintJson();el('disabled').checked=false;el('nodes').value=id;buttons();draw();requestNode();}function apply(operations,revision=graph?.revision){if(busy||stale||!revision)return;status('');busy=true;buttons();send('apply',{operations,revision});}function buttons(){el('undo').disabled=busy||stale||!canUndo;el('compareEdit').disabled=busy||stale||!canUndo;const editingDisabled=busy||stale||!node||node.revision!==graph?.revision;el('inspector-state').textContent=stale?'Refresh required':busy?'Applying change...':node&&node.revision===graph?.revision?node.type.split('.').pop()+' · Ready':'Loading node...';for(const id of ['params','format-json','disabled','posX','posY','save','move','node-name','visual-parameters'])el(id).disabled=editingDisabled;el('build').disabled=busy||stale||!graph?.compilable;el('refresh').disabled=busy;wireControls();execButtons();}

let executing=false,listing=false,inspecting=false,stopping=false,runs=[],selectedRun=null,monitorTimer=null,inspectId=null,inspectRequestRevision=null,nodeExecution=null,runRevision=null;
function renderNodeData(){let sample=null;try{sample=executionInput(el('exec-input').value);}catch{}const view=nodeDataView(graph,node,nodeExecution,sample);for(const key of ['input','output']){const data=view[key],pre=el('node-'+key);el('node-'+key+'-label').textContent=data.label;pre.hidden=data.value===null;pre.textContent=data.value===null?'':data.excerpt?data.value:JSON.stringify(data.value,null,2);}}
const execMode=el('exec-mode'),execSelect=el('exec-select'),execPanel=el('execution-panel');
function inputFields(){
 const root=el('sample-fields'),raw=el('exec-input');let body,entries;
 try{body=executionInput(raw.value);entries=scalarEntries(body);raw.setCustomValidity('');execError('');}catch{raw.setCustomValidity('Enter a valid JSON object.');execError('Enter a valid JSON object.');}
 root.replaceChildren();root.hidden=!entries;
 el('sample-hint').textContent=entries?'Edit these sample values, or open JSON for the complete input.':'Enter the input object below. Its fields depend on your workflow.';
 if(!entries){el('raw-input').open=true;execButtons();return;}
 for(const [key,value] of entries){
  const type=typeof value,label=document.createElement('label'),field=document.createElement('input');
  label.textContent=key;field.type=type==='boolean'?'checkbox':type==='number'?'number':'text';
  field.dataset.sampleKey=key;field.setAttribute('aria-label',key);
  if(type==='boolean')field.checked=value;else field.value=String(value);
  if(type==='number')field.step='any';
  field.addEventListener('input',()=>{
   try{const current=executionInput(raw.value);const next=scalarValue(type,type==='boolean'?field.checked:field.value);
    Object.defineProperty(current,key,{value:next,enumerable:true,writable:true,configurable:true});
    raw.value=JSON.stringify(current,null,2);field.setCustomValidity('');raw.setCustomValidity('');const invalid=Array.from(root.querySelectorAll('input')).find(f=>!f.validity.valid);execError(invalid?invalid.validationMessage:'');
   }catch(e){field.setCustomValidity(e.message);execError(e.message);}
   markInputChanged();execButtons();
  });
  label.append(field);root.append(label);
 }
 execButtons();
}
function resultFields(body){
 const root=el('result-fields'),entries=scalarEntries(body);root.replaceChildren();root.hidden=!entries;
 el('raw-result').open=!entries;
 if(entries)for(const [key,value] of entries){const box=document.createElement('div'),name=document.createElement('span'),result=document.createElement('strong');name.textContent=key;result.textContent=String(value);box.append(name,result);root.append(box);}
}
function markInputChanged(){for(const p of el('visual-parameters').querySelectorAll('[role=status]'))p.textContent='Sample changed. Preview again.';expressionPending=undefined;if(executing)return;nodeExecution=null;renderNodeData();resultFields(null);el('exec-state').textContent='Ready';el('exec-output').textContent='Input changed. Run again to see the result.';}
el('exec-input').addEventListener('input',()=>{markInputChanged();inputFields();});
function execError(message){el('exec-error').hidden=!message;el('exec-error').textContent=message||'';}
function execButtons(){const remote=execMode.value==='remote';el('remote-controls').hidden=!remote;el('exec-run').disabled=executing||stopping||busy||stale||!graph||(!remote&&!graph.compilable)||!el('exec-input').validity.valid||Array.from(el('sample-fields').querySelectorAll('input')).some(field=>!field.validity.valid);for(const field of el('sample-fields').querySelectorAll('input'))field.disabled=executing;el('exec-input').disabled=executing;execMode.disabled=executing||stopping;execSelect.disabled=stopping;el('exec-refresh').disabled=listing;el('exec-inspect').disabled=inspecting||!execSelect.value;el('exec-stop').disabled=busy||executing||stopping||!selectedRun?.canStop;el('build').disabled=busy||stale||stopping||!graph?.compilable;execPanel.dataset.running=String(executing||stopping);}
function clearDetails(){inspectId=null;inspectRequestRevision=null;selectedRun=null;nodeExecution=null;renderNodeData();stopReplay();el('exec-details').hidden=true;el('exec-details-title').hidden=true;}
function refreshRuns(){if(execPanel.hidden||execMode.value!=='remote'||listing)return;listing=true;execButtons();send('execList');}
function monitor(){clearInterval(monitorTimer);monitorTimer=null;if(el('exec-monitor').checked&&!execPanel.hidden&&execMode.value==='remote'){refreshRuns();monitorTimer=setInterval(refreshRuns,4000);}}
el('execution-toggle').onclick=()=>{execPanel.hidden=!execPanel.hidden;el('execution-toggle').setAttribute('aria-expanded',String(!execPanel.hidden));monitor();if(!execPanel.hidden&&execMode.value==='remote')refreshRuns();execButtons();};
execMode.onchange=()=>{clearDetails();runs=[];execSelect.replaceChildren(new Option('Select an execution',''));execError('');el('exec-hint').textContent=execMode.value==='remote'?'Run sends this JSON to the reviewed published webhook in your linked n8n sandbox. Remote actions may have side effects. Execution history can contain sensitive output.':'Runs the current compiler-compatible workflow locally. No AI or n8n account required.';monitor();refreshRuns();execButtons();};
el('exec-monitor').onchange=monitor;el('exec-refresh').onclick=refreshRuns;
el('exec-run').onclick=()=>{if(el('exec-run').disabled)return;try{const body=executionInput(el('exec-input').value);runRevision=graph.revision;executing=true;execError('');clearDetails();resultFields(null);el('exec-state').textContent='Running…';el('exec-output').textContent='Waiting for workflow response…';execButtons();send('execRun',{mode:execMode.value,body});if(execMode.value==='remote'){el('exec-monitor').checked=true;monitor();}}catch{execError('Enter a valid JSON object.');}};
execSelect.onchange=()=>{clearDetails();selectedRun=runs.find(r=>r.id===execSelect.value)||null;execButtons();};
function requestInspection(id){if(inspecting||!id||!graph||stale)return;inspecting=true;inspectId=id;inspectRequestRevision=graph.revision;execButtons();send('execInspect',{id});}
el('exec-inspect').onclick=()=>{execError('');requestInspection(execSelect.value);};
el('exec-stop').onclick=()=>{if(el('exec-stop').disabled||!selectedRun?.canStop)return;receiveQuestion.rememberFocus(el('exec-stop'));stopping=true;execError('');execButtons();send('execStop',{id:selectedRun.id});};
function executionMessage(m){if(m.type==='execRunResult'){executing=false;if(m.result.mode==='local'){const path=runRevision===graph?.revision&&!stale?recordedPath(graph,m.result.trace):[];nodeExecution={mode:'local',revision:runRevision,trace:path};renderNodeData();if(path.length)replayPath(path);if(m.result.state==='failed')execError(m.result.error.code+': '+m.result.error.message);}el('exec-state').textContent=m.result.mode==='local'?(m.result.state==='failed'?'Run failed':'Local run completed'):'Webhook response received';el('exec-output').textContent=JSON.stringify(m.result,null,2);resultFields(m.result.mode==='local'?m.result.response?.body:null);refreshRuns();}
else if(m.type==='execListResult'){listing=false;if(execMode.value==='remote'){const id=execSelect.value;runs=m.result.data;execSelect.replaceChildren(new Option('Select an execution',''),...runs.map(r=>new Option('#'+r.id+' · '+r.status+(r.startedAt?' · '+r.startedAt:''),r.id)));execSelect.value=runs.some(r=>r.id===id)?id:'';selectedRun=runs.find(r=>r.id===execSelect.value)||null;if(!selectedRun)clearDetails();if(inspectId&&selectedRun?.id===inspectId&&!inspecting)requestInspection(inspectId);}}
else if(m.type==='execInspectResult'){inspecting=false;const accepted=acceptsInspection(execMode.value,execSelect.value,inspectId,inspectRequestRevision,graph?.revision,m.result.id);inspectRequestRevision=null;if(accepted&&!stale){selectedRun=m.result;nodeExecution={mode:'remote',nodes:m.result.nodes,viewRevision:graph.revision};renderNodeData();executionNodes.clear();for(const n of m.result.nodes)executionNodes.set(n.name,n.status);paintExecution();el('exec-details').hidden=false;el('exec-details-title').hidden=false;el('exec-details').textContent=JSON.stringify(m.result,null,2);}}
else if(m.type==='execStopResult'){stopping=false;el('exec-state').textContent=m.result.stopRequested?'Stop requested; refresh to confirm':'Stop not requested';refreshRuns();}
else if(m.type==='execError'){if(m.action==='execRun'){executing=false;el('exec-state').textContent='Run failed';el('exec-output').textContent='No confirmed result.';resultFields(null);}if(m.action==='execList'){listing=false;el('exec-monitor').checked=false;monitor();}if(m.action==='execInspect'){inspecting=false;inspectRequestRevision=null;}if(m.action==='execStop')stopping=false;execError(m.message);}execButtons();}

window.addEventListener('message',e=>{const m=e.data;if(receiveQuestion(m))return;if(m.type==='expressionPreviewResult'){if(expressionPending?.request===m.request){const callback=expressionPending.callback;expressionPending=undefined;callback(m);}return;}if(m.type.startsWith('exec')){executionMessage(m);receiveQuestion.restoreFocus();return;}if(m.type==='graph'){const changed=graph&&graph.revision!==m.graph.revision;graph=m.graph;busy=false;stale=false;if(changed)clearDetails();if(m.run){execMode.value=m.run.mode==='remote'?'remote':'local';el('exec-input').value=JSON.stringify(m.run.body??{},null,2);inputFields();el('raw-input').open=el('sample-fields').hidden;if(m.run.open&&execPanel.hidden){execPanel.hidden=false;el('execution-toggle').setAttribute('aria-expanded','true');}execMode.onchange();}clearWire();status('');canUndo=m.canUndo===true;el('title').textContent=graph.name;el('diagnostic').dataset.compatible=String(graph.compilable);el('diagnostic').textContent=graph.compilable?'Compiler compatible · '+graph.nodes.length+' nodes':'Not compilable: '+(graph.diagnostic?.message||'unsupported draft');options(el('nodes'),graph.nodes,selected);selected=el('nodes').value;node=null;renderNodeData();draw();if(selected)requestNode();buttons();}else if(m.type==='node'&&m.request===nodeRequest&&m.node.id===selected){if(m.node.revision!==graph?.revision){stale=true;status('Workflow changed on disk. Refresh the canvas before editing again.',true);buttons();return;}node=m.node;el('node-name').value=node.name;el('node-type-version').textContent=node.type.split('.').pop()+' · version '+(node.typeVersion??'Unknown');el('posX').value=node.position[0];el('posY').value=node.position[1];el('params').value=JSON.stringify(node.parameters,null,2);paintJson();renderVisualParameters();el('disabled').checked=node.disabled;renderNodeData();buttons();}else if(m.type==='error'){if(m.action==='node'&&m.request!==nodeRequest)return;busy=false;clearWire();if(m.code==='E2811'||m.action==='refresh')stale=true;draw();status(m.message,true);buttons();receiveQuestion.restoreFocus();}else if(m.type==='buildResult'){busy=false;status(m.text);buttons();receiveQuestion.restoreFocus();}else if(m.type==='status')status(m.text);});
el('move').onclick=()=>{const position=[el('posX').valueAsNumber,el('posY').valueAsNumber];if(position.every(v=>Number.isFinite(v)&&Math.abs(v)<=100000))apply([{kind:'move',id:selected,position}],node.revision);else status('Enter numeric X and Y coordinates between -100000 and 100000.',true);};el('nodes').onchange=()=>pick(el('nodes').value);el('save').onclick=()=>{try{const operations=[{kind:'parameters',id:selected,parameters:JSON.parse(el('params').value)},{kind:'disabled',id:selected,disabled:el('disabled').checked}];if(el('node-name').value!==node.name)operations.push({kind:'rename',id:selected,name:el('node-name').value});apply(operations);}catch{status('Parameters must contain valid JSON. Correct the input and apply again.',true);}};el('undo').onclick=()=>{busy=true;buttons();send('undo');};el('compareEdit').onclick=()=>send('compareEdit');el('fit').onclick=()=>{if(!graph||drag)return;const fit=svg.parentElement.classList.toggle('fit');if(!fit)zoom=1;viewportPan.reset();resizeGraph();};el('zoom-in').onclick=()=>changeZoom(zoom+.25);el('zoom-out').onclick=()=>changeZoom(zoom-.25);el('zoom-reset').onclick=()=>{viewportPan.reset();changeZoom(1);};el('toggle-inspector').onclick=()=>{const panel=el('inspector');panel.hidden=!panel.hidden;document.querySelector('main').classList.toggle('inspector-hidden',panel.hidden);el('toggle-inspector').setAttribute('aria-expanded',String(!panel.hidden));};el('refresh').onclick=()=>{busy=true;buttons();send('refresh');};el('open').onclick=()=>send('open');el('build').onclick=()=>{if(el('build').disabled)return;receiveQuestion.rememberFocus(el('build'));busy=true;status('Generating code…');buttons();send('build');};busy=true;buttons();resizeGraph();send('refresh');
</script></body></html>`;}
module.exports={renderCanvas,nodePorts,portOperation,scalarEntries,scalarValue,executionInput,expressionSummary,expressionFields,expressionModeValue,parameterControls,inspectorBounds,inspectorWidth,nodeDataView,acceptsInspection,bindCanvasQuestions,bindInspectorResize,bindMiddlePan,recordedPath};
