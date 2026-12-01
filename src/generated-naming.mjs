// Tag generated companion source without changing the selected project directory,
// existing role suffixes, references, or caller-supplied explicit plans.
import { posix } from 'node:path';
import { discoverConventions } from './context-conventions.mjs';
export function taggedSourceFile(path,index){
 if(typeof path!=='string'||!/\.(?:ts|js|mjs)$/.test(path)||/\.a8n\.(?:ts|js|mjs)$/.test(path))return path;
 const ext=posix.extname(path),dir=posix.dirname(path),parts=posix.basename(path,ext).split('.');
 let name=parts.shift().replace(/^a8n[-_]/i,'').replace(/^a8n(?=[A-Z])/,'');
 if(!name)return path;
 const nearby=(index?.files??[]).filter(f=>posix.dirname(f.path)===dir&&!/\.a8n\./.test(f.path));
 const local=discoverConventions(nearby).naming.case,overall=index?.conventions?.naming?.case;
 const evidence=[local,overall].find(c=>c&&['high','medium'].includes(c.confidence)&&Object.values(c.counts??{}).filter(n=>n===c.count).length===1);
 if(evidence){
  const words=name.replace(/([a-z0-9])([A-Z])/g,'$1-$2').replace(/([A-Z])([A-Z][a-z])/g,'$1-$2').split(/[-_]+/).filter(Boolean).map(v=>v.toLowerCase());
  if(!words.length)return path;
  const cap=w=>w.charAt(0).toUpperCase()+w.slice(1);
  name=evidence.value==='camel'?words[0]+words.slice(1).map(cap).join(''):evidence.value==='pascal'?words.map(cap).join(''):words.join(evidence.value==='snake'?'_':'-');
 }
 return posix.join(dir,[name,...parts,'a8n'].join('.')+ext);
}
