import { compatibility, exportDraft } from './sync.mjs';
import { invariant } from './util.mjs';

// Read-only representation for editor clients. Deliberately omits parameters,
// credentials and pinData. Positions and edges are taken from the actual draft.
export function inspectDraft(workflow) {
  const draft = exportDraft(workflow);
  invariant(draft.nodes.length <= 1000, 'E2700', 'Graph preview supports at most 1000 nodes');
  const nodes = draft.nodes.map((n, i) => ({
    id: String(n.id ?? n.name ?? i), name: String(n.name ?? 'Unnamed').slice(0, 200),
    type: String(n.type ?? 'unknown').slice(0, 200), version: n.typeVersion ?? null,
    position: Array.isArray(n.position) && n.position.length === 2 && n.position.every(Number.isFinite) ? n.position.map(v => Math.max(-100000, Math.min(100000, v))) : [(i % 4) * 240, Math.floor(i / 4) * 160],
    disabled: n.disabled === true,
  }));
  const edges = [];
  for (const [source, kinds] of Object.entries(draft.connections)) {
    for (const [type, outputs] of Object.entries(kinds ?? {})) {
      if (!Array.isArray(outputs)) continue;
      outputs.forEach((items, output) => {
        if (!Array.isArray(items)) return;
        items.forEach(e => { if (typeof e?.node === 'string') edges.push({ source, target: e.node, type, output, input: e.index ?? 0 }); });
      });
    }
  }
  invariant(edges.length <= 5000, 'E2700', 'Graph preview supports at most 5000 connections');
  return { name: draft.name, nodes, edges, ...compatibility(workflow) };
}
