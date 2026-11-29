// Run declared test entrypoints, never fixture application source files.
// Use explicit argv rather than shell glob expansion for Windows compatibility.
import {readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url));
async function discover(dir){
 const entries=await readdir(dir,{withFileTypes:true});
 const result=[];
 for(const e of entries){
  if(e.isSymbolicLink())continue;
  const file=join(dir,e.name);
  if(e.isDirectory()&&!['fixtures','node_modules','generated'].includes(e.name)&&!e.name.startsWith('.'))result.push(...await discover(file));
  else if(e.isFile()&&/\.test\.(?:mjs|cjs|js)$/.test(e.name))result.push(file);
 }
 return result.sort();
}
const files=await discover(join(root,'test'));
if(!files.length)throw new Error('No test entrypoints discovered');
const result=spawnSync(process.execPath,['--test',...process.argv.slice(2),...files],{cwd:root,stdio:'inherit',shell:false});
if(result.error)throw result.error;
process.exitCode=result.status??1;
