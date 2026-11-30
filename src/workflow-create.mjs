// Reviewed, create-only workflow installation. Folder choices come from local
// repository evidence; model/user-supplied raw paths are never accepted.
import { lstat, realpath, mkdir, rmdir, readFile, unlink, readdir } from 'node:fs/promises';
import { join, dirname, relative, sep } from 'node:path';
import { analyse } from './compiler.mjs';
import { workflowPlacement } from './workflow-placement.mjs';
import { invariant, isObject, hash, writeJson } from './util.mjs';

const info=async p=>{try{return await lstat(p);}catch(e){if(e.code==='ENOENT')return null;throw e;}};
const reserved=/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
function slug(name){
  invariant(typeof name==='string'&&name.trim()&&name.length<=200,'E2400','Supply a workflow name up to 200 characters');
  const value=name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,64).replace(/-+$/,'');
  invariant(value&&!reserved.test(value),'E2400','Choose a usable workflow name');
  return value;
}
async function checkedDirectory(root,dir){
  const s=await info(dir);
  invariant(s?.isDirectory()&&!s.isSymbolicLink()&&await realpath(dir)===dir,'E2800','Workflow directory is missing or redirected');
  const rel=relative(root,dir);
  invariant(rel!=='..'&&!rel.startsWith('..'+sep),'E2800','Workflow directory is outside the workspace');
}
async function makePreview(ws,request,context,state,signal){
  signal?.throwIfAborted();
  invariant(isObject(request)&&Object.keys(request).every(k=>['prompt','candidateId','workflow','revision'].includes(k)),'E2400','Unexpected workflow creation fields');
  invariant(typeof request.prompt==='string'&&request.prompt.trim()&&request.prompt.length<=100000,'E2400','Supply a nonempty prompt');
  invariant(request.candidateId===undefined||typeof request.candidateId==='string','E2400','Choose a placement candidate ID');
  analyse(request.workflow);
  const root=await realpath(ws.root),placement=await workflowPlacement(root,context);
  const chosen=request.candidateId??placement.recommended;
  const candidate=placement.candidates.find(c=>c.id===chosen);
  if(!candidate){
    invariant(request.candidateId===undefined&&placement.requiresSelection,'E2800','Invalid or unavailable workflow placement candidate');
    return {version:1,requiresSelection:true,placement};
  }
  const dir=join(root,...candidate.directory.split('/'));
  await checkedDirectory(root,dirname(dir));
  if(candidate.exists)await checkedDirectory(root,dir);
  const name=slug(request.workflow.name);
  // Reserve case-insensitive names on all platforms so a repository created
  // on Linux can still be checked out on Windows or case-insensitive macOS.
  const existing = candidate.exists ? await readdir(dir) : [];
  const occupied = new Set(existing.map(value=>value.toLowerCase()));
  let filename;
  for(let i=1;i<=100;i++){
    const f=name+(i===1?'':'-'+i)+'.json';
    if(!occupied.has(f)&&!await info(join(dir,f))){filename=f;break;}
  }
  invariant(filename,'E2401','No unused workflow filename; choose another name');
  const path=candidate.directory+'/'+filename;
  const data={version:1,requiresSelection:false,candidateId:candidate.id,path,createsDirectory:!candidate.exists,previousSelection:state.selected??null,workflowHash:hash(request.workflow),placement};
  return {...data,revision:hash({root,...data,prompt:request.prompt})};
}
export async function previewWorkflowCreation(ws,request,context,{signal}={}){
  invariant(request?.revision===undefined,'E2400','Do not supply a revision when requesting a preview');
  return makePreview(ws,request,context,await ws.read(),signal);
}
export async function applyWorkflowCreation(ws,request,context,{signal}={}){
  invariant(typeof request?.revision==='string'&&/^[a-f0-9]{64}$/.test(request.revision),'E2403','A reviewed creation revision is required');
  return ws.withLock(async()=>{
    const state=await ws.read(),preview=await makePreview(ws,request,context,state,signal);
    invariant(!preview.requiresSelection&&preview.revision===request.revision,'E2811','Workflow placement, contents or selection changed; review a fresh preview');
    const root=await realpath(ws.root),dest=join(root,...preview.path.split('/')),dir=dirname(dest);
    let createdDirectory=false,createdFile=false;
    const contents=JSON.stringify(request.workflow,null,2)+'\n';
    try{
      signal?.throwIfAborted();
      await checkedDirectory(root,dirname(dir));
      if(preview.createsDirectory){await mkdir(dir,{mode:0o700});createdDirectory=true;}
      await checkedDirectory(root,dir);
      // Recheck after directory creation and immediately before publication.
      // Exclusive creation still protects exact-name races; independently
      // created case variants on a case-sensitive FS cannot be locked here.
      const folded=preview.path.split('/').at(-1).toLowerCase();
      invariant(!(await readdir(dir)).some(value=>value.toLowerCase()===folded),'E2811','Workflow filename became occupied; review a fresh preview');
      signal?.throwIfAborted();
      // Atomic, exclusive publication. An independently created destination
      // cannot be overwritten, even between preview and apply.
      await writeJson(dest,request.workflow,{exclusive:true});
      createdFile=true;
      signal?.throwIfAborted();
      state.selected=preview.path;
      await writeJson(ws.file,state);
      return {created:preview.path,selected:preview.path,previousSelection:preview.previousSelection,workflowHash:preview.workflowHash};
    }catch(error){
      // Roll back only our unchanged output; never delete another writer's edit.
      if(createdFile){
        try{
          await checkedDirectory(root,dir);
          const s=await info(dest);
          if(s?.isFile()&&!s.isSymbolicLink()&&await readFile(dest,'utf8')===contents)await unlink(dest);
        }catch{/* Preserve unexpected external changes. */}
      }
      if(createdDirectory){
        try{await checkedDirectory(root,dir);await rmdir(dir);}catch{/* Never remove a non-empty or redirected directory. */}
      }
      throw error;
    }
  });
}
