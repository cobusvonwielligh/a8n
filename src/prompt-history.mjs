import { invariant } from './util.mjs';

// Keep complete requirements in chronological order. Limit only the model copy.
export function promptHistory(entries, current, budget = 8192) {
  const limit = Number(budget);
  invariant(Number.isSafeInteger(limit) && limit >= 0, 'E2801',
    'A8N_HISTORY_BYTES must be a nonnegative integer');
  const history = [];
  const seen = new Set([current]);
  let bytes = 2; // Serialized array brackets.
  for (const entry of [...entries].reverse()) {
    if (history.length === 5) break;
    if (seen.has(entry.prompt)) continue;
    seen.add(entry.prompt);
    const prior = { requirements: entry.prompt, workflowHash: entry.workflowHash };
    const size = Buffer.byteLength(JSON.stringify(prior)) + (history.length ? 1 : 0);
    if (bytes + size > limit) continue;
    history.unshift(prior);
    bytes += size;
  }
  return { history, omitted: entries.length - history.length };
}
