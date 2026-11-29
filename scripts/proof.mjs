// Reproducible offline release proof. Does not contact model providers or n8n.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { adapterFrameworks } from '../src/framework-target.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const out=resolve(process.argv[2]??join(root,'dist','proof'));
mkdirSync(out,{recursive:true});
const scratch=mkdtempSync(join(tmpdir(),'a8n-proof-'));
const npm=process.platform==='win32'?'npm.cmd':'npm';
const tsc=process.platform==='win32'?'tsc.cmd':'tsc';
const node=process.execPath;
const report={version:JSON.parse(readFileSync(join(root,'package.json'))).version,node:process.version,platform:process.platform,scope:'Offline compiler, CLI, local HTTP and simulated provider/n8n integration; NOT a live n8n or model-provider test',steps:[]};
function run(name,cmd,args,cwd=root){
  // Windows .cmd shims need a shell, which joins arguments unquoted; paths with
  // spaces (C:\Users\Ryzen PC\...) would split. Quote them for cmd.exe only.
  const shell=process.platform==='win32'&&cmd.endsWith('.cmd');
  const quote=a=>/[\s"&|<>^()%!]/.test(a)?'"'+a.replace(/"/g,'""')+'"':a;
  const p=spawnSync(shell?quote(cmd):cmd,shell?args.map(quote):args,{cwd,encoding:'utf8',timeout:name==='test-suite'?360000:120000,maxBuffer:16*1024*1024,shell});
  const log=`$ ${cmd} ${args.join(' ')}\n${p.stdout??''}${p.stderr??''}${p.error?.message??''}`;
  const filename=`${String(report.steps.length+1).padStart(2,'0')}-${name}.log`;
  writeFileSync(join(out,filename),log);report.steps.push({name,passed:p.status===0,exitCode:p.status,log:filename});
  console.log(`${p.status===0?'PASS':'FAIL'} ${name}`);
  if(p.status!==0){console.error(log.slice(-16000));throw new Error(`${name} failed; see ${filename}`);}
  return p.stdout;
}
try{
  run('test-suite',npm,['test']);
  const cli=join(root,'bin','a8nexus.mjs');const example=join(root,'examples','discount','workflow.json');const fixtures=join(root,'examples','discount','fixtures.json');
  const generated=join(out,'generated');
  run('standalone-build',node,[cli,'build',example,'--out',generated,'--preset','http']);
  run('strict-typecheck',tsc,['--strict','--noEmit','--target','ES2022',join(generated,'workflow.ts')]);
  const native=run('native-acceptance',node,[cli,'verify',example,'--fixtures',fixtures]);writeFileSync(join(out,'native-acceptance.json'),native);
  // Context adapter is tested against an existing interface file in the fixture repository.
  const ctx=join(scratch,'context');mkdirSync(ctx,{recursive:true});copyFileSync(join(root,'examples','contextual','contracts.ts'),join(ctx,'contracts.ts'));
  writeFileSync(join(ctx,'package.json'),'{"type":"module"}\n');
  run('context-build',node,[cli,'build',example,'--out',join(ctx,'generated'),'--contract',join(root,'examples','contextual','contract.json')]);
  run('context-typecheck',tsc,['--strict','--noEmit','--module','NodeNext','--moduleResolution','NodeNext','--target','ES2022',join(ctx,'generated','context.ts')]);
  const collisionContract = JSON.parse(readFileSync(join(root,'examples','contextual','contract.json')));
  Object.assign(collisionContract,{inputType:'Error',outputType:'Array'});
  writeFileSync(join(ctx,'collision.json'), JSON.stringify(collisionContract));
  writeFileSync(join(ctx,'contracts.ts'), readFileSync(join(root,'examples','contextual','contracts.ts'),'utf8')
    .replace('interface OrderInput','interface Error').replace('interface OrderQuote','interface Array'));
  run('context-globals-build',node,[cli,'build',example,'--out',join(ctx,'collision'),'--contract',join(ctx,'collision.json')]);
  run('context-globals-typecheck',tsc,['--strict','--noEmit','--module','NodeNext','--target','ES2022',join(ctx,'collision','context.ts')]);
  // Offline proof intentionally uses a minimal React declaration fixture.
  // The installed-VSIX browser proof separately uses pinned real React and @types/react.
  const reactTypes=join(ctx,'node_modules','react');
  mkdirSync(reactTypes,{recursive:true});
  writeFileSync(join(reactTypes,'package.json'),'{"name":"react","type":"module","exports":{".":{"types":"./index.d.ts"}}}');
  writeFileSync(join(reactTypes,'index.d.ts'),'export declare function useCallback<T extends (...args: never[]) => unknown>(callback:T,deps:readonly unknown[]):T;');
  report.reactTypecheck='offline signature fixture; real declarations and runtime verified separately by canvas CI';
  for(const framework of adapterFrameworks){
    const dir=join(ctx,framework);
    run('framework-'+framework+'-build',node,[cli,'build',example,'--out',dir,'--framework',framework]);
    run('framework-'+framework+'-typecheck',tsc,['--strict','--noEmit','--module','NodeNext','--target','ES2022',join(dir,'integration.ts')]);
  }
  run('extension-syntax',npm,['run','check:extension']);
  run('extension-stage',node,[join(root,'scripts','stage-extension.mjs')]);
  run('npm-pack',npm,['pack','--pack-destination',scratch]);
  const archive=join(scratch,`a8nexus-${report.version}.tgz`);
  const consumer=join(scratch,'consumer');mkdirSync(consumer);writeFileSync(join(consumer,'package.json'),'{"name":"a8n-proof-consumer","version":"1.0.0","private":true}\n');
  run('offline-npm-install',npm,['install','--offline','--ignore-scripts','--no-audit','--no-fund',archive],consumer);
  const installed=join(consumer,'node_modules','.bin',process.platform==='win32'?'a8n.cmd':'a8n');
  const installedVersion=run('installed-cli-version',installed,['--version'],consumer).trim();
  if(installedVersion!==report.version)throw new Error('Installed CLI version differs from package version');
  run('installed-cli-check',installed,['check',example],consumer);
  run('installed-cli-build',installed,['build',example,'--out',join(consumer,'generated'),'--preset','http'],consumer);
  run('installed-cli-verify',installed,['verify',example,'--fixtures',fixtures],consumer);
  const h=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
  for(const name of ['workflow.ts','workflow.mjs','server.mjs','manifest.json'])if(h(join(generated,name))!==h(join(consumer,'generated',name)))throw new Error('Installed build differs: '+name);
  report.byteIdenticalInstalledBuild=true;report.archiveSHA256=h(archive);copyFileSync(archive,join(out,`a8nexus-${report.version}.tgz`));
  report.passed=true;
}catch(e){report.passed=false;report.error=e.message;process.exitCode=1;console.error(e.message);}
finally{writeFileSync(join(out,'proof.json'),JSON.stringify(report,null,2)+'\n');rmSync(scratch,{recursive:true,force:true});}
