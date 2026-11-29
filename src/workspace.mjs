import { realpath, stat, lstat, mkdir, open, rm } from 'node:fs/promises';
import { resolve, relative, isAbsolute, sep, join } from 'node:path';
import { invariant, readJson, writeJson, isObject, hash } from './util.mjs';
import { indexProject } from './project-index.mjs';
import { providerNames } from './providers.mjs';
import { defaultTarget, validateTarget, detectTechnologies, collectPromptIntent, resolvePromptTarget, technologyCatalog } from './repo-target.mjs';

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
  async withLock(fn){
    await mkdir(this.dir,{recursive:true,mode:0o700});
    // Lock only the short state mutation, never a model call. A crash may leave a lock;
    // the user must explicitly remove it after confirming no process is active.
    invariant(await realpath(this.dir)===join(await realpath(this.root),'.a8n'),'E2800','Workspace state directory must not be redirected');
    const lock=join(this.dir,'workspace.lock');let handle;
    try { handle=await open(lock,'wx',0o600); }
    catch(e){if(e.code==='EEXIST')invariant(false,'E2802','Workspace state locked; retry after the other operation ends');throw e;}
    try { return await fn(); }
    finally { await handle.close();await rm(lock,{force:true}); }
  }
  async update(fn){
    return this.withLock(async () => {
      const state = await this.read();
      const before = JSON.stringify(state);
      const result = await fn(state);
      if (JSON.stringify(state) !== before) await writeJson(this.file, state);
      return result ?? state;
    });
  }
  async select(file){
    const target = await workspaceFile(this.root, file);
    return this.update(state => {
      state.selected = target.relative;
      return {selected: target.relative};
    });
  }
  async selected(file){
    const selected = file ?? (await this.read()).selected;
    invariant(selected, 'E2800', 'No workflow selected; run a8n workspace select FILE');
    return workspaceFile(this.root, selected);
  }
  async profile(profile){
    invariant(isObject(profile)&&Object.keys(profile).every(k=>['provider','model','teamSize','rounds'].includes(k)),'E2801','Profile cannot contain API keys or arbitrary settings');
    invariant(providerNames.includes(profile.provider)&&typeof profile.model==='string'&&profile.model.trim()&&profile.model.length<=200,'E2801','Provider and model are required');
    invariant([1,5,10].includes(profile.teamSize)&&Number.isInteger(profile.rounds)&&profile.rounds>=1&&profile.rounds<=5,'E2801','Use 1, 5 or 10 roles and 1–5 rounds');
    return this.update(s=>{s.profile={...profile};return s.profile;});
  }
  // A single hashed filename keeps prompt text and workflow paths out of directory listings.
  historyFile(key){ return join(this.dir, `history-${key}.json`); }

  async readHistory(key){
    const path = this.historyFile(key);
    const info = await lstat(path).catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (!info) return [];
    invariant(info.isFile(), 'E2801', 'Invalid A8N workflow history file');
    const entries = await readJson(path);
    invariant(Array.isArray(entries), 'E2801', 'Invalid A8N workflow history');
    return entries;
  }

  async history(file){
    const state = await this.read();
    const selected = file ?? state.selected;
    invariant(selected, 'E2800', 'No workflow selected; run a8n workspace select FILE');
    const target = await workspaceFile(this.root, selected);
    const key = hash(target.relative);
    return state.features[key]?.prompts ?? this.readHistory(key);
  }

  async record(file,{prompt,workflowHash,provider,model,teamSize}){
    invariant(typeof prompt==='string'&&prompt.length<=100000,'E2801','Invalid prompt');
    return this.withLock(async () => {
      const state = await this.read();
      const selected = file ?? state.selected;
      invariant(selected, 'E2800', 'No workflow selected; run a8n workspace select FILE');
      const target = await workspaceFile(this.root, selected);
      const key = hash(target.relative);
      const path = this.historyFile(key);
      const feature = state.features[key];
      let entries = await this.readHistory(key);
      if (feature && Object.hasOwn(feature, 'prompts')) {
        // Publish the old list first. Until the metadata write succeeds the legacy
        // list stays authoritative. A retry can resume at either atomic boundary.
        const legacy = feature.prompts;
        invariant(Array.isArray(legacy), 'E2801', 'Invalid legacy A8N workflow history');
        if (JSON.stringify(entries) !== JSON.stringify(legacy)) {
          invariant(entries.length === 0, 'E2801', 'Conflicting legacy and migrated workflow histories');
          await writeJson(path, legacy);
        }
        entries = legacy;
        delete feature.prompts;
        await writeJson(this.file, state);
      }
      const outputIntent=collectPromptIntent([...entries,prompt]);
      const explicit=outputIntent.adapter!==undefined||outputIntent.language!==undefined;
      const next = [...entries, {prompt,workflowHash,provider,model,teamSize,at:new Date().toISOString(),...(explicit?{outputIntent}:{})}].slice(-20);
      await writeJson(path, next);
      return {recorded:true,count:next.length};
    });
  }
  async target(settings,{includeIndex=true,file,prompts}={}){
    if(settings!==undefined)await this.update(s=>{s.target=validateTarget(settings);return s.target;});
    const config=validateTarget((await this.read()).target??defaultTarget());
    const detected=await detectTechnologies(this.root);
    const index=includeIndex?await indexProject(this.root):null;
    const requirements=prompts??(file?await this.history(file).catch(e=>{if(e.code==='E2800')return [];throw e;}):[]);
    return {config,detected,index:index?.stats??null,effective:resolvePromptTarget(config,detected,requirements),catalog:technologyCatalog.map(({id,label,category})=>({id,label,category}))};
  }
  async status(){
    const s = await this.read();
    let historyCount = 0;
    if (s.selected) {
      const key = hash(s.selected);
      historyCount = (s.features[key]?.prompts ?? await this.readHistory(key)).length;
    }
    return {version:s.version,selected:s.selected,profile:s.profile,historyCount};
  }
}
