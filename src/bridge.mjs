import { endpoint, requestJson, invariant, hash, isObject } from './util.mjs';
// The public API is the only control plane used. No private /rest endpoints.
export const editable = w => ({ name: w.name, nodes: w.nodes, connections: w.connections, settings: w.settings ?? {} });
export const revision = w => hash({ ...editable(w), pinData: w.pinData ?? {}, staticData: w.staticData ?? {} });
export class N8nBridge {
    constructor({ url, apiKey, fetcher = fetch }) { this.url = endpoint(url); invariant(typeof apiKey === 'string' && apiKey.length > 0, 'E2100', 'N8N_API_KEY is required'); this.apiKey = apiKey; this.fetcher = fetcher; }
    request(path, method = 'GET', body) { return requestJson(`${this.url}/api/v1/${path}`, { method, headers: { 'X-N8N-API-KEY': this.apiKey, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, this.fetcher); }
    list(cursor) { return this.request(`workflows?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`); }
    async executions(id, cursor) {
        const query=new URLSearchParams({workflowId:String(id),limit:'50',includeData:'false'});
        if(cursor)query.set('cursor',cursor);
        const page=await this.request(`executions?${query}`);
        return {data:(page.data??[]).map(e=>({id:e.id,workflowId:e.workflowId,status:e.status,mode:e.mode,startedAt:e.startedAt,stoppedAt:e.stoppedAt,workflowVersionId:e.workflowVersionId})),nextCursor:page.nextCursor??null};
    }
    execution(id,includeData=false){return this.request('executions/'+encodeURIComponent(id)+'?includeData='+String(includeData));}
    stopExecution(id){return this.request('executions/'+encodeURIComponent(id)+'/stop','POST');}
    get(id) { return this.request(`workflows/${encodeURIComponent(id)}`); }
    async create(w) { const r = await this.request('workflows', 'POST', editable(w)); invariant(r.id, 'E2101', 'n8n returned no workflow ID'); return this.get(r.id); }
    async update(id, w, expectedRevision) { const before = await this.get(id); invariant(!before.active, 'E2102', 'Refusing to modify an active/published workflow. Unpublish in the sandbox editor first.'); invariant(revision(before) === expectedRevision, 'E2103', 'Remote changed; pull or reconcile before pushing.'); await this.request(`workflows/${encodeURIComponent(id)}`, 'PUT', editable(w)); return this.get(id); }
    editor(id) { return `${this.url}/workflow/${encodeURIComponent(id)}`; }
}
export function syncStatus(local, remote, state) { const l = revision(local), r = revision(remote); if (l === r)
    return 'synced'; const lc = l !== state.localRevision, rc = r !== state.remoteRevision; return lc && rc ? 'conflict' : rc ? 'remote-changed' : lc ? 'local-changed' : 'diverged'; }
export function syncState(bridge, local, remote) { invariant(isObject(remote) && remote.id, 'E2101', 'Missing remote workflow ID'); return { version: 1, instance: bridge.url, id: String(remote.id), localRevision: revision(local), remoteRevision: revision(remote), editor: bridge.editor(remote.id) }; }
