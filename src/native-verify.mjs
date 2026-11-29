// Fake-run verification of deterministic emitter output. Generated TypeScript is
// compiled with ts.transpileModule and loaded as ES modules whose imports are
// rewritten by an AST transformer to inert stubs. No project module and no real
// service is loaded; callers supply hand-written fakes. This proves call order,
// argument flow, branch selection and DI metadata order against fakes only.
// It does not prove business semantics or real side effects.
import ts from 'typescript';
import { posix } from 'node:path';
import { invariant } from './util.mjs';
import {frontendTargets} from './native-plan.mjs';

const url=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
const keyOf=(from,spec)=>spec.startsWith('.')?posix.normalize(posix.join(posix.dirname(from),spec)).replace(/\.(?:mjs|cjs|js|ts)$/,''):spec;
const own=path=>path.replace(/\.(?:mjs|cjs|js|ts)$/,'');
let run=0;
// Minimal hand-written runtime: Jest/Vitest-compatible subset used by generated
// specs, DI metadata registry, and a @nestjs/testing module resolving by metadata.
const runtime=nonce=>`// a8n fake runtime ${nonce}
const meta = new Map(), tests = []; let seq = 0;
export const record = (target, types) => meta.set(target, types);
const injects = new Map();
// @Inject(token) on a constructor parameter overrides the emitted design:paramtypes entry.
export const inject = (target, index, token) => { const m = injects.get(target) ?? new Map(); m.set(index, token); injects.set(target, m); };
export const paramTypes = (target) => { const types = [...(meta.get(target) ?? [])]; for (const [i, t] of injects.get(target) ?? []) types[i] = t; return types; };
export const tests_ = tests;
export function describe(name, fn) { fn(); }
export function it(name, fn) { tests.push({ name, fn }); }
function fn() {
  const calls = [], invocationCallOrder = [], queue = [];
  const m = (...args) => { calls.push(args); invocationCallOrder.push(++seq); const q = queue.shift(); return q ? q() : undefined; };
  m.mock = { calls, invocationCallOrder };
  m.mockResolvedValueOnce = (v) => { queue.push(() => Promise.resolve(v)); return m; };
  m.mockReturnValueOnce = (v) => { queue.push(() => v); return m; };
  return m;
}
export const jest = { fn }, vi = { fn };
const eq = (a, b) => { if (Object.is(a, b)) return true; if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false; if (Array.isArray(a) !== Array.isArray(b)) return false; const ka = Object.keys(a), kb = Object.keys(b); return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && eq(a[k], b[k])); };
const fail = (m) => { throw new Error('Expectation failed: ' + m); };
function matchers(actual, negate) {
  const check = (ok, m) => { if (ok === negate) fail((negate ? 'not ' : '') + m); };
  return {
    toBe: (e) => check(Object.is(actual, e), 'toBe'),
    toEqual: (e) => check(eq(actual, e), 'toEqual'),
    toHaveBeenCalledTimes: (n) => check(actual.mock.calls.length === n, 'toHaveBeenCalledTimes ' + n),
    toHaveBeenNthCalledWith: (n, ...args) => check(actual.mock.calls.length >= n && eq(actual.mock.calls[n - 1], args), 'toHaveBeenNthCalledWith ' + n),
  };
}
export function expect(actual) {
  const m = matchers(actual, false);
  m.not = matchers(actual, true);
  m.resolves = Object.fromEntries(Object.keys(matchers(null, false)).map((k) => [k, async (...a) => matchers(await actual, false)[k](...a)]));
  return m;
}
export class Test {
  static createTestingModule({ providers = [] }) {
    return { compile: async () => {
      const map = new Map();
      for (const p of providers) typeof p === 'function' ? map.set(p, { cls: p }) : map.set(p.provide, { value: p.useValue });
      const get = (t) => { const e = map.get(t); if (!e) throw new Error('Nest cannot resolve a dependency'); if ('value' in e) return e.value; if (!e.instance) e.instance = new e.cls(...paramTypes(e.cls).map(get)); return e.instance; };
      return { get };
    } };
  }
}
`;
const compile=(code,file,rewrite)=>ts.transpileModule(code,{fileName:file,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,experimentalDecorators:true,emitDecoratorMetadata:true,isolatedModules:true},transformers:{before:[ctx=>sf=>ts.visitEachChild(sf,n=>ts.isImportDeclaration(n)&&!n.importClause?.isTypeOnly?ctx.factory.updateImportDeclaration(n,n.modifiers,n.importClause,ctx.factory.createStringLiteral(rewrite(n.moduleSpecifier.text)),n.attributes):n,ctx)]}}).outputText;
function valueImports(m){const sf=ts.createSourceFile(m.path,m.code,ts.ScriptTarget.Latest,true);return sf.statements.filter(ts.isImportDeclaration).filter(d=>!d.importClause?.isTypeOnly).map(d=>({key:keyOf(m.path,d.moduleSpecifier.text),names:d.importClause?.namedBindings&&ts.isNamedImports(d.importClause.namedBindings)?d.importClause.namedBindings.elements.filter(e=>!e.isTypeOnly).map(e=>(e.propertyName??e.name).text):[]}));}
// modules: generated files in dependency order. Every other import becomes a stub.
async function load(modules){
 const rt=url(runtime(++run)),generated=new Set(modules.map(m=>own(m.path))),stubs=new Map(),urls=new Map();
 for(const m of modules)for(const i of valueImports(m))if(!generated.has(i.key)){const s=stubs.get(i.key)??new Set();i.names.forEach(n=>s.add(n));stubs.set(i.key,s);}
 const special={'react':n=>n==='useCallback'?'export const useCallback = (callback) => callback;':'export const '+n+' = undefined;','express':n=>'export const '+n+' = undefined;','fastify':n=>'export const '+n+' = undefined;','@nestjs/common':n=>n==='Inject'?'import { inject as __a8nInject } from '+JSON.stringify(rt)+';\nexport const Inject = (token) => (target, key, index) => __a8nInject(target, index, token);':'export const '+n+' = () => (target) => target;','@nestjs/testing':n=>'export { '+n+' } from '+JSON.stringify(rt)+';','vitest':n=>'export { '+n+' } from '+JSON.stringify(rt)+';'};
 const stubUrl=new Map([...stubs].map(([k,names])=>[k,url([...names].sort().map(n=>special[k]?special[k](n):'export class '+n+' {}\nObject.defineProperty('+n+', "a8nToken", { value: '+JSON.stringify(k+'#'+n)+' });').join('\n'))]));
 for(const m of modules){
  const out=compile(m.code,m.path,spec=>{const k=keyOf(m.path,spec);if(generated.has(k)){invariant(urls.has(k),'E2948','Generated modules must load in dependency order');return urls.get(k);}return stubUrl.get(k);});
  // Shadow Reflect and Jest globals inside the module; the process globals are untouched.
  const declared=new Set(valueImports(m).flatMap(i=>i.names)),globals=['describe','it','expect','jest'].filter(n=>!declared.has(n));
  const prelude='import { record as __a8nRecord'+globals.map(n=>', '+n).join('')+' } from '+JSON.stringify(rt)+';\nconst Reflect = { metadata: (k, v) => (target) => { if (k === "design:paramtypes") __a8nRecord(target, v); } };\n';
  urls.set(own(m.path),url(prelude+out));
 }
 return {runtime:await import(rt),urls};
}
const tokenOf=s=>s.token?own(s.token.file)+'#'+s.token.symbol:own(s.file)+'#'+s.symbol;
// Runs the generated workflow against fakes keyed by plan service name.
export async function fakeRun(preview,{input,fakes,parse=body=>body}){
 const plan=preview.plan,main=preview.files.find(f=>f.role==='workflow')??preview.files[0];
 const {runtime:rt,urls}=await load([{path:main.path,code:main.after}]),mod=await import(urls.get(own(main.path)));
 if(plan.version===1||plan.target==='function')return {result:await mod[plan.name](input,fakes)};
 if(frontendTargets.includes(plan.target)){try{return {result:await mod[plan.name](fakes)(input)};}catch(error){return {error};}}
 if(plan.target==='fastify-handler'){try{return {result:await mod[plan.name](fakes,parse)({body:input})};}catch(error){return {error};}}
 if(plan.target==='hono-handler'||plan.target==='next-handler'){
  try{const request={json:async()=>input},response=await mod[plan.name](fakes,parse)(plan.target==='hono-handler'?{req:request,json:value=>Response.json(value)}:request);return {result:await response.json()};}catch(error){return {error};}
 }
 if(plan.target==='express-handler'){const out={};await mod[plan.name](fakes,parse)({body:input},{json:v=>{out.result=v;}},e=>{out.error=e;});return out;}
 const Cls=mod[plan.name];invariant(typeof Cls==='function','E2948','Generated class is not exported');
 const byToken=new Map(plan.services.map(s=>[tokenOf(s),s.name])),injected=rt.paramTypes(Cls).map(p=>byToken.get(p?.a8nToken));
 invariant(injected.length===plan.services.length&&injected.every(Boolean),'E2948','Constructor metadata does not match planned services');
 return {result:await new Cls(...injected.map(n=>fakes[n])).execute(input),injected};
}
// Executes the generated spec with the runtime above. Returns per-test outcomes.
export async function runGeneratedSpec(preview){
 const main=preview.files.find(f=>f.role==='workflow'),spec=preview.files.find(f=>f.role==='spec');
 invariant(main&&spec,'E2948','Preview has no generated spec');
 const {runtime:rt,urls}=await load([{path:main.path,code:main.after},{path:spec.path,code:spec.after}]);
 await import(urls.get(own(spec.path)));
 const results=[];for(const t of rt.tests_){try{await t.fn();results.push({name:t.name,passed:true});}catch(e){results.push({name:t.name,passed:false,error:String(e.message).slice(0,200)});}}
 return {total:results.length,passed:results.filter(r=>r.passed).length,results};
}
