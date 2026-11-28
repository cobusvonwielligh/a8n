import { copyFile, mkdir, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { withWorkflowLock } from './lock.mjs';
import { mergeDrafts } from './merge.mjs';
import { analyse } from './compiler.mjs';
import { editable, revision, syncStatus, syncState } from './bridge.mjs';
import { hash, invariant, isObject, readJson, writeJson } from './util.mjs';

// Editor-compatible workflow content; server-managed metadata stays on the server.
export function exportDraft(workflow) {
  invariant(isObject(workflow) && typeof workflow.name === 'string' && Array.isArray(workflow.nodes) && isObject(workflow.connections), 'E2104', 'Invalid n8n workflow draft');
  const draft = editable(workflow);
  for (const key of ['pinData', 'staticData']) if (workflow[key] != null) draft[key] = workflow[key];
  return draft;
}
export function compatibility(workflow) {
  try { analyse(workflow); return { compilable: true }; }
  catch (e) { return { compilable: false, diagnostic: { code: e.code ?? 'ERROR', message: e.message, details: e.details ?? {} } }; }
}
export function diffDrafts(local, remote) {
  const l = exportDraft(local), r = exportDraft(remote);
  const index = w => new Map(w.nodes.map(n => [n.id ?? n.name, n]));
  const a = index(l), b = index(r);
  const added = [], removed = [], modified = [];
  for (const [id, node] of b) {
    if (!a.has(id)) added.push({ id, name: node.name, type: node.type });
    else {
      const previous = a.get(id);
      const fields = [...new Set([...Object.keys(previous), ...Object.keys(node)])].sort().filter(k => hash(previous[k] ?? null) !== hash(node[k] ?? null));
      if (fields.length) modified.push({ id, name: node.name, fields });
    }
  }
  for (const [id, node] of a) if (!b.has(id)) removed.push({ id, name: node.name, type: node.type });
  return { added, removed, modified, workflowFields: ['name', 'connections', 'settings', 'pinData', 'staticData'].filter(k => hash(l[k] ?? null) !== hash(r[k] ?? null)) };
}
export const statePath = file => `${resolve(file)}.a8nexus-sync.json`;
export async function getSyncState(file) {
  return readJson(statePath(file)).catch(e => { if (e.code === 'ENOENT') return null; throw e; });
}
async function writeNewDraft(file, draft) {
  try { await writeJson(file, draft, { exclusive: true }); }
  catch (e) {
    invariant(e.code !== 'EEXIST', 'E2401', 'Workflow destination already exists');
    throw e;
  }
}
async function backup(file) {
  const folder = resolve(dirname(file), '.a8n', 'backups');
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const dest = resolve(folder, `${randomUUID()}.workflow.json`);
  await copyFile(file, dest, 1); // COPYFILE_EXCL; never replace a backup.
  return dest;
}
export class WorkflowSync {
  constructor(bridge, file) { this.bridge = bridge; this.file = resolve(file); }
  async linked() {
    const state = await getSyncState(this.file);
    invariant(state && state.instance === this.bridge.url, 'E2402', 'No link to this n8n instance; push or adopt first');
    return state;
  }
  async save(local, remote) {
    const state = { ...syncState(this.bridge, local, remote), ...(revision(local) === revision(remote) ? { base: exportDraft(remote) } : {}) };
    await writeJson(statePath(this.file), state);
    return state;
  }
  async status() {
    const state = await this.linked(), local = await readJson(this.file), remote = await this.bridge.get(state.id);
    return { status: syncStatus(local, remote, state), editor: state.editor, active: remote.active === true, local: compatibility(local), remote: compatibility(remote), diff: diffDrafts(local, remote) };
  }
  async snapshot(out) {
    const state = await this.linked();
    const target = resolve(out);
    invariant(!await stat(target).catch(e => { if (e.code === 'ENOENT') return null; throw e; }), 'E2401', 'Snapshot requires a new file');
    const remote = await this.bridge.get(state.id);
    await writeNewDraft(target, exportDraft(remote));
    return { snapshot: target, editor: state.editor, ...compatibility(remote) };
  }
  async adopt(id) { await mkdir(dirname(this.file),{recursive:true}); return withWorkflowLock(this.file,()=>this._adopt(id)); }
  async _adopt(id) {
    invariant(!await stat(this.file).catch(e => { if (e.code === 'ENOENT') return null; throw e; }), 'E2401', 'Adopt requires a new local file');
    invariant(!await getSyncState(this.file), 'E2401', 'A sync link already exists for this file');
    const remote = await this.bridge.get(id), local = exportDraft(remote);
    await writeNewDraft(this.file, local);
    const state = await this.save(local, remote);
    return { adopted: this.file, editor: state.editor, ...compatibility(local) };
  }
  async push({ draft = false } = {}) { return withWorkflowLock(this.file,()=>this._push({draft})); }
  async _push({ draft = false } = {}) {
    const local = await readJson(this.file); exportDraft(local);
    if (!draft) analyse(local);
    // Explicitly fail instead of discarding runtime state or pinned data on PUT.
    invariant(!Object.keys(local.pinData ?? {}).length && !Object.keys(local.staticData ?? {}).length, 'E2105', 'Unpin data and remove runtime staticData before pushing; these fields are not written by A8N');
    const state = await getSyncState(this.file);
    let remote;
    if (state) {
      invariant(state.instance === this.bridge.url, 'E2402', 'Link belongs to another n8n instance');
      remote = await this.bridge.get(state.id);
      const status = syncStatus(local, remote, state);
      invariant(['local-changed', 'synced'].includes(status), 'E2103', `Cannot push: ${status}. Review diff and reconcile first.`);
      invariant(!Object.keys(remote.pinData ?? {}).length && !Object.keys(remote.staticData ?? {}).length, 'E2105', 'Remote has pinned/runtime state; clear in the editor before pushing');
      if (status === 'local-changed') remote = await this.bridge.update(state.id, local, state.remoteRevision);
    } else remote = await this.bridge.create(local);
    const next = await this.save(local, remote);
    return { ...next, ...compatibility(local), status: revision(local) === revision(remote) ? 'synced' : 'diverged' };
  }
  async pull({ takeRemote = false } = {}) { return withWorkflowLock(this.file,()=>this._pull({takeRemote})); }
  async _pull({ takeRemote = false } = {}) {
    const state = await this.linked(), local = await readJson(this.file), remote = await this.bridge.get(state.id);
    const status = syncStatus(local, remote, state);
    invariant(takeRemote || ['synced', 'remote-changed', 'diverged'].includes(status), 'E2103', `Cannot pull: ${status}. Resolve explicitly with --take remote.`);
    const next = exportDraft(remote);
    // Re-read immediately before write to catch concurrent local edits.
    invariant(revision(await readJson(this.file)) === revision(local), 'E2103', 'Local workflow changed during pull; retry');
    const saved = revision(local) === revision(next) ? null : await backup(this.file);
    invariant(hash(await readJson(this.file))===hash(local),'E2103','Local workflow changed while backing up pull');
    await writeJson(this.file, next);
    const link = await this.save(next, remote);
    return { pulled: this.file, editor: link.editor, backup: saved, ...compatibility(next) };
  }
  async merge({ apply = false } = {}) { return apply?withWorkflowLock(this.file,()=>this._merge({apply})):this._merge({apply}); }
  async _merge({ apply = false } = {}) {
    const state=await this.linked(), local=await readJson(this.file), remote=await this.bridge.get(state.id);
    invariant(state.base && revision(state.base)===state.remoteRevision && state.localRevision===state.remoteRevision, 'E2410', 'No common merge base. Establish a synced revision before merging.');
    const result=mergeDrafts(state.base,local,remote);
    if(!apply||!result.clean) return {clean:result.clean,conflicts:result.conflicts, ...(result.clean?{diff:diffDrafts(local,result.workflow),...compatibility(result.workflow)}:{}),applied:false};
    invariant(revision(await readJson(this.file))===revision(local),'E2103','Local workflow changed during merge');
    invariant(revision(await this.bridge.get(state.id))===revision(remote),'E2103','Remote workflow changed during merge');
    const saved=await backup(this.file);
    const remoteBackup=resolve(dirname(saved),`${randomUUID()}.remote.workflow.json`);
    await writeJson(remoteBackup,exportDraft(remote));
    invariant(hash(await readJson(this.file))===hash(local),'E2103','Local workflow changed while backing up merge');
    await writeJson(this.file,result.workflow);
    await writeJson(statePath(this.file),{...syncState(this.bridge,remote,remote),base:exportDraft(remote)});
    return {clean:true,conflicts:[],applied:true,backup:saved,remoteBackup,...compatibility(result.workflow),next:'Review and push explicitly.'};
  }
  async keepLocal() { return withWorkflowLock(this.file,()=>this._keepLocal()); }
  async _keepLocal() {
    const state = await this.linked(), local = await readJson(this.file), remote = await this.bridge.get(state.id);
    const status = syncStatus(local, remote, state);
    invariant(['conflict', 'remote-changed', 'diverged', 'local-changed'].includes(status), 'E2103', 'No conflicting edits to resolve');
    // Save the remote version for review, then acknowledge its revision without writing remotely.
    const folder = resolve(dirname(this.file), '.a8n', 'backups');
    const saved = resolve(folder, `${randomUUID()}.remote.workflow.json`);
    await writeJson(saved, exportDraft(remote));
    // Keeping the local draft makes it a pending local change, not a synced result.
    await writeJson(statePath(this.file), { ...syncState(this.bridge, remote, remote), base: exportDraft(remote) });
    return { status: revision(local) === revision(remote) ? 'synced' : 'local-changed', backup: saved, next: 'Review and push explicitly.' };
  }
}
