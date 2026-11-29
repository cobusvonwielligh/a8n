import { lstat, readdir, realpath, open } from 'node:fs/promises';
import { join, relative, sep, isAbsolute } from 'node:path';
import { invariant, isObject } from './util.mjs';
import { adapterFrameworks } from './framework-target.mjs';

// Only fixed, reviewed technology labels and guidance leave the detector.
// Never read source code, env files, dependency versions or arbitrary scripts.
const definitions = [
["pinia","Pinia","state",["pinia"],"Reuse actual project APIs when verified; do not infer behavior from installed dependencies."],
["vuex","Vuex","state",["vuex"],"Reuse actual project APIs when verified; do not infer behavior from installed dependencies."],
["redux","Redux Toolkit","state",["@reduxjs/toolkit"],"Reuse actual project APIs when verified; do not infer behavior from installed dependencies."],
["zustand","Zustand","state",["zustand"],"Reuse actual project APIs when verified; do not infer behavior from installed dependencies."],
["jotai","Jotai","state",["jotai"],"Reuse actual project APIs when verified; do not infer behavior from installed dependencies."],
["mobx","MobX","state",["mobx"],"Reuse actual project APIs when verified; do not infer behavior from installed dependencies."],
["xstate","XState","state",["xstate"],"Reuse actual project APIs when verified; do not infer behavior from installed dependencies."],
["rxjs","RxJS","integration",["rxjs"],"Reuse actual project APIs when verified; do not infer behavior from installed dependencies."],
["tanstack-query","TanStack Query","integration",["@tanstack/react-query","@tanstack/vue-query","@tanstack/svelte-query","@tanstack/solid-query","@tanstack/angular-query-experimental"],"Reuse actual project APIs when verified; do not infer behavior from installed dependencies."],
["bullmq","BullMQ","integration",["bullmq"],"Reuse actual project APIs when verified; do not infer behavior from installed dependencies."],
["axios","Axios","integration",["axios"],"Reuse actual project APIs when verified; do not infer behavior from installed dependencies."],
["twilio","Twilio","integration",["twilio"],"Reuse actual project APIs when verified; do not infer behavior from installed dependencies."],
["stripe","Stripe","integration",["stripe"],"Reuse actual project APIs when verified; do not infer behavior from installed dependencies."],
["nodemailer","Nodemailer","integration",["nodemailer"],"Reuse actual project APIs when verified; do not infer behavior from installed dependencies."],
 ['node','Node.js','runtime',[],'Keep workflow logic independent of the HTTP/runtime boundary.'],
 ['typescript','TypeScript','language',['typescript'],'Use strict scalar contracts and explicit input/output types.'],
 ['javascript','JavaScript','language',[],'Use runtime validation and ESM or CommonJS at the integration boundary.'],
 ['next','Next.js','framework',['next'],'Treat route handlers as HTTP adapters; keep server-only workflow logic separate from client components.'],
 ['nestjs','NestJS','framework',['@nestjs/core','@nestjs/common'],'Keep controllers thin; map DTO fields at the service boundary and avoid inventing decorators or providers.'],
 ['express','Express','framework',['express'],'Use request-body validation and map workflow status/body to the response adapter.'],
 ['fastify','Fastify','framework',['fastify'],'Respect route schemas and typed request/reply boundaries.'],
 ['hono','Hono','framework',['hono'],'Keep Request/Response conversion at the route boundary.'],
 ['koa','Koa','framework',['koa'],'Use middleware and context only at the boundary; isolate business logic.'],
 ['react','React','frontend',['react'],'Use a typed hook for requested client callbacks, obey Rules of Hooks, reuse existing API contracts, and keep secrets and server workflow execution outside browser components.'],
 ['vue','Vue','frontend',['vue'],'Prefer typed composables and existing Pinia/API ports for requested client operations; avoid unnecessary reactive state and keep private logic on the server.'],
 ['nuxt','Nuxt','framework',['nuxt'],'Prefer server routes for workflow execution; do not expose private configuration to client bundles.'],
 ['angular','Angular','frontend',['@angular/core'],'Keep workflow execution on the backend; use typed API contracts for the client.'],
 ['svelte','Svelte','frontend',['svelte'],'Prefer typed controller functions usable from components and stores. Do not assume Svelte runes or invent server endpoints.'],
 ['solid','SolidJS','frontend',['solid-js'],'Use existing typed primitives and client API contracts; do not assume React hooks.'],
 ['qwik','Qwik','frontend',['@builder.io/qwik'],'Respect resumability and server/client boundaries; use existing typed application services.'],
 ['sveltekit','SvelteKit','framework',['@sveltejs/kit'],'Use server endpoints or actions as adapters, not browser code.'],
 ['astro','Astro','framework',['astro'],'Use server endpoints when available; do not assume SSR is enabled.'],
 ['prettier','Prettier','tooling',['prettier'],'Follow the project formatter when compiling generated artifacts.'],
 ['vite','Vite','tooling',['vite'],'Treat Vite as build tooling, not a production workflow server.'],
 ['prisma','Prisma','data',['prisma','@prisma/client'],'Keep database access outside the deterministic workflow; do not invent models or queries.'],
 ['drizzle','Drizzle','data',['drizzle-orm'],'Keep database queries at the repository boundary; do not invent schema fields.'],
 ['typeorm','TypeORM','data',['typeorm'],'Keep persistence in application services or repositories.'],
 ['mongoose','Mongoose','data',['mongoose'],'Do not invent collection schemas or perform database writes.'],
 ['zod','Zod','validation',['zod'],'Use explicit scalar boundary validation; avoid inventing existing schemas.'],
 ['valibot','Valibot','validation',['valibot'],'Preserve boundary validation and do not assume existing schemas.'],
 ['jest','Jest','testing',['jest'],'Use acceptance cases that can be translated to Jest tests.'],
 ['vitest','Vitest','testing',['vitest'],'Use deterministic acceptance cases that fit Vitest.'],
 ['playwright','Playwright','testing',['@playwright/test','playwright'],'Distinguish browser integration testing from native acceptance tests.'],
 ['bun','Bun','runtime',['bun-types','@types/bun'],'Keep generated workflow logic portable; do not assume Bun-specific APIs.'],
 ['deno','Deno','runtime',[],'Keep generated workflow logic portable; do not assume Deno permissions.']
];
export const technologyCatalog=Object.freeze(definitions.map(([id,label,category,packages,guidance])=>Object.freeze({id,label,category,packages:Object.freeze(packages),guidance})));
const allowed=new Set(technologyCatalog.map(x=>x.id));
export const defaultTarget=()=>({mode:'auto',language:'auto',adapter:'auto',technologies:[],systemPrompt:''});
export function validateTarget(value){
 invariant(isObject(value)&&Object.keys(value).every(k=>['mode','language','adapter','technologies','systemPrompt'].includes(k)), 'E2820','Invalid context settings');
 invariant(['auto','manual'].includes(value.mode)&&['auto','javascript','typescript'].includes(value.language),'E2820','Invalid context mode or language');
 invariant(Array.isArray(value.technologies)&&value.technologies.length<=allowed.size&&value.technologies.every(id=>allowed.has(id)),'E2820','Unknown technology selection');
 invariant(typeof value.systemPrompt==='string'&&value.systemPrompt.length<=12000,'E2820','System prompt must be at most 12000 characters');
 invariant(['auto','none',...adapterFrameworks].includes(value.adapter??'auto'),'E2820','Unsupported adapter selection');
 return {mode:value.mode,language:value.language,adapter:value.adapter??'auto',technologies:technologyCatalog.filter(x=>value.technologies.includes(x.id)).map(x=>x.id),systemPrompt:value.systemPrompt};
}
const ignored=new Set(['node_modules','dist','build','coverage','vendor','generated','out']);
async function info(file){try{return await lstat(file);}catch(e){if(e.code==='ENOENT'||e.code==='ENOTDIR')return null;throw e;}}
async function inside(base,file){const actual=await realpath(file);const rel=relative(base,actual);return rel!==''&&rel!=='..'&&!rel.startsWith('..'+sep)&&!isAbsolute(rel)&&actual===file;}
async function manifest(base,dir){
 const file=join(dir,'package.json'),s=await info(file);
 if(!s?.isFile()||s.size>512*1024||!await inside(base,file))return null;
 const handle=await open(file,'r');
 try {const st=await handle.stat();if(!st.isFile()||st.size>512*1024)return null;const buffer=Buffer.alloc(st.size+1);const {bytesRead}=await handle.read(buffer,0,buffer.length,0);if(bytesRead>st.size)return null;return JSON.parse(buffer.subarray(0,bytesRead).toString('utf8'));}
 catch(e){if(e instanceof SyntaxError)return null;throw e;}finally{await handle.close();}
}
export async function detectTechnologies(root=process.cwd()){
 const base=await realpath(root), found=new Set(), queue=[[base,0]];
 const modules=new Set();let visited=0, manifests=0, truncated=false;
 while(queue.length&&visited<160){
  const [dir,depth]=queue.shift();visited++;
  const pkg=await manifest(base,dir);
  if(isObject(pkg)){manifests++;found.add('node');modules.add(pkg.type==='module'?'esm':'commonjs');
   for(const group of ['dependencies','devDependencies','peerDependencies','optionalDependencies']){
    const deps=pkg[group];if(!isObject(deps))continue;
    for(const tech of technologyCatalog)if(tech.packages.some(name=>Object.hasOwn(deps,name)))found.add(tech.id);
   }
  }
  for(const entry of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
   if(entry.name.startsWith('.')||ignored.has(entry.name)||entry.isSymbolicLink())continue;
   if(entry.isFile()){
    if(/^tsconfig(?:\.[\w-]+)?\.json$|\.(ts|tsx|mts|cts)$/.test(entry.name))found.add('typescript');
    if(/\.(js|jsx|mjs|cjs)$/.test(entry.name))found.add('javascript');
    if(['bun.lock','bun.lockb'].includes(entry.name))found.add('bun');
    if(['deno.json','deno.jsonc','deno.lock'].includes(entry.name))found.add('deno');
   } else if(entry.isDirectory()&&depth<4){const child=join(dir,entry.name);if(queue.length<160&&await inside(base,child))queue.push([child,depth+1]);else truncated=true;}
  }
 }
 return {technologies:technologyCatalog.filter(x=>found.has(x.id)).map(x=>x.id),language:found.has('typescript')?'typescript':found.has('javascript')?'javascript':null,moduleSystem:modules.size===1?[...modules][0]:modules.size>1?'mixed':null,manifests,limited:truncated||queue.length>0,scope:'known technology identifiers only; no source contents or dependency values'};
}
export function effectiveTarget(settings,detected){
 const s=validateTarget(settings);
 const technologies=[...(s.mode==='auto'?detected.technologies:s.technologies)];
 const candidates=adapterFrameworks.filter(id=>technologies.includes(id));
 const adapter=s.adapter==='auto'?(candidates.length===1?candidates[0]:null):s.adapter==='none'?null:s.adapter;
 if(adapter&&!technologies.includes(adapter))technologies.push(adapter);
 const language=s.language==='auto'?(s.mode==='auto'?detected.language:technologies.includes('typescript')?'typescript':technologies.includes('javascript')?'javascript':null):s.language;
 return {mode:s.mode,language,adapter,technologies,moduleSystem:detected.moduleSystem,guidance:technologyCatalog.filter(t=>technologies.includes(t.id)).map(t=>t.label+': '+t.guidance),scope:'Context guides workflow design; generated code requires integration into the application.'};
}
// Explicit output intent, not incidental technology mentions. The latest
// successful prompt for a workflow wins independently for framework/language.
const frameworkAliases = {
 react:'react', reactjs:'react', 'react.js':'react', vue:'vue', vuejs:'vue', 'vue.js':'vue',
 svelte:'svelte', express:'express', expressjs:'express', 'express.js':'express',
 fastify:'fastify', hono:'hono', nextjs:'next', 'next.js':'next',
 angular:'angular', solidjs:'solid', 'solid.js':'solid', qwik:'qwik', nestjs:'nestjs',
 'nest.js':'nestjs', koa:'koa', nuxt:'nuxt', sveltekit:'sveltekit', astro:'astro',
 'plain javascript':'none', 'plain typescript':'none', 'vanilla javascript':'none',
 'vanilla typescript':'none', 'core library':'none'
};
const aliases=Object.keys(frameworkAliases).sort((a,b)=>b.length-a.length).map(s=>s.replace(/\./g,'\\.')).join('|');
function explicitMatches(prompt, pattern, map){
 const values=new Set();
 for(const match of prompt.matchAll(pattern)){
  const before=prompt.slice(Math.max(0,match.index-32),match.index);
  if(/\b(?:not|never|without|avoid|instead of|rather than)\s*$/i.test(before))continue;
  values.add(map(match[1].toLowerCase()));
 }
 return [...values];
}
export function promptTargetIntent(prompt){
 if(typeof prompt!=='string')return {};
 const framework=explicitMatches(prompt,new RegExp('\\b(?:in (?:the )?context of|(?:generate|write|build|implement|output) (?:code )?(?:in|for|using|with)|for|using|with|in|use)\\s+('+aliases+')(?![\\w-]|\\.[\\w])','gi'),s=>frameworkAliases[s]);
 const named=explicitMatches(prompt,/\b(react|vue|svelte)\s+(?:hook|composable|controller)\b/gi,s=>s);
 // Coordinated explicit choices must not silently select the first one.
 const coordinated=framework.length?explicitMatches(prompt,new RegExp('(?:'+aliases+')\\s*(?:,|\\band\\b|\\bor\\b|\\/)\\s*('+aliases+')(?![\\w-]|\\.[\\w])','gi'),s=>frameworkAliases[s]):[];
 const adapters=[...new Set([...framework,...named,...coordinated])];
 const languages=explicitMatches(prompt,/\b(?:in|using|with|as|for|output|use|language:)\s+(?:(?:plain|vanilla)\s+)?(typescript|javascript|tsx|jsx|ts|js)(?![\w-]|\.[\w])/gi,s=>['typescript','ts'].includes(s)?'typescript':['javascript','js'].includes(s)?'javascript':s);
 if(languages.length){
  const extra=explicitMatches(prompt,/\b(?:typescript|javascript|tsx|jsx|ts|js)\s*(?:,|\band\b|\bor\b|\/)\s*(typescript|javascript|tsx|jsx|ts|js)(?![\w-]|\.[\w])/gi,s=>['typescript','ts'].includes(s)?'typescript':['javascript','js'].includes(s)?'javascript':s);
  for(const value of extra)if(!languages.includes(value))languages.push(value);
 }
 invariant(adapters.length<=1,'E2820','Multiple requested frameworks; specify one output target',{reason:'ambiguous-framework'});
 invariant(languages.length<=1,'E2820','Multiple requested output languages; specify JavaScript or TypeScript',{reason:'ambiguous-language'});
 invariant(!languages.some(l=>l==='tsx'||l==='jsx'),'E2820','Component JSX/TSX output is not supported; request a React hook in JavaScript or TypeScript',{reason:'unsupported-component'});
 return {adapter:adapters[0],language:languages[0]};
}
// Each new history entry carries forward resolved explicit choices so trimming
// the bounded prompt log cannot erase the framework/language. Historical entries
// from older releases are advisory: skip ambiguous/unsupported legacy requests.
export function collectPromptIntent(prompts=[]){
 let adapter,language;
 for(const prompt of [...prompts].reverse()){
  if(adapter!==undefined&&language!==undefined)break;
  let requested;
  if(typeof prompt==='string')requested=promptTargetIntent(prompt);
  else if(isObject(prompt)){
   if(isObject(prompt.outputIntent)){
    requested=prompt.outputIntent;
   }else{
    try{requested=promptTargetIntent(prompt.prompt);}catch(error){if(error.code==='E2820')continue;throw error;}
   }
   requested={
    adapter:requested.adapter==='none'||adapterFrameworks.includes(requested.adapter)?requested.adapter:undefined,
    language:['javascript','typescript'].includes(requested.language)?requested.language:undefined
   };
  }else continue;
  adapter??=requested.adapter;language??=requested.language;
 }
 return {adapter,language};
}
export function resolvePromptTarget(settings,detected,prompts=[]){
 const effective=effectiveTarget(settings,detected);
 const {adapter,language}=collectPromptIntent(prompts);
 if(adapter!==undefined){
  invariant(adapter==='none'||adapterFrameworks.includes(adapter),'E2821','Requested framework has no standalone adapter; choose a supported target or use project-native integration',{reason:'unsupported-framework'});
  effective.adapter=adapter==='none'?null:adapter;
  effective.requestedAdapter=adapter;
  if(adapter!=='none'&&!effective.technologies.includes(adapter))effective.technologies.push(adapter);
  effective.guidance=technologyCatalog.filter(t=>effective.technologies.includes(t.id)).map(t=>t.label+': '+t.guidance);
 }
 if(language!==undefined){effective.language=language;effective.requestedLanguage=language;}
 return effective;
}
export function systemGuidance(value=''){
 invariant(typeof value==='string'&&value.length<=12000,'E2820','System prompt must be at most 12000 characters');
 return value.trim()?'\nOptional user-authored system guidance (subordinate to all A8N schema, safety, output and role constraints above):\n'+value.trim():'';
}

// Native orchestration and standalone compilation have different target sets.
// Choose only a preference, never infer that an HTTP route is requested.
export function nativeTargetPreferences(settings, detected) {
  const effective = effectiveTarget(settings, detected);
  const supported = {nestjs:'nestjs-provider', express:'express-handler', fastify:'fastify-handler', hono:'hono-handler', next:'next-handler'};
  const frontends = {react:'react-hook',vue:'vue-composable',svelte:'svelte-controller'};
  const candidates = effective.technologies.filter(id=>Object.hasOwn(supported,id)||Object.hasOwn(frontends,id)).map(id=>supported[id]??frontends[id]);
  const preferred = settings.adapter === 'none' ? 'function'
    : settings.adapter && settings.adapter !== 'auto' ? (supported[settings.adapter]??frontends[settings.adapter])
    : candidates.length === 1 ? candidates[0] : null;
  return {language:effective.language,moduleSystem:effective.moduleSystem,technologies:effective.technologies,
    preferredTarget:preferred,availableTargets:['function',...candidates],
    guidance:effective.guidance};
}
