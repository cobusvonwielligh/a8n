import { open, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { invariant } from './util.mjs';

// Cooperative exclusive lock shared by all A8N workflow writers. External text
// editors and n8n itself are not part of this lock protocol. Never auto-break a lock.
export async function withWorkflowLock(file, task) {
  const path = `${resolve(file)}.a8n-edit.lock`;
  let handle;
  try { handle = await open(path, 'wx', 0o600); }
  catch (e) { if (e.code === 'EEXIST') invariant(false, 'E2811', 'Workflow is locked by another A8N operation; retry after it finishes'); throw e; }
  try { return await task(); }
  finally { await handle.close(); await rm(path, { force: true }); }
}
