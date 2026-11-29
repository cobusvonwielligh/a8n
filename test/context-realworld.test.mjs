// Opt-in real-world validation (A8N_REALWORLD=1). Fetches a pinned commit of a
// permissively licensed NestJS app into a temp dir; nothing is vendored. Needs
// network access and git. Excluded from default npm test and CI by the skip.
//   Sairyss/domain-driven-hexagon, MIT (LICENSE verified), pinned SHA below.
// A8N_REALWORLD_LISTING=<file> also writes the indexed file/symbol listing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, appendFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { indexProject, resetIndexMemo } from '../src/project-index.mjs';
import { buildSymbolGraph } from '../src/symbol-graph.mjs';
const REPO='https://github.com/Sairyss/domain-driven-hexagon.git',SHA='5c2d15a7e2d69e83dfddf28468ee9f30e02c30de';
const enabled=process.env.A8N_REALWORLD==='1';
const git=(cwd,...args)=>execFileSync('git',['-C',cwd,'-c','advice.detachedHead=false',...args],{encoding:'utf8',timeout:120000,windowsHide:true}).trim();
const PRIMITIVE=new Set(['string','number','boolean','inferred','structured','array','void','any','unknown','object','never']);
test('real-world NestJS repository at a pinned commit: index, resolve and time',{skip:!enabled&&'set A8N_REALWORLD=1 (network) to run',timeout:600000},async t=>{
 const root=await mkdtemp(join(tmpdir(),'a8n-realworld-'));t.after(()=>rm(root,{recursive:true,force:true}));
 git(root,'init','-q');git(root,'remote','add','origin',REPO);git(root,'fetch','-q','--depth','1','origin',SHA);git(root,'checkout','-q','--detach','FETCH_HEAD');
 assert.equal(git(root,'rev-parse','HEAD'),SHA,'checked-out commit is the pinned SHA');
 assert.match(await readFile(join(root,'LICENSE'),'utf8'),/^MIT License/);
 const time=async fn=>{const s=performance.now();const r=await fn();return [r,Math.round(performance.now()-s)];};
 const [cold,coldMs]=await time(()=>indexProject(root));
 resetIndexMemo();const [warm,warmMs]=await time(()=>indexProject(root));
 const files=cold.files,symbols=files.flatMap(f=>f.symbols.map(s=>({...s,file:f.path})));
 const ctor=symbols.flatMap(s=>s.constructorParams??[]),named=[...ctor,...symbols.flatMap(s=>(s.methods??[]).flatMap(m=>m.parameters??[])),...symbols.flatMap(s=>s.parameters??[])].filter(p=>!PRIMITIVE.has(p.type));
 const aliasImports=files.flatMap(f=>f.architecture.imports.filter(i=>/^@(src|modules|config|libs|tests)\//.test(i.module)).map(i=>({file:f.path,module:i.module})));
 const unresolvedAlias=files.filter(f=>f.architecture.imports.some(i=>/^@(src|modules|config|libs|tests)\//.test(i.module))&&!f.dependencies.length).map(f=>f.path);
 // Leaf edit: a file nothing imports.
 const imported=new Set(files.flatMap(f=>f.dependencies)),leaf=files.map(f=>f.path).filter(p=>!imported.has(p)&&p.startsWith('src/')).sort()[0];assert.ok(leaf,'a leaf file exists');
 await appendFile(join(root,leaf),'\nexport const a8nRealworldProbe = 1;\n');
 const [edit,leafMs]=await time(()=>indexProject(root));
 resetIndexMemo();await appendFile(join(root,leaf),'\nexport const a8nRealworldProbe2 = 2;\n');
 const [fresh,freshMs]=await time(()=>indexProject(root));
 const graph=buildSymbolGraph(files);
 const report={sha:SHA,files:files.length,symbols:symbols.length,classes:symbols.filter(s=>s.kind==='class').length,limited:cold.limited,tsconfig:cold.stats.tsconfig,options:cold.options,
  timingsMs:{cold:coldMs,warmFreshProcess:warmMs,leafEdit:leafMs,leafEditFreshProcess:freshMs},reextracted:{leaf:edit.stats.parsed,leafFresh:fresh.stats.parsed},
  dependencies:cold.stats.dependencies,aliasImports:aliasImports.length,filesWithUnresolvedAliasImports:unresolvedAlias.length,
  constructorParams:ctor.length,constructorParamsWithTypeFile:ctor.filter(p=>p.typeFile).length,namedParams:named.length,namedParamsWithTypeFile:named.filter(p=>p.typeFile).length,
  unresolvedNamedTypes:[...new Set(named.filter(p=>!p.typeFile).map(p=>p.type))].sort(),edges:graph.stats.byKind};
 t.diagnostic(JSON.stringify(report));
 if(process.env.A8N_REALWORLD_LISTING){
  const listing=files.map(f=>({path:f.path,reexports:f.reexports.map(r=>r.name),symbols:f.symbols.map(s=>({name:s.name,kind:s.kind,...(s.decorators?{decorators:s.decorators}:{}),...(s.methods?.length?{methods:s.methods.map(m=>m.name)}:{}),...(s.constructorParams?.length?{constructorDeps:s.constructorParams.map(p=>p.typeText??p.type)}:{}),...(s.module?{module:{providers:s.module.providers,imports:s.module.imports,controllers:s.module.controllers}}:{})}))}));
  await writeFile(process.env.A8N_REALWORLD_LISTING,JSON.stringify({repo:REPO,sha:SHA,files:listing},null,1)+'\n');
 }
 // Sanity floors only; the numbers are reported, not tuned.
 assert.ok(files.length>=50&&symbols.length>=50);
 assert.equal(unresolvedAlias.length,0,'every file importing a tsconfig alias resolves at least one dependency');
 assert.ok(cold.stats.graph.byKind.inject>=10);
 assert.equal(warm.stats.reused,files.length);assert.equal(edit.stats.parsed,1);assert.equal(fresh.stats.parsed,1);
});
