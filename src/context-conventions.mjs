// Architectural convention discovery. Every convention is a count over indexed
// evidence with an explicit confidence; with no evidence the value is null.
// Original implementation; no inference beyond the counted observations.
import { posix } from 'node:path';
const ROLE_SUFFIXES=['service','controller','module','dto','entity','repository','store','guard','interceptor','pipe','filter','middleware','resolver','gateway','schema','route','routes','router','handler','model','util','utils','helper','types','config','workflow','hook','composable','provider','processor','strategy','factory','mapper','client','adapter','validator'];
const CLASS_SUFFIXES=['Service','Controller','Module','Dto','Entity','Repository','Store','Guard','Interceptor','Pipe','Filter','Middleware','Resolver','Gateway','Provider','Processor','Client','Adapter','Workflow'];
const LAYER_DIRS=new Set(['services','controllers','modules','dtos','entities','repositories','stores','guards','middleware','middlewares','routes','routers','handlers','models','schemas','utils','helpers','hooks','composables','providers','workflows','validators','adapters','clients']);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
function confidence(count,total){if(!total||!count)return 'none';const r=count/total;return r>=.8&&count>=3?'high':r>=.6&&count>=2?'medium':'low';}
const pick=(counts)=>{const e=Object.entries(counts).filter(([,n])=>n>0).sort((a,b)=>b[1]-a[1]||cmp(a[0],b[0]));const total=e.reduce((n,[,c])=>n+c,0);return e.length?{value:e[0][0],count:e[0][1],total,confidence:confidence(e[0][1],total),counts:Object.fromEntries(e)}:{value:null,count:0,total:0,confidence:'none',counts:{}};};
const stem=p=>posix.basename(p).replace(/\.[cm]?[jt]sx?$/i,'');
function caseOf(name){if(/^[a-z0-9]+$/.test(name))return null;if(/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(name))return 'kebab';if(/^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(name))return 'snake';if(/^[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*$/.test(name))return 'camel';if(/^[A-Z][A-Za-z0-9]*$/.test(name))return 'pascal';return null;}
const roleOf=p=>{const parts=stem(p).split('.');return parts.length>1&&ROLE_SUFFIXES.includes(parts.at(-1).toLowerCase())?parts.at(-1).toLowerCase():null;};
// files: index file records. specs: spec/test paths from the same listing (paths only).
export function discoverConventions(files,{specs=[],testRunner=null}={}){
 const paths=files.map(f=>f.path).sort();
 const naming={},suffix=new Map(),dirRoles=new Map();
 for(const p of paths){
  const base=stem(p).split('.')[0],c=caseOf(base);if(c)naming[c]=(naming[c]??0)+1;
  const role=roleOf(p);if(role){const s=suffix.get(role)??{suffix:role,count:0,examples:[]};s.count++;if(s.examples.length<3)s.examples.push(p);suffix.set(role,s);const d=posix.dirname(p);if(!dirRoles.has(d))dirRoles.set(d,new Set());dirRoles.get(d).add(role);}
 }
 const featureDirs=[...dirRoles].filter(([,r])=>r.size>=2).map(([d])=>d).sort();
 const layerFiles=paths.filter(p=>posix.dirname(p).split('/').some(s=>LAYER_DIRS.has(s.toLowerCase())));
 const layout=pick({feature:featureDirs.length,layer:new Set(layerFiles.map(p=>posix.dirname(p))).size});
 // Where DTO files live relative to their feature.
 const dtoFiles=paths.filter(p=>roleOf(p)==='dto'||/(?:^|\/)dtos?\//i.test(p));
 const dto=pick({'feature/dto':dtoFiles.filter(p=>/\/dtos?\//i.test(p)&&posix.dirname(posix.dirname(p))!=='.'&&!/^(?:src\/)?dtos?\//i.test(p)).length,'shared/dto':dtoFiles.filter(p=>/^(?:src\/)?dtos?\//i.test(p)).length,'beside-feature':dtoFiles.filter(p=>!/\/?dtos?\//i.test(p)).length});
 const specList=[...new Set(specs)].sort();
 const specSuffix=pick({'.spec':specList.filter(p=>/\.spec\.[cm]?[jt]sx?$/i.test(p)).length,'.test':specList.filter(p=>/\.test\.[cm]?[jt]sx?$/i.test(p)).length});
 const known=new Set(paths);
 const colocated=specList.filter(p=>known.has(p.replace(/\.(?:spec|test)(\.[cm]?[jt]sx?)$/i,'$1'))).length;
 const separateSpecs=specList.filter(p=>/^(?:test|tests|__tests__|spec)\//i.test(p)||/\/__tests__\//.test(p));
 const specPlacement=pick({colocated,separate:separateSpecs.length});
 const testDirectories=pick(Object.fromEntries([...new Set(separateSpecs.map(p=>posix.dirname(p)))].map(d=>[d,separateSpecs.filter(p=>posix.dirname(p)===d).length])));
 const ext={'.js':0,none:0,'.ts':0},aliases=new Map();
 for(const f of files)for(const i of f.architecture?.imports??[]){const m=i.module;if(typeof m!=='string')continue;if(/^\.\.?\//.test(m)){if(/\.[cm]?js$/.test(m))ext['.js']++;else if(/\.[cm]?tsx?$/.test(m))ext['.ts']++;else ext.none++;}else{const a=m.match(/^([@~][^/]*)\//)?.[1];if(a&&(a==='@'||a==='~'||!/^@[a-z0-9-]+$/.test(a)||known.has(a)))aliases.set(a+'/',(aliases.get(a+'/')??0)+1);}}
 const classes=new Map();let classTotal=0;
 for(const f of files)for(const s of f.symbols??[])if(s.kind==='class'){classTotal++;const sfx=CLASS_SUFFIXES.find(x=>s.name.endsWith(x)&&s.name.length>x.length);if(sfx)classes.set(sfx,(classes.get(sfx)??0)+1);}
 const modules=files.flatMap(f=>(f.symbols??[]).filter(s=>s.module).map(s=>({file:f.path,name:s.name,providers:s.module.providers.length}))).sort((a,b)=>cmp(a.file,b.file));
 const roots=pick(Object.fromEntries([...new Set(paths.map(p=>p.includes('/')?p.split('/')[0]:'.'))].map(r=>[r,paths.filter(p=>(p.includes('/')?p.split('/')[0]:'.')===r).length])));
 return {
  version:1,files:paths.length,sourceRoot:roots,
  naming:{case:pick(naming),suffixes:[...suffix.values()].sort((a,b)=>b.count-a.count||cmp(a.suffix,b.suffix)).slice(0,20)},
  layout:{...layout,featureDirs:featureDirs.slice(0,20)},
  dto:{...dto,examples:dtoFiles.slice(0,3)},
  specs:{suffix:specSuffix,placement:specPlacement,directory:testDirectories,count:specList.length,runner:testRunner},
  imports:{relativeExtension:pick(ext),aliases:[...aliases].map(([prefix,count])=>({prefix,count})).sort((a,b)=>b.count-a.count||cmp(a.prefix,b.prefix)).slice(0,10)},
  classSuffixes:{total:classTotal,counts:[...classes].map(([suffix,count])=>({suffix,count})).sort((a,b)=>b.count-a.count||cmp(a.suffix,b.suffix))},
  modules:modules.slice(0,40)
 };
}
const kebab=s=>String(s??'').replace(/([a-z0-9])([A-Z])/g,'$1-$2').replace(/[_\s]+/g,'-').toLowerCase();
const styled=(feature,style)=>style==='camel'?feature.replace(/-([a-z0-9])/g,(_,c)=>c.toUpperCase()):style==='snake'?feature.replace(/-/g,'_'):style==='pascal'?feature.replace(/(^|-)([a-z0-9])/g,(_,__,c)=>c.toUpperCase()):feature;
// Pure placement helper: {kind:'workflow'|'spec'|'provider', feature, target?}
// -> {path, evidence[], confidence, exists}. Never touches the file system.
export function suggestPlacement(index,{kind,feature,target}={}){
 const c=index?.conventions??discoverConventions(index?.files??[]);
 const f=kebab(feature);
 if(!['workflow','spec','provider','module'].includes(kind)||!/^[a-z][a-z0-9-]{0,40}$/.test(f))return {path:null,evidence:['Invalid placement request'],confidence:'none',exists:false};
 const known=new Set((index?.files??[]).map(x=>x.path)),evidence=[];
 const style=c.naming.case.value??'kebab';
 if(c.naming.case.value)evidence.push(`file names are ${style}-case (${c.naming.case.count}/${c.naming.case.total})`);
 const dotted=c.naming.suffixes.reduce((n,s)=>n+s.count,0);
 if(dotted)evidence.push(`role suffixes such as .${c.naming.suffixes[0].suffix}.ts (${dotted} files)`);
 const ext=c.imports.relativeExtension.value==='.js'||c.imports.relativeExtension.value==='.ts'?'.ts':'.ts';
 if(kind==='spec'){
  const sfx=c.specs.suffix.value??'.spec',base=typeof target==='string'&&known.has(target)?target:null;
  if(c.specs.suffix.value)evidence.push(`specs use ${sfx} (${c.specs.suffix.count}/${c.specs.suffix.total})`);
  if(!base)return {path:null,evidence:[...evidence,'spec placement needs an indexed target file'],confidence:'none',exists:false};
  const colocated=c.specs.placement.value!=='separate';evidence.push(c.specs.placement.value?`specs are ${c.specs.placement.value} (${c.specs.placement.count}/${c.specs.placement.total})`:'no spec placement evidence; defaulting to colocated');
  const p=colocated?base.replace(/(\.[cm]?[jt]sx?)$/i,sfx+'$1'):'test/'+posix.basename(base).replace(/(\.[cm]?[jt]sx?)$/i,sfx+'$1');
  return {path:p,evidence,confidence:c.specs.placement.confidence,exists:known.has(p)};
 }
 if(kind==='module'){
  // Prefer the existing @Module class for the feature; registration edits go there.
  const hit=c.modules.filter(m=>posix.basename(posix.dirname(m.file)).toLowerCase()===f||kebab(m.name.replace(/Module$/,''))===f).sort((a,b)=>cmp(a.file,b.file))[0];
  if(hit)return {path:hit.file,symbol:hit.name,evidence:[...evidence,`existing @Module class ${hit.name} with ${hit.providers} providers`],confidence:'high',exists:true};
  if(!c.modules.length)return {path:null,evidence:[...evidence,'no @Module classes indexed'],confidence:'none',exists:false};
 }
 const role=kind==='workflow'?'workflow':kind==='module'?'module':(c.naming.suffixes.find(s=>s.suffix==='service')?'service':'provider');
 const dir=c.layout.featureDirs.find(d=>posix.basename(d).toLowerCase()===f||kebab(posix.basename(d))===f);
 let folder;
 if(dir){folder=dir;evidence.push(`existing feature directory ${dir}`);}
 else if(c.layout.value==='layer'){const root=c.sourceRoot.value&&c.sourceRoot.value!=='.'?c.sourceRoot.value+'/':'';folder=root+(kind==='workflow'?'workflows':'services');evidence.push(`layered layout (${c.layout.count}/${c.layout.total} directories)`);}
 else{const root=c.sourceRoot.value&&c.sourceRoot.value!=='.'?c.sourceRoot.value+'/':'';folder=root+styled(f,style);evidence.push(c.layout.value?`feature-directory layout (${c.layout.count}/${c.layout.total})`:'no layout evidence; using a new feature directory');}
 const name=styled(f,style)+(dotted||kind==='workflow'?'.'+role:(style==='pascal'?'Service':'-'+role));
 const p=folder+'/'+name+ext;
 return {path:p,evidence,confidence:dir?(c.naming.case.confidence==='none'?'medium':c.naming.case.confidence):c.layout.confidence==='none'?'low':c.layout.confidence,exists:known.has(p)};
}

// A new workflow is not indexed yet. Use measured conventions without requiring
// an existing source file of the same name. Existing tracked specs never move.
export function nativeSpecPlacement(index, file, trackedPath) {
 const c=index.conventions, fallback=file.replace(/\.ts$/,'.spec.ts');
 if(trackedPath)return {path:trackedPath,confidence:'high',evidence:['Preserve tracked integration spec path']};
 const evidence=[],suffix=c?.specs?.suffix;
 const extension=suffix?.value&&Object.values(suffix.counts??{}).filter(n=>n===suffix.count).length===1?suffix.value:'.spec';
 const basename=posix.basename(file).replace(/\.ts$/,extension+'.ts');
 if(suffix?.value===extension)evidence.push('Existing tests use '+extension+' ('+suffix.count+'/'+suffix.total+')');
 const layout=c?.specs?.placement,dir=c?.specs?.directory;
 const unique=choice=>choice?.value&&Object.values(choice.counts??{}).filter(n=>n===choice.count).length===1;
 if(unique(layout)&&layout.value==='separate'&&unique(dir)&&dir.count===dir.total){
   evidence.push('Existing separate tests are in '+dir.value);
   return {path:posix.join(dir.value,basename),confidence:layout.confidence,evidence};
 }
 const path=posix.join(posix.dirname(file),basename);
 evidence.push(path===fallback&&!layout?.value?'No placement evidence; colocate spec with workflow':'Colocate with workflow; separate test directory is not unambiguous');
 return {path,confidence:layout?.value==='colocated'?layout.confidence:'low',evidence};
}

// Share measured counts and only directory/module evidence from already
// retrieved declarations. No extra source bodies, test bodies or unseen paths.
export function nativeStructureContext(index, context) {
 const c=index.conventions;
 const summary=value=>value?{value:value.value,count:value.count,total:value.total,confidence:value.confidence}:null;
 const items=context.items??[], paths=new Set(items.map(f=>f.path));
 const folders=[...new Set(items.map(f=>posix.dirname(f.path)))].sort().slice(0,20);
 return {layout:summary(c?.layout),naming:summary(c?.naming?.case),
   roleSuffixes:(c?.naming?.suffixes??[]).slice(0,12).map(({suffix,count})=>({suffix,count})),
   relativeImports:summary(c?.imports?.relativeExtension),dtoLayout:summary(c?.dto),
   testSuffix:summary(c?.specs?.suffix),testPlacement:summary(c?.specs?.placement),
   testRunner:c?.specs?.runner??null,existingDirectories:folders,
   modules:(c?.modules??[]).filter(m=>paths.has(m.file)).slice(0,12).map(({file,name,providers})=>({file,name,providers})),
   limited:index.limited===true};
}
