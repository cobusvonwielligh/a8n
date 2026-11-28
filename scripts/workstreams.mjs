import { spawnSync } from 'node:child_process';
import { resolve, dirname, basename, join } from 'node:path';
const run = (args, capture=false) => {
  const r=spawnSync('git',args,{stdio:capture?'pipe':'inherit',encoding:'utf8',shell:false});
  if(r.status!==0)throw new Error(r.stderr?.trim()||`git ${args.join(' ')} failed`);
  return r.stdout?.trim();
};
const root=run(['rev-parse','--show-toplevel'],true);
const base=run(['rev-parse','HEAD'],true);
const apply=process.argv.includes('--apply');
const parent=resolve(dirname(root),`${basename(root)}-worktrees`);
for(const role of ['compiler','bridge','intelligence','cli','vscode','context','verification','release']){
  const folder=join(parent,role), branch=`agent/${role}`;
  const existing=spawnSync('git',['-C',root,'show-ref','--verify','--quiet',`refs/heads/${branch}`],{stdio:'ignore'}).status===0;
  const args=existing?['-C',root,'worktree','add',folder,branch]:['-C',root,'worktree','add','-b',branch,folder,base];
  if(apply)run(args);else console.log(JSON.stringify({command:'git',args}));
}
if(!apply)console.log('Dry run only. Use --apply after committing the base repository. This creates worktrees, not AI processes.');
