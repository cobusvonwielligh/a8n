import { realpath, stat, mkdir, open, rm } from 'node:fs/promises';
import { resolve, relative, isAbsolute, sep, join } from 'node:path';
import { invariant, readJson, writeJson, isObject, hash } from './util.mjs';
import { providerNames } from './providers.mjs';

export async function workspaceFile(root, file) {
  const base = await realpath(root), candidate = await realpath(resolve(base, file));
  const rel = relative(base, candidate);
  invariant(rel && rel !== '..' && !rel.startsWith('..'+sep) && !isAbsolute(rel) && (await stat(candidate)).isFile(), 'E2800', 'Select a file inside this workspace');
  invariant(!rel.split(sep).includes('.a8n') && candidate.endsWith('.json'), 'E2800', 'Select a workflow JSON outside internal A8N state');
  return { absolute:candidate, relative:rel.split(sep).join('/') };
}
export class Workspace {
  constructor(root=process.cwd()){ this.root=resolve(root);this.dir=join(this.root,'.a8n');this.file=join(this.dir,'workspace.json'); }
  async read(){
    const state=await readJson(this.file).catch(e=>{if(e.code==='ENOENT')return {version:1,selected:null,profile:null,features:{}};throw e;});
    invariant(state.version===1 && isObject(state.features),'E2801','Invalid A8N workspace state');return state;
  }
  async update(fn){
    await mkdir(this.dir,{recursive:true,mode:0o700});
    // Lock only the short state mutation, never a model call. A crash may leave a lock;
    // the user must explicitly remove it after confirming no process is active.
    invariant(await realpath(this.dir)===join(await realpath(this.root),'.a8n'),'E2800','Workspace state directory must not be redirected');
    const lock=join(this.dir,'workspace.lock');let handle;
    try { handle=await open(lock,'wx',0o600); }
    catch(e){if(e.code==='EEXIST')invariant(false,'E2802','Workspace state locked; retry after the other operation ends');throw e;}
    try { const state=await this.read();const next=await fn(state);await writeJson(this.file,state);return next??state; }
    finally { await handle.close();await rm(lock,{force:true}); }
  }
  async select(file){ const target=await workspaceFile(this.root,file);const key=hash(target.relative);return this.update(s=>{s.selected=target.relative;s.features[key]??={file:target.relative,prompts:[]};return {selected:s.selected};}); }
  async selected(file){const s=await this.read();invariant(file??s.selected,'E2800','No workflow selected; run a8n workspace select FILE');return workspaceFile(this.root,file??s.selected);}
  async profile(profile){
    invariant(isObject(profile)&&Object.keys(profile).every(k=>['provider','model','teamSize','rounds'].includes(k)),'E2801','Profile cannot contain API keys or arbitrary settings');
    invariant(providerNames.includes(profile.provider)&&typeof profile.model==='string'&&profile.model.trim()&&profile.model.length<=200,'E2801','Provider and model are required');
    invariant([1,5,10].includes(profile.teamSize)&&Number.isInteger(profile.rounds)&&profile.rounds>=1&&profile.rounds<=5,'E2801','Use 1, 5 or 10 roles and 1–5 rounds');
    return this.update(s=>{s.profile={...profile};return s.profile;});
  }
  async history(file){const target=await this.selected(file);const s=await this.read();return s.features[hash(target.relative)]?.prompts??[];}
  async record(file,{prompt,workflowHash,provider,model,teamSize}){
    const target=await this.selected(file);invariant(typeof prompt==='string'&&prompt.length<=100000,'E2801','Invalid prompt');
    return this.update(s=>{const entry=s.features[hash(target.relative)]??={file:target.relative,prompts:[]};entry.prompts.push({prompt,workflowHash,provider,model,teamSize,at:new Date().toISOString()});entry.prompts=entry.prompts.slice(-20);return {recorded:true,count:entry.prompts.length};});
  }
  async status(){const s=await this.read();return {version:s.version,selected:s.selected,profile:s.profile,historyCount:s.selected?(s.features[hash(s.selected)]?.prompts.length??0):0};}
}
