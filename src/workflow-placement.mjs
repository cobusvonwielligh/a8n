// Workflow placement is a local, read-only operation. Only existing, verified
// project directories and a literal "workflows" child are considered. A model
// may later select a candidate by ID; it must never supply a filesystem path.
import { lstat, realpath } from 'node:fs/promises';
import { join, dirname, relative, sep, isAbsolute } from 'node:path';

const ignored=new Set(['node_modules','dist','build','coverage','vendor','generated','out','target','tmp','temp','public','assets','fixtures','secrets','credentials','certs','keys']);
const safePath=p=>typeof p==='string'&&p.length<=240&&/^[A-Za-z0-9_@./() -]+$/.test(p)&&p.split('/').every(s=>s&&!s.startsWith('.')&&!ignored.has(s.toLowerCase()));
const info=async p=>{try{return await lstat(p);}catch(e){if(e.code==='ENOENT'||e.code==='ENOTDIR')return null;throw e;}};
const rel=(root,p)=>relative(root,p).split(sep).join('/')||'.';
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const sourcePath=p=>/\.(?:[cm]?[jt]s|[jt]sx|vue|svelte)$/i.test(p);

async function directory(root,p){
 const r=relative(root,p);
 if(isAbsolute(r)||r==='..'||r.startsWith('..'+sep))return false;
 const s=await info(p);
 return !!s?.isDirectory()&&!s.isSymbolicLink()&&await realpath(p)===p;
}
async function packageOf(root,file){
 let dir=dirname(file);
 while(await directory(root,dir)){
  const manifest=join(dir,'package.json'),s=await info(manifest);
  if(s?.isFile()&&!s.isSymbolicLink()&&await realpath(manifest)===manifest)return dir;
  if(dir===root)break;
  dir=dirname(dir);
 }
 return root;
}

export async function workflowPlacement(root,context={items:[]}){
 root=await realpath(root);
 const scopes=new Map(), seen=new Set();
 for(const item of (context.items??[]).slice(0,20)){
  const path=item?.path;
  if(!safePath(path)||seen.has(path))continue;
  seen.add(path);
  const file=join(root,...path.split('/')),s=await info(file);
  if(!s?.isFile()||s.isSymbolicLink()||await realpath(file)!==file)continue;
  const pkg=await packageOf(root,file);
  if(!scopes.has(pkg))scopes.set(pkg,[]);
  scopes.get(pkg).push(path);
 }
 if(!scopes.size)scopes.set(root,[]);
 const candidates=[];
 for(const [pkg,paths] of [...scopes].sort(([a],[b])=>cmp(a,b))){
  const options=new Map();
  const add=async(parent,evidence)=>{
   if(!await directory(root,parent))return;
   const dest=join(parent,'workflows'),s=await info(dest);
   if(s&&!await directory(root,dest))return;
   const folder=rel(root,dest);
   if(!options.has(folder))options.set(folder,{directory:folder,exists:!!s,package:rel(root,pkg),evidence:[evidence]});
   else options.get(folder).evidence.push(evidence);
  };
  // Offer a literal workflows child only beside a verified existing source.
  // Established folders still win; never invent a feature directory.
  for(const path of paths){
   const dir=dirname(join(root,...path.split('/')));
   if(await directory(root,join(dir,'workflows')))await add(dir,'Existing workflows beside retrieved declarations');
   else if(dir!==pkg&&sourcePath(path)&&!rel(pkg,dir).split('/').some(segment=>segment.toLowerCase()==='workflows'))await add(dir,'New workflows child beside verified source: '+path);
  }
  if(await directory(root,join(pkg,'src','workflows')))await add(join(pkg,'src'),'Existing source workflows directory');
  await add(pkg,'Package-root workflows directory');
  const fallback=rel(root,join(pkg,'workflows'));
  const rank=c=>c.exists?0:c.directory===fallback?1:2;
  candidates.push(...[...options.values()].sort((a,b)=>rank(a)-rank(b)||cmp(a.directory,b.directory)));
 }
 const numbered=candidates.map((c,i)=>({id:'w'+(i+1),...c}));
 return {version:1,requiresSelection:scopes.size>1||numbered.length===0,
  recommended:scopes.size===1&&numbered.length?numbered[0].id:null,candidates:numbered,
  scope:'Repository-relative path metadata only; no files or folders created'};
}
