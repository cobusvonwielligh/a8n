import { revision } from './bridge.mjs';
import { getSyncState } from './sync.mjs';
import { verifyFile } from './project.mjs';
import { analyse } from './compiler.mjs';
import { invariant, readJson } from './util.mjs';
// Read-only control-plane checks, followed by explicitly authorised webhook calls.
// Published-version metadata varies by n8n version. Absence is never reported as proof.
export async function verifyLinked(bridge, file, fixtures, { referenceUrl, fetcher = fetch } = {}) {
  const link=await getSyncState(file);
  invariant(link && link.instance===bridge.url,'E2402','Workflow must be linked to this n8n instance');
  const local=await readJson(file), localRevision=revision(local), ir=analyse(local);
  const before=await bridge.get(link.id);
  invariant(before.active===true,'E2800','Publish the reviewed workflow in your dedicated sandbox before live verification');
  invariant(revision(before)===localRevision,'E2800','Remote saved draft differs from local workflow; pull and review before verifying');
  const version=before.versionId??null, published=before.activeVersionId??null;
  invariant(!version || !published || version===published,'E2800','Saved and published versions differ; publish the reviewed saved version first');
  const url=referenceUrl??`${bridge.url}/webhook/${ir.graph.path}`;
  const report=await verifyFile(file,fixtures,{referenceUrl:url,fetcher});
  const after=await bridge.get(link.id);
  const stable=after.active===true&&revision(after)===localRevision&&(after.versionId??null)===version&&(after.activeVersionId??null)===published&&revision(await readJson(file))===localRevision;
  return {...report,passed:report.passed&&stable,linkedEvidence:{id:link.id,savedRevision:localRevision,stableDuringTest:stable,savedVersionId:version,publishedVersionId:published,publishedVersionMatched:version&&published?version===published:null,referenceUrl:url,scope:'Status and JSON body for supplied fixtures only; endpoint identity not cryptographically attested. Publish in the editor before testing.'}};
}
