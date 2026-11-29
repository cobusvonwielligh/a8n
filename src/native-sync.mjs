// Applied-integration records and a conservative three-way line merge.
// Records live in .a8n/integrations/<sha256(plan.file)>.json and hold the plan,
// the applied revision, and the exact generated output (the merge base).
// Deterministic: no timestamps. One previous record is kept for rollback.
import { readFile, unlink, mkdir, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { hash, invariant, writeAtomic as writeOnce } from './util.mjs';
// Windows can briefly lock a just-written file (indexers, antivirus); retry the rename a bounded number of times.
const writeAtomic=async(file,text,options)=>{for(let i=0;;i++){try{return await writeOnce(file,text,options);}catch(e){if(process.platform!=='win32'||!['EPERM','EBUSY','EACCES'].includes(e.code)||i>=4||options?.exclusive)throw e;await new Promise(r=>setTimeout(r,25*(i+1)));}}};
import { splitLines, diffLines, joinLines } from './native-patch.mjs';

const dir=root=>join(root,'.a8n','integrations');
export const recordPath=(root,file)=>join(dir(root),hash(file)+'.json');
async function safeDir(root){for(const d of [join(root,'.a8n'),dir(root)]){await mkdir(d,{recursive:true,mode:0o700});invariant(await realpath(d)===d,'E2945','A8N state directories must not be redirected');}}
export async function readRecord(root,file){
 try{const r=JSON.parse(await readFile(recordPath(root,file),'utf8'));invariant(r?.version===1&&r.file===file&&Array.isArray(r.files),'E2943','Invalid integration record');return r;}
 catch(e){if(e.code==='ENOENT')return null;throw e;}
}
// files: [{path, role, hash, content?}] where content is the A8N-generated text (merge base).
export async function writeRecord(root,{plan,revision,files},previous){
 await safeDir(root);
 const record={version:1,file:plan.file,plan,revision,files:files.map(f=>({path:f.path,role:f.role,hash:f.hash,...(f.role==='module'?{}:{content:f.content})})),...(previous?{previous:{...previous,previous:undefined}}:{})};
 await writeAtomic(recordPath(root,record.file),JSON.stringify(record,null,2)+'\n');
 return record;
}
// After rolling back `revision`, the record returns to its previous state.
export async function unwindRecord(root,revision,files){
 for(const f of files){const r=await readRecord(root,f).catch(()=>null);if(r?.revision!==revision)continue;
  if(r.previous)await writeAtomic(recordPath(root,f),JSON.stringify(r.previous,null,2)+'\n');else await unlink(recordPath(root,f));}
}

// Hunks of `side` relative to `base`: {start,end} base line range replaced by lines.
function hunks(base,side){
 const out=[];let bi=0,cur=null;
 for(const [t,l] of diffLines(base,side)){
  if(t===' '){if(cur){out.push(cur);cur=null;}bi++;continue;}
  cur??={start:bi,end:bi,lines:[]};if(t==='-'){bi++;cur.end=bi;}else cur.lines.push(l);
 }
 if(cur)out.push(cur);return out;
}
const same=(a,b)=>a.start===b.start&&a.end===b.end&&a.lines.length===b.lines.length&&a.lines.every((l,i)=>l===b.lines[i]);
// Conservative: changes that overlap or touch the same base region conflict unless identical.
export function merge3(base,ours,theirs){
 const b=splitLines(base),A=hunks(b,splitLines(ours)),B=hunks(b,splitLines(theirs)),conflicts=[],taken=[];
 const touch=(x,y)=>Math.max(x.start,y.start)<Math.min(x.end,y.end)||(x.start<=y.end&&y.start<=x.end&&(x.start===x.end||y.start===y.end||x.end===y.start||y.end===x.start));
 for(const x of A){const clash=B.filter(y=>touch(x,y));if(clash.length&&!(clash.length===1&&same(x,clash[0])))conflicts.push({base:[x.start+1,x.end],ours:x.lines.length,theirs:clash.reduce((n,y)=>n+y.lines.length,0)});else taken.push(x);}
 for(const y of B)if(!A.some(x=>touch(x,y)))taken.push(y);
 if(conflicts.length)return {conflicts};
 taken.sort((x,y)=>x.start-y.start||x.end-y.end);
 const out=[];let i=0;for(const h of taken){out.push(...b.slice(i,h.start),...h.lines);i=h.end;}out.push(...b.slice(i));
 return {text:joinLines(out),conflicts:[]};
}
