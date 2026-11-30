import { copyFile, mkdir } from 'node:fs/promises';
import { resolve, dirname, basename, join } from 'node:path';
import { readJson, writeJson, hash, invariant, isObject } from './util.mjs';
import { withWorkflowLock } from './lock.mjs';
import { inspectDraft } from './inspect.mjs';
import { capabilities } from './compiler.mjs';
import { parseValue } from './expressions.mjs';

const validId = s => typeof s==='string' && s.length>0 && s.length<=200;
const forbidden = new Set(['__proto__','constructor','prototype']);
function safeTree(value,depth=0){
  invariant(depth<=32,'E2810','Parameter nesting exceeds 32');
  if(Array.isArray(value)){for(const v of value)safeTree(v,depth+1);}
  else if(isObject(value)){for(const [k,v] of Object.entries(value)){invariant(!forbidden.has(k),'E2810','Unsafe property name');safeTree(v,depth+1);}}
  else invariant(value===null||typeof value==='string'||typeof value==='boolean'||(typeof value==='number'&&Number.isFinite(value)),'E2810','Expected finite JSON value');
}
function graphNodes(w){
  invariant(Array.isArray(w.nodes)&&w.nodes.length<=1000&&isObject(w.connections),'E2810','Invalid workflow');
  const ids=new Set(),names=new Set();
  for(const n of w.nodes){invariant(isObject(n)&&validId(n.id)&&validId(n.name)&&!forbidden.has(n.name)&&!ids.has(n.id)&&!names.has(n.name),'E2810','Editor requires unique stable node IDs and names');ids.add(n.id);names.add(n.name);}
  return w.nodes;
}
export function editorSnapshot(w){const graph=inspectDraft(w);return {...graph,revision:hash(w)};}
export function nodeSnapshot(w,id){const n=graphNodes(w).find(n=>n.id===id);invariant(n,'E2810','Node not found');return {revision:hash(w),id:n.id,name:n.name,type:n.type,typeVersion:n.typeVersion,parameters:structuredClone(n.parameters??{}),position:n.position,disabled:n.disabled===true};}
export function editDraft(original,revision,operations){
  invariant(typeof revision==='string'&&hash(original)===revision,'E2811','Workflow revision changed; refresh before editing');
  invariant(Array.isArray(operations)&&operations.length>0&&operations.length<=100,'E2810','Provide 1–100 edit operations');
  invariant(JSON.stringify(operations).length<=1024*1024,'E2810','Edit payload exceeds 1 MiB');safeTree(operations);
  const w=structuredClone(original);graphNodes(w);
  const find=id=>{const n=w.nodes.find(n=>n.id===id);invariant(n,'E2810','Node not found');return n;};
  for(const op of operations){
    invariant(isObject(op),'E2810','Invalid operation');
    if(op.kind==='move'){
      const n=find(op.id);invariant(Array.isArray(op.position)&&op.position.length===2&&op.position.every(v=>Number.isFinite(v)&&Math.abs(v)<=100000),'E2810','Invalid position');n.position=op.position.map(Math.round);
    }else if(op.kind==='rename'){
      const n=find(op.id),name=op.name,old=n.name;
      invariant(validId(name)&&name.trim()===name&&!/[\x00-\x1f\x7f]/.test(name)&&!forbidden.has(name),'E2810','Enter a valid unique node name');
      if(name===old)continue;
      invariant(!w.nodes.some(x=>x.name===name)&&!Object.hasOwn(w.connections,name)&&!(isObject(w.pinData)&&Object.hasOwn(w.pinData,name)),'E2810','Node name is already in use');
      // In the supported expression grammar every data reference is relative
      // to the current item. Refuse drafts containing opaque executable code
      // or unsupported expressions; rewriting arbitrary n8n JS is unsafe.
      const safeReferences=value=>{
        if(typeof value==='string'&&(value.includes('{{')||value.startsWith('='))){try{parseValue(value);}catch{return false;}}
        if(Array.isArray(value))return value.every(safeReferences);
        if(isObject(value))return Object.values(value).every(safeReferences);
        return true;
      };
      invariant(!Object.keys(w.staticData??{}).length&&w.nodes.every(x=>{
        const type=x.type?.startsWith('n8n-nodes-base.')?x.type.slice('n8n-nodes-base.'.length):'';
        return (type==='stickyNote'||Object.hasOwn(capabilities,type))&&safeReferences(x.parameters??{});
      }),'E2810','Rename cannot safely rewrite references in this unsupported draft; use the full n8n editor');
      n.name=name;
      if(Object.hasOwn(w.connections,old)){w.connections[name]=w.connections[old];delete w.connections[old];}
      for(const ports of Object.values(w.connections))for(const outputs of Object.values(ports))if(Array.isArray(outputs))for(const list of outputs)if(Array.isArray(list))for(const edge of list)if(edge?.node===old)edge.node=name;
      if(isObject(w.pinData)&&Object.hasOwn(w.pinData,old)){w.pinData[name]=w.pinData[old];delete w.pinData[old];}
    }else if(op.kind==='parameters'){
      const n=find(op.id);invariant(isObject(op.parameters),'E2810','Parameters must be an object');n.parameters=structuredClone(op.parameters);
    }else if(op.kind==='disabled'){
      const n=find(op.id);invariant(typeof op.disabled==='boolean','E2810','Invalid disabled value');if(op.disabled)n.disabled=true;else delete n.disabled;
    }else if(op.kind==='add'){
      const n=structuredClone(op.node);invariant(isObject(n)&&validId(n.id)&&validId(n.name)&&!forbidden.has(n.name)&&typeof n.type==='string'&&n.type.startsWith('n8n-nodes-base.')&&Number.isFinite(n.typeVersion)&&n.typeVersion>0&&isObject(n.parameters),'E2810','Add requires a valid built-in node draft');
      invariant(!Object.hasOwn(n,'credentials')&&!Object.hasOwn(n,'webhookId'),'E2810','Configure credentials and webhook IDs in the full n8n editor');
      invariant(Array.isArray(n.position)&&n.position.length===2&&n.position.every(v=>Number.isFinite(v)&&Math.abs(v)<=100000),'E2810','Invalid position');
      invariant(!w.nodes.some(x=>x.id===n.id||x.name===n.name),'E2810','Duplicate node ID or name');w.nodes.push(n);
    }else if(op.kind==='remove'){
      const n=find(op.id);invariant(op.confirm===true,'E2810','Removal requires explicit confirmation');
      w.nodes=w.nodes.filter(x=>x.id!==n.id);delete w.connections[n.name];
      for(const ports of Object.values(w.connections))for(const outputs of Object.values(ports))if(Array.isArray(outputs))for(let i=0;i<outputs.length;i++)if(Array.isArray(outputs[i]))outputs[i]=outputs[i].filter(e=>e?.node!==n.name);
      // Pin data is keyed by node name. Never leave an orphaned pin.
      if(isObject(w.pinData))delete w.pinData[n.name];
    }else if(op.kind==='connect'||op.kind==='disconnect'){
      const a=find(op.source),b=find(op.target);const output=op.output??0,input=op.input??0;
      invariant(a!==b&&Number.isInteger(output)&&output>=0&&output<32&&Number.isInteger(input)&&input>=0&&input<32,'E2810','Invalid connection ports');
      if(op.kind==='disconnect'&&!Object.hasOwn(w.connections,a.name))continue;
      const group=w.connections[a.name]??={};invariant(isObject(group),'E2810','Invalid source connection');if(op.kind==='disconnect'&&!Object.hasOwn(group,'main'))continue;const main=group.main??=[];invariant(Array.isArray(main),'E2810','Invalid main connection');
      if(op.kind==='connect'){while(main.length<=output)main.push([]);invariant(Array.isArray(main[output]),'E2810','Invalid output');if(!main[output].some(e=>e.node===b.name&&e.type==='main'&&e.index===input))main[output].push({node:b.name,type:'main',index:input});}
      else if(Array.isArray(main[output]))main[output]=main[output].filter(e=>!(e.node===b.name&&e.type==='main'&&e.index===input));
    }else invariant(false,'E2810',`Unknown edit operation: ${String(op.kind)}`);
  }
  graphNodes(w);return w;
}
export async function applyEdits(file,{revision,operations}){
  file=resolve(file);return withWorkflowLock(file,async()=>{
    const old=await readJson(file),next=editDraft(old,revision,operations);
    if(hash(old)===hash(next))return {...editorSnapshot(old),backup:null};
    const snapshot = editorSnapshot(next);
    const nextRevision = hash(next);
    const backup = editorBackup(file, nextRevision, revision);
    await mkdir(dirname(backup), { recursive: true, mode: 0o700 });
    // Repeating the same edit after undo can reuse its immutable backup.
    await copyFile(file, backup, 1).catch(error => {
      if (error.code !== 'EEXIST') throw error;
    });
    invariant(hash(await readJson(backup)) === revision && hash(await readJson(file)) === revision,
      'E2811', 'Workflow changed while preparing edit');
    await writeJson(file, next);
    return { ...snapshot, backup, undo: { revision: nextRevision, previous: revision } };
  });
}

function editorBackup(file, revision, previous) {
  const key = hash([basename(file), revision, previous]);
  return join(dirname(file), '.a8n', 'backups', key + '.pre-editor.workflow.json');
}

export async function undoEdit(file, { revision, previous }) {
  invariant([revision, previous].every(value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)),
    'E2810', 'Supply the undo receipt returned by the edit');
  file = resolve(file);
  return withWorkflowLock(file, async () => {
    const restored = await readJson(editorBackup(file, revision, previous));
    invariant(hash(restored) === previous, 'E2811', 'Editor backup changed');
    const snapshot = editorSnapshot(restored);
    invariant(hash(await readJson(file)) === revision, 'E2811', 'Workflow changed since this edit');
    await writeJson(file, restored);
    return snapshot;
  });
}
