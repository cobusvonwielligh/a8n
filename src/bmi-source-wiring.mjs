// First deliberately narrow, evidence-pinned React source-wiring adapter.
// No model-supplied code or paths. The exact historical BMI source is an
// acceptance target, not a claim that arbitrary React components are supported.
import ts from 'typescript';
import {createHash} from 'node:crypto';
import {readFile,realpath} from 'node:fs/promises';
import {resolve} from 'node:path';
import {hash,invariant,keys} from './util.mjs';
import {indexProject} from './project-index.mjs';
import {loadConfig,createProject,projectDiagnostics} from './native-check.mjs';
import {previewPersistenceScaffold} from './persistence-scaffold.mjs';
import {safeTarget,unifiedDiff,writePatch,withNativeLock,pendingPatches} from './native-patch.mjs';

const APP='src/components/App/App.tsx';
const FORM='src/components/BmiForm/BmiForm.tsx';
const WORKFLOW='src/components/App/bmiWorkflow.a8n.ts';
const MONITOR='src/components/App/bmiMonitor.a8n.ts';
const evidence=Object.freeze({
 [APP]:'a407a6704f132d3377d2b5a4f4c9fa15322e3fc2',
 [FORM]:'cb188856df7988c324dd106b304e0c766f1fa76f',
 'src/types.ts':'fd0843ef878052adb70fa8fe1beb24bed3c11b33',
 'src/helpers/localStorage.ts':'d3756c160b5e5fcfeeb91ab66eeeaf1bff8a297a',
 'src/components/Info/Info.tsx':'d2bdd811682ace9703b820d50aebe4254ba8cf57'
});
const sourceBlob=text=>{
 const bytes=Buffer.from(text.replace(/\r\n/g,'\n'),'utf8');
 return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
};
function exact(path,text){
 invariant(sourceBlob(text)===evidence[path],'E2941','BMI source differs from the verified adapter contract; no automatic edits were made',{file:path});
}
function one(sf,predicate){
 const matches=[];
 const visit=n=>{if(predicate(n))matches.push(n);ts.forEachChild(n,visit);};visit(sf);
 invariant(matches.length===1,'E2941','BMI source anchor is missing or ambiguous',{file:sf.fileName});
 return matches[0];
}
function variable(sf,name){
 return one(sf,n=>ts.isVariableDeclaration(n)&&ts.isIdentifier(n.name)&&n.name.text===name);
}
function statement(sf,name){
 const node=variable(sf,name).parent.parent;
 invariant(ts.isVariableStatement(node),'E2941','Expected a variable statement');
 return node;
}
function editFile(path,text,makeEdits){
 exact(path,text);
 const sf=ts.createSourceFile(path,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 invariant(!sf.parseDiagnostics.length,'E2941','Cannot parse BMI source');
 const nl=text.includes('\r\n')?'\r\n':'\n',edits=[];
 const replace=(node,value)=>edits.push({start:node.getStart(sf),end:node.end,value});
 const insert=(pos,value)=>edits.push({start:pos,end:pos,value});
 makeEdits(sf,replace,insert);
 let previous=text.length;
 for(const e of edits.sort((a,b)=>b.start-a.start||b.end-a.end)){
  invariant(e.start<=e.end&&e.end<=previous,'E2941','Overlapping BMI source edits');
  text=text.slice(0,e.start)+e.value.replace(/\n/g,nl)+text.slice(e.end);
  previous=e.start;
 }
 invariant(!ts.createSourceFile(path,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX).parseDiagnostics.length,'E2941','Generated BMI source is invalid');
 return text;
}
export function rewriteBmiSources(app,form,{hook='./bmi-history-v1-react.a8n',workflow='./bmiWorkflow.a8n'}={}){
 return {
  app:editFile(APP,app,(sf,replace,insert)=>{
   const oldImport=one(sf,n=>ts.isImportDeclaration(n)&&n.moduleSpecifier.text==='../../helpers/localStorage');
   replace(oldImport,"import { useLocalRecords } from '"+hook+"';\nimport { EMPTY_BMI_SNAPSHOT, decodeBmiSnapshot, readBmiLegacy, addBmi, deleteBmi, undoBmi } from '"+workflow+"';");
   const typeImport=one(sf,n=>ts.isImportDeclaration(n)&&n.moduleSpecifier.text==='../../types');
   replace(typeImport,"import { BmiFormValues } from '../../types';");
   replace(statement(sf,'initialState'),'const { records, status, error, replace, reload } = useLocalRecords(decodeBmiSnapshot, readBmiLegacy);');
   const state=one(sf,n=>ts.isVariableStatement(n)&&n.declarationList.declarations.some(d=>ts.isArrayBindingPattern(d.name)&&d.name.elements[0]?.name?.text==='state'));
   replace(state,'const current = records[0] || EMPTY_BMI_SNAPSHOT;\n  const state = current.entries;');
   const write=one(sf,n=>ts.isExpressionStatement(n)&&ts.isCallExpression(n.expression)&&ts.isIdentifier(n.expression.expression)&&n.expression.expression.text==='storeData'&&n.expression.arguments[0]?.text==='data');
   replace(write,'');
   replace(variable(sf,'handleChange').initializer,"(val: BmiFormValues) => {\n    if (status !== 'ready') return Promise.resolve(false);\n    return replace([addBmi(current, val, uuidv4())]);\n  }");
   replace(variable(sf,'handleDelete').initializer,"(id: string) => {\n    if (status === 'ready') void replace([deleteBmi(current, id)]);\n  }");
   replace(variable(sf,'handleUndo').initializer,"() => {\n    if (status === 'ready' && current.undo !== null) void replace([undoBmi(current)]);\n  }");
   const bmiForm=one(sf,n=>ts.isJsxSelfClosingElement(n)&&n.tagName.getText(sf)==='BmiForm');
   replace(bmiForm,"<BmiForm change={handleChange} busy={status !== 'ready'} />\n          <div role='status' className='white-text'>{status === 'loading' ? 'Loading local records' : status === 'saving' ? 'Saving local records' : status === 'ready' ? 'Local records ready' : 'Local records unavailable'}</div>\n          {error && <div role='alert' className='white-text'>{error} <button type='button' onClick={reload}>Reload local records</button></div>}");
   const condition=one(sf,n=>ts.isBinaryExpression(n)&&n.getText(sf)==="getData('lastState') !== null");
   replace(condition,'current.undo !== null');
   const undo=one(sf,n=>ts.isJsxOpeningElement(n)&&n.tagName.getText(sf)==='button'&&n.attributes.properties.some(a=>ts.isJsxAttribute(a)&&a.name.getText(sf)==='onClick'&&a.initializer?.getText(sf)==='{handleUndo}'));
   insert(undo.end-1," disabled={status !== 'ready'}");
  }),
  form:editFile(FORM,form,(sf,replace,insert)=>{
   const imports=one(sf,n=>ts.isNamedImports(n)&&n.elements.some(e=>e.name.text==='useState'));
   replace(imports,'{ useState, useRef }');
   const change=one(sf,n=>ts.isPropertySignature(n)&&n.name.getText(sf)==='change');
   replace(change,'change: (values: BmiFormValues) => void | Promise<boolean>;\n\tbusy?: boolean;');
   const props=one(sf,n=>ts.isObjectBindingPattern(n)&&n.elements.some(e=>e.name.getText(sf)==='change'));
   replace(props,'{ change, busy = false }');
   const state=one(sf,n=>ts.isVariableStatement(n)&&n.declarationList.declarations.some(d=>ts.isArrayBindingPattern(d.name)&&d.name.elements[0]?.name?.text==='state'));
   insert(state.end,'\n\tconst pending = useRef(false);');
   replace(variable(sf,'handleSubmit').initializer,"async () => {\n\t\tif (busy || pending.current) return;\n\t\tpending.current = true;\n\t\ttry {\n\t\t\tconst result = change(state);\n\t\t\tif (result === undefined || await result) setState(initialValues);\n\t\t} finally { pending.current = false; }\n\t}");
   for(const id of ['weight','height']){
    const input=one(sf,n=>ts.isJsxSelfClosingElement(n)&&n.tagName.getText(sf)==='input'&&n.attributes.properties.some(a=>ts.isJsxAttribute(a)&&a.name.getText(sf)==='id'&&a.initializer?.text===id));
    insert(input.end-2,'disabled={busy} ');
   }
   const disabled=one(sf,n=>ts.isJsxAttribute(n)&&n.name.getText(sf)==='disabled');
   replace(disabled.initializer,"{busy || state.weight === '' || state.height === ''}");
  })
 };
}

// The verified React application already owns the measurements. Recompute
// the latest entered reading only; do not invent changes or a background job.
export function emitBmiMonitor(){
 return `import { BmiEntry } from '../../types';

export const BMI_CHECK_INTERVAL_MS = 5 * 60 * 1000;
export function latestBmi(entries: ReadonlyArray<BmiEntry>): number | null {
  const entry = entries[entries.length - 1];
  if (!entry || !entry.weight.trim() || !entry.height.trim()) return null;
  const weight = Number(entry.weight), height = Number(entry.height) / 100;
  if (!Number.isFinite(weight) || !Number.isFinite(height) || weight <= 0 || height <= 0) return null;
  const bmi = weight / (height * height);
  return Number.isFinite(bmi) ? bmi : null;
}

export function startBmiMonitor(entries: ReadonlyArray<BmiEntry>, report: (value: number | null) => void): () => void {
  const check = () => report(latestBmi(entries));
  check();
  const timer = window.setInterval(check, BMI_CHECK_INTERVAL_MS);
  return () => window.clearInterval(timer);
}
`;
}
export function rewriteBmiMonitor(app){
 return editFile(APP,app,(sf,replace,insert)=>{
  const typeImport=one(sf,n=>ts.isImportDeclaration(n)&&n.moduleSpecifier.text==='../../types');
  insert(typeImport.end,"\nimport { startBmiMonitor } from './bmiMonitor.a8n';");
  const state=one(sf,n=>ts.isVariableStatement(n)&&n.declarationList.declarations.some(d=>ts.isArrayBindingPattern(d.name)&&d.name.elements[0]?.name?.text==='state'));
  insert(state.end,'\n  const [monitoredBmi, setMonitoredBmi] = useState<number | null>(null);\n  useEffect(() => startBmiMonitor(state, setMonitoredBmi), [state]);');
  const form=one(sf,n=>ts.isJsxSelfClosingElement(n)&&n.tagName.getText(sf)==='BmiForm');
  insert(form.end,"\n          {monitoredBmi !== null && (\n            <div className='card-panel' role={monitoredBmi >= 30 ? 'alert' : 'status'}>\n              Latest BMI: {monitoredBmi.toFixed(2)}\n              {monitoredBmi >= 30 && <strong> — BMI is in the adult obesity screening range. BMI alone is not a diagnosis.</strong>}\n            </div>\n          )}");
 });
}

// One record envelope keeps entries and persistent undo in the same atomic
// database transaction. Pure operations retain the app's original BMI math,
// seven-entry behavior and repeated undo semantics.
export function emitBmiSnapshotWorkflow(){
 return `import { BmiEntry, BmiFormValues } from '../../types';

export interface BmiSnapshot {
  id: 'bmi-history';
  entries: ReadonlyArray<BmiEntry>;
  undo: ReadonlyArray<BmiEntry> | null;
}
export const EMPTY_BMI_SNAPSHOT: BmiSnapshot = { id: 'bmi-history', entries: [], undo: null };

function entries(value: unknown): ReadonlyArray<BmiEntry> {
  if (!Array.isArray(value) || value.length > 10000) throw new Error('Invalid legacy BMI entries');
  const ids = new Set<string>();
  return value.map((item: unknown): BmiEntry => {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) throw new Error('Invalid BMI entry');
    const record = item as { [key: string]: unknown };
    const id = record.id;
    if (typeof id !== 'string' || id.length === 0 || id.length > 200 || ids.has(id) ||
        typeof record.bmi !== 'string' || typeof record.weight !== 'string' ||
        typeof record.height !== 'string' || typeof record.date !== 'string') throw new Error('Invalid BMI entry');
    ids.add(id);
    return item as BmiEntry;
  });
}
export function decodeBmiSnapshot(value: unknown): BmiSnapshot {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid BMI snapshot');
  const record = value as { [key: string]: unknown };
  if (record.id !== 'bmi-history') throw new Error('Invalid BMI snapshot ID');
  return { id: 'bmi-history', entries: entries(record.entries), undo: record.undo === null ? null : entries(record.undo) };
}
export function readBmiLegacy(storage: Pick<Storage, 'getItem'> = localStorage): ReadonlyArray<BmiSnapshot> {
  const read = (key: string): unknown => {
    const raw = storage.getItem(key);
    return raw === null ? null : JSON.parse(raw);
  };
  const data = read('data');
  const undo = read('lastState');
  return [{ id: 'bmi-history', entries: data === null ? [] : entries(data), undo: undo === null ? null : entries(undo) }];
}
export function addBmi(snapshot: BmiSnapshot, val: BmiFormValues, id: string): BmiSnapshot {
  const heightInM = Number(val.height) / 100;
  const entry: BmiEntry = { ...val, bmi: (Number(val.weight) / (heightInM * heightInM)).toFixed(2), id };
  let next = [...snapshot.entries, entry];
  if (next.length > 7) next = next.slice(1, next.length);
  return { ...snapshot, entries: next };
}
export function deleteBmi(snapshot: BmiSnapshot, id: string): BmiSnapshot {
  return { ...snapshot, entries: snapshot.entries.filter(item => item.id !== id), undo: snapshot.entries };
}
export function undoBmi(snapshot: BmiSnapshot): BmiSnapshot {
  return snapshot.undo === null ? snapshot : { ...snapshot, entries: snapshot.undo };
}
`;
}
// Only offer the bounded adapter after validating the live source evidence.
// No source bodies or hashes are sent to the model.
export async function bmiSourceWiringAvailable(root,index,{signal}={}){
 signal?.throwIfAborted();
 if(index.scope!=='git')return false;
 root=await realpath(root);
 for(const path of Object.keys(evidence)){
  signal?.throwIfAborted();
  const indexed=index.files.find(f=>f.path===path);
  if(!indexed)return false;
  try{
   const before=await readFile(await safeTarget(root,path,{exists:true}),'utf8');
   if(hash(before)!==indexed.hash||sourceBlob(before)!==evidence[path])return false;
  }catch(error){
   signal?.throwIfAborted();
   if(error.code==='E2945'||error.code==='ENOENT'||error.code==='EACCES'||error.code==='EPERM')return false;
   throw error;
  }
 }
 signal?.throwIfAborted();
 return true;
}
function normalize(request){
 keys(request,['version','kind'],'BMI source wiring');
 invariant(request.version===1&&['bmi-react-local','bmi-react-monitor'].includes(request.kind),'E2941','Explicitly select a verified BMI browser-local integration');
 return {version:1,kind:request.kind};
}
async function inspect(root,request,{signal}={}){
 signal?.throwIfAborted();
 const plan=normalize(request),index=await indexProject(root);
 invariant(index.scope==='git','E2945','BMI wiring requires an indexed Git project');
 const originals=new Map();
 for(const path of Object.keys(evidence)){
  const indexed=index.files.find(f=>f.path===path);
  invariant(indexed,'E2945','Required BMI source is absent from the project index',{file:path});
  const before=await readFile(await safeTarget(root,path,{exists:true}),'utf8');
  invariant(hash(before)===indexed.hash,'E2943','BMI source changed during preview',{file:path});
  exact(path,before);originals.set(path,before);
 }
 if(plan.kind==='bmi-react-monitor'){
  const after=rewriteBmiMonitor(originals.get(APP)),source=emitBmiMonitor();
  await safeTarget(root,MONITOR,{exists:false});
  const before=originals.get(APP),files=[{path:MONITOR,status:'new',role:'workflow',after:source,hash:{after:hash(source)},diff:unifiedDiff(MONITOR,null,source)},{path:APP,status:'modified',role:'application',before,after,hash:{before:hash(before),after:hash(after)},diff:unifiedDiff(APP,before,after)}];
  invariant(!(await pendingPatches(root)).some(p=>p.files.some(f=>files.some(x=>x.path===f.path))),'E2943','Recover interrupted application changes before previewing again');
  const config=loadConfig(root,{files:index.files.map(f=>f.path)}),overlays=new Map(files.map(f=>[resolve(root,f.path),f.after]));
  const verification=projectDiagnostics(createProject(root,overlays,{config}),root),revision=hash({root,plan,files:files.map(f=>[f.path,f.hash]),config:config.configText});
  signal?.throwIfAborted();
  return {plan,files,revision,verification,semantics:{kind:'browser-monitor',scope:'mounted-page',intervalMs:300000,remote:false},review:['Recheck the latest BMI on mount and every 5 minutes','Refresh on entry changes; clean up the timer','Alert at BMI ≥ 30 (adult screening range)','Keep the chart, history, undo and storage unchanged; no background service']};
 }
 const scaffold=await previewPersistenceScaffold(root,{version:1,kind:'indexeddb',anchor:APP,language:'typescript',namespace:'bmi-calculator',collection:'bmi-history-v1',binding:'react',naming:'tagged'},{signal});
 const hook='./'+scaffold.files[1].path.split('/').pop().replace(/\.ts$/,'');
 const edited=rewriteBmiSources(originals.get(APP),originals.get(FORM),{hook});
 const after=emitBmiSnapshotWorkflow();
 await safeTarget(root,WORKFLOW,{exists:false});
 const files=[...scaffold.files,{path:WORKFLOW,status:'new',role:'workflow',after,hash:{after:hash(after)},diff:unifiedDiff(WORKFLOW,null,after)}];
 for(const [path,after] of [[APP,edited.app],[FORM,edited.form]]){
  const before=originals.get(path);
  files.push({path,status:'modified',role:'application',before,after,hash:{before:hash(before),after:hash(after)},diff:unifiedDiff(path,before,after)});
 }
 invariant(!(await pendingPatches(root)).some(p=>p.files.some(f=>files.some(x=>x.path===f.path))),'E2943','Recover interrupted application changes before previewing again');
 const config=loadConfig(root,{files:index.files.map(f=>f.path)});
 const overlays=new Map(files.map(f=>[resolve(root,f.path),f.after]));
 const verification=projectDiagnostics(createProject(root,overlays,{config}),root);
 const revision=hash({root,plan,scaffold:scaffold.revision,files:files.map(f=>[f.path,f.hash]),config:config.configText});
 signal?.throwIfAborted();
 return {plan,files,revision,verification,semantics:scaffold.semantics,review:[
  'Browser-local IndexedDB only; no hosted database or synchronization',
  'Import existing data and lastState without modifying their legacy storage bytes',
  'Store entries and undo together; preserve BMI calculation, chart and retention',
  'Connect the original React App and form; retain submitted values on rejected saves',
  'Only the verified BMI source revision is supported; existing workflow selection is not changed'
 ]};
}
export async function previewBmiSourceWiring(root,request,options={}){
 return inspect(await realpath(root),request,options);
}
export async function applyBmiSourceWiring(root,request,revision,{signal,onWritten,onStage}={}){
 invariant(typeof revision==='string'&&/^[a-f0-9]{64}$/.test(revision),'E2943','A reviewed BMI source revision is required');
 root=await realpath(root);
 return withNativeLock(root,async()=>{
  const p=await inspect(root,request,{signal});
  invariant(p.revision===revision,'E2943','BMI project changed since review; preview again');
  invariant(p.verification.passed,'E2941','BMI source preview did not pass project verification');
  signal?.throwIfAborted();
  const result=await writePatch(root,revision,p.files,{onWritten,onStage:async stage=>{
   await onStage?.(stage);
   // Stop immediately at a write boundary; never cancel the rollback steps.
   if(stage.startsWith('file:')||stage==='written')signal?.throwIfAborted();
  },verify:async()=>{
   signal?.throwIfAborted();
   const index=await indexProject(root),config=loadConfig(root,{files:index.files.map(f=>f.path)});
   for(const f of p.files){
    const actual=await readFile(await safeTarget(root,f.path,{exists:true}),'utf8');
    invariant(hash(actual)===f.hash.after,'E2943','BMI source changed during apply',{file:f.path});
   }
   for(const path of Object.keys(evidence)){
    if(p.files.some(f=>f.path===path))continue;
    exact(path,await readFile(await safeTarget(root,path,{exists:true}),'utf8'));
   }
   const fileNames=[...new Set([...config.fileNames,...p.files.map(f=>resolve(root,f.path))])];
   const verification=projectDiagnostics(createProject(root,new Map(),{config:{...config,fileNames}}),root);
   signal?.throwIfAborted();return verification;
  }});
  return {revision,files:p.files.map(f=>({path:f.path,status:f.status,hash:f.hash})),semantics:p.semantics,backup:result.backup,verification:result.verification};
 });
}
