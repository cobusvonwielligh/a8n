import { hash, invariant, isObject } from './util.mjs';
import { exportDraft } from './sync.mjs';

// Missing is distinct from null. Arrays are atomic, except the top-level node list.
// Conflicts never resolve implicitly. Paths are JSON pointers and contain no values.
const MISSING = Symbol('missing');
const eq = (a,b) => a === MISSING || b === MISSING ? a === b : hash(a) === hash(b);
const get = (o,k) => Object.hasOwn(o,k) ? o[k] : MISSING;
const ptr = s => String(s).replaceAll('~','~0').replaceAll('/','~1');
export function mergeDrafts(base, local, remote) {
  const [b,l,r] = [base,local,remote].map(exportDraft);
  const conflicts=[];
  function merge(a,x,y,path) {
    if(eq(x,y)) return x;
    if(eq(a,x)) return y;
    if(eq(a,y)) return x;
    if(isObject(a)&&isObject(x)&&isObject(y)) {
      const out=Object.create(null);
      for(const k of [...new Set([...Object.keys(a),...Object.keys(x),...Object.keys(y)])].sort()) {
        const v=merge(get(a,k),get(x,k),get(y,k),`${path}/${ptr(k)}`);
        if(v!==MISSING) Object.defineProperty(out,k,{value:v,enumerable:true,writable:true,configurable:true});
      }
      return out;
    }
    conflicts.push({path,kind:a===MISSING?'concurrent-add':x===MISSING||y===MISSING?'delete-edit':'concurrent-edit'});
    return x;
  }
  function index(w) {
    const out=Object.create(null);
    for(const n of w.nodes) {
      invariant(isObject(n)&&typeof n.id==='string'&&n.id&& !Object.hasOwn(out,n.id),'E2410','Merge requires unique stable node IDs');
      Object.defineProperty(out,n.id,{value:n,enumerable:true});
    }
    return out;
  }
  const [bn,ln,rn]=[b,l,r].map(index);
  const mergedNodes=merge(bn,ln,rn,'/nodes');
  // Node order is an atomic semantic field. A single-sided change preserves
  // exact order (including insertion position); competing structural edits conflict.
  const ids = new Set(Object.keys(mergedNodes));
  const order=merge(b.nodes.map(n=>n.id),l.nodes.map(n=>n.id),r.nodes.map(n=>n.id),'/nodeOrder');
  const safeOrder=[...order,...ids].filter((id,i,all)=>ids.has(id)&&all.indexOf(id)===i);
  const withoutNodes=({nodes,...rest})=>rest;
  const result={...merge(withoutNodes(b),withoutNodes(l),withoutNodes(r),''),nodes:safeOrder.map(id=>mergedNodes[id])};
  const names=new Set();
  for(const n of result.nodes) { if(names.has(n.name)) conflicts.push({path:`/nodes/${ptr(n.id)}/name`,kind:'duplicate-name'}); names.add(n.name); }
  for(const [name,ports] of Object.entries(result.connections??{})) {
    if(!names.has(name)) conflicts.push({path:`/connections/${ptr(name)}`,kind:'missing-source'});
    for(const edge of Object.values(ports).flat(2)) if(edge&&typeof edge.node==='string'&&!names.has(edge.node)) conflicts.push({path:`/connections/${ptr(name)}`,kind:'missing-target'});
  }
  return {clean:conflicts.length===0,conflicts, ...(conflicts.length?{}:{workflow:JSON.parse(JSON.stringify(result))})};
}
