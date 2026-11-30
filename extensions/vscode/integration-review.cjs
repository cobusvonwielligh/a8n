// Compatibility adapter for v1 single-file and additive v2 multi-file previews.
// Only host-owned snapshots are used; the webview never supplies paths or patches.
function integrationFiles(preview){
 const supplied=preview.files;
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
 return {file:files[0]?.path??preview.plan?.file,files:files.map(({path,status})=>({path,status})),steps:preview.kind==='persistence-scaffold'?['Browser-local IndexedDB database and observable store','No hosted database, source wiring or data migration','Apply installs new infrastructure files only']:(preview.plan?.steps??[]).map(s=>[s.service,s.method].filter(Boolean).join('.')),...(preview.kind==='persistence-scaffold'?{kind:preview.kind}:{}),passed:preview.verification?.passed===true,diagnostics:preview.verification?.total??0};
}
function reviewText(preview){
 const files=integrationFiles(preview);
 if(files.length===1&&files[0].status==='new')return {language:/\.(?:js|mjs|cjs)$/.test(files[0].path)?'javascript':'typescript',content:files[0].after};
 // Show complete old/new content when the engine does not supply a unified diff.
 if(!files.length)return {language:'plaintext',content:'No pending file changes. Edit the graph to create a new reviewed revision.'};
 const content=files.map(f=>f.diff||['--- '+(f.status==='new'?'/dev/null':f.path),'+++ '+f.path,...(f.before??'').split('\n').map(l=>'-'+l),...f.after.split('\n').map(l=>'+'+l)].join('\n')).join('\n\n');
 return {language:'diff',content};
}
function applySummary(applied,preview){
 if(applied.rolledBack===true)return 'Integration rolled back. No successful application reported.';
 const count=integrationFiles(preview).length;
 if(preview.kind==='persistence-scaffold')return 'Local persistence scaffold installed: '+count+' reviewed files · application wiring still required'+(applied.backup?' · backup retained':'');
 return count===1&&typeof applied.file==='string'?'Integration created: '+applied.file:'Integration applied: '+count+' reviewed files'+(applied.backup?' · backup retained':'');
}
module.exports={integrationFiles,previewSummary,reviewText,applySummary};
