// Compatibility adapter for v1 single-file and additive v2 multi-file previews.
// Only host-owned snapshots are used; the webview never supplies paths or patches.
function integrationFiles(preview){
 const supplied=preview.files;
 if(preview.kind==='partial-native'&&Array.isArray(supplied)&&!supplied.length)return [];
 const files=Array.isArray(supplied)&&(supplied.length||preview.update)?supplied:[{path:preview.plan?.file,status:'new',after:preview.code}];
 if(files.length>100)throw new Error('Integration preview contains too many files.');
 const seen=new Set();
 return files.map(f=>{
  if(typeof f.path!=='string'||!f.path||f.path.includes('\\')||f.path.includes(':')||f.path.split('/').some(p=>!p||p==='.'||p==='..')||seen.has(f.path)||!['new','modified'].includes(f.status)||typeof f.after!=='string'||(f.status==='modified'&&typeof f.before!=='string'))throw new Error('Invalid integration file preview.');
  seen.add(f.path);return {path:f.path,status:f.status,after:f.after,before:f.before,diff:typeof f.diff==='string'?f.diff:undefined};
 });
}
function previewSummary(preview){
 const files=integrationFiles(preview);
 if(preview.kind==='partial-native')return {kind:preview.kind,file:'Incomplete integration · nothing applied',files:files.map(({path,status})=>({path,status})),steps:preview.review??[],passed:false,diagnostics:preview.verification.total,partial:preview.partial};
 if(preview.plan?.kind==='bmi-react-monitor')return {file:files[0]?.path,files:files.map(({path,status})=>({path,status})),kind:preview.kind,steps:preview.review??[],passed:preview.verification?.passed===true,diagnostics:preview.verification?.total??0};
 if(preview.kind==='bmi-source-wiring')return {file:files[0]?.path,files:files.map(({path,status})=>({path,status})),kind:preview.kind,steps:['Browser-local IndexedDB only; no hosted database or synchronization','Migrate existing BMI entries and undo when the app first runs; retain legacy data','Connect the existing App and form in one reviewed transaction','Applying modifies source files; it does not run the application or migrate live records immediately'],passed:preview.verification?.passed===true,diagnostics:preview.verification?.total??0};
 return {file:files[0]?.path??preview.plan?.file,files:files.map(({path,status})=>({path,status})),steps:preview.kind==='persistence-scaffold'?['Browser-local IndexedDB database and observable store','No hosted database, source wiring or data migration','Apply installs new infrastructure files only']:(preview.plan?.steps??[]).map(s=>[s.service,s.method].filter(Boolean).join('.')),...(preview.kind==='persistence-scaffold'?{kind:preview.kind}:{}),passed:preview.verification?.passed===true,diagnostics:preview.verification?.total??0};
}
function reviewText(preview){
 const files=integrationFiles(preview);
 if(preview.kind==='partial-native')return {language:'plaintext',content:['INCOMPLETE INTEGRATION — READ ONLY. Do not execute or apply this subset.',...(preview.review??[]),...files.map(f=>'\nTypechecked prefix preview: '+f.path+'\n'+f.after)].join('\n')};
 if(files.length===1&&files[0].status==='new')return {language:/\.(?:js|mjs|cjs)$/.test(files[0].path)?'javascript':'typescript',content:files[0].after};
 // Show complete old/new content when the engine does not supply a unified diff.
 if(!files.length)return {language:'plaintext',content:'No pending file changes. Edit the graph to create a new reviewed revision.'};
 const content=files.map(f=>f.diff||['--- '+(f.status==='new'?'/dev/null':f.path),'+++ '+f.path,...(f.before??'').split('\n').map(l=>'-'+l),...f.after.split('\n').map(l=>'+'+l)].join('\n')).join('\n\n');
 return {language:'diff',content};
}
function applySummary(applied,preview){
 if(applied.rolledBack===true)return 'Integration rolled back. No successful application reported.';
 const count=integrationFiles(preview).length;
 if(preview.plan?.kind==='bmi-react-monitor')return 'BMI monitor applied: '+count+' reviewed files · open the app to check the scheduled alert'+(applied.backup?' · backup retained':'');
 if(preview.kind==='bmi-source-wiring')return 'BMI source wiring applied: '+count+' reviewed files · run the application to verify local persistence'+(applied.backup?' · backup retained':'');
 if(preview.kind==='persistence-scaffold')return 'Local persistence scaffold installed: '+count+' reviewed files · application wiring still required'+(applied.backup?' · backup retained':'');
 return count===1&&typeof applied.file==='string'?'Integration created: '+applied.file:'Integration applied: '+count+' reviewed files'+(applied.backup?' · backup retained':'');
}
// Bounded local-only review snapshots. Large changes remain available in the
// existing full review editor; no partial excerpt is represented as a full diff.
const reviewMemo=new WeakMap();
function inlineReview(preview){
 if(reviewMemo.has(preview))return reviewMemo.get(preview);
 let budget=64000;
 const entries=integrationFiles(preview).map(f=>{
  const diff=f.diff||null;
  const source=diff??f.after;
  const limit=Math.min(8000,budget);
  const lines=source.split('\n');
  const excerpt=lines.slice(0,160).join('\n').slice(0,limit);
  budget-=excerpt.length;
  let added=null,removed=null;
  if(diff){added=0;removed=0;let hunk=false;for(const line of lines){
   if(line.startsWith('@@')){hunk=true;continue;}
   if(!hunk)continue;
   if(line.startsWith('+'))added++;
   else if(line.startsWith('-'))removed++;
  }}
  else if(f.status==='new'){added=f.after?f.after.split('\n').length-(f.after.endsWith('\n')?1:0):0;removed=0;}
  return {path:f.path,status:f.status,added,removed,format:diff?'diff':'source',excerpt,truncated:excerpt.length<source.length};
 });
 const result={revision:preview.revision??null,entries};
 reviewMemo.set(preview,result);return result;
}
module.exports={integrationFiles,previewSummary,reviewText,applySummary,inlineReview};
