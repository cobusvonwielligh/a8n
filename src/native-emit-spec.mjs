// Generated unit spec for the nestjs-provider target. Uses Test.createTestingModule
// with useValue fakes. Inputs and step results are sentinel objects, so argument
// expectations reuse the plan's own data-flow expressions against those sentinels.
import { importBlock, expr, literal, callLine } from './native-emit-common.mjs';
import { typeEntries } from './native-emit-nest.mjs';
import { invariant } from './util.mjs';

const RESERVED=['moduleRef','subject','callOrder'];
function sentinel(name,paths,indent){
 const tree=new Map();for(const p of paths){let n=tree;for(const seg of p){if(!n.has(seg))n.set(seg,new Map());n=n.get(seg);}}
 const print=(n,label,ind)=>n.size?['{',ind+'  a8n: '+literal(label)+',',...[...n].sort(([a],[b])=>a<b?-1:a>b?1:0).flatMap(([k,c])=>{const v=print(c,label+'.'+k,ind+'  ');v[0]=ind+'  '+k+': '+v[0];v[v.length-1]+=',';return v;}),ind+'}']:[literal(label)];
 const v=print(tree,name,indent);
 return v.length===1?['{',indent+'  a8n: '+literal(name)+',',indent+'}']:v;
}
export function runnerOf(pkg){
 const deps={...(pkg?.dependencies??{}),...(pkg?.devDependencies??{})},script=String(pkg?.scripts?.test??'');
 return /\bvitest\b/.test(script)||(deps.vitest&&!/\bjest\b/.test(script))?'vitest':deps.jest||/\bjest\b/.test(script)?'jest':null;
}
export function emitNestSpec(plan,facts,{ext,runner,file}){
 invariant(!plan.steps.some(s=>s.when),'E2942','Generated specs support unconditional plans only',{code:'SPEC_CONDITIONAL'});
 for(const n of RESERVED)invariant(!plan.services.some(s=>s.name===n)&&!plan.steps.some(s=>s.id===n),'E2941','Plan identifier conflicts with generated spec',{code:'NAME_CONFLICT',symbol:n});
 const fn=runner==='vitest'?'vi.fn()':'jest.fn()',paths=new Map([['input',[]],...plan.steps.map(s=>[s.id,[]])]);
 const use=a=>{if('ref' in a&&a.path.length)paths.get(a.ref)?.push(a.path);};
 plan.steps.forEach(s=>s.args.forEach(use));use(plan.returns);
 const entries=[{external:'@nestjs/testing',symbol:'Test'},...(runner==='vitest'?['describe','expect','it','vi'].map(symbol=>({external:'vitest',symbol})):[]),{file:plan.file,symbol:plan.name},...typeEntries(plan).filter(e=>e.symbol===plan.input.symbol),...plan.services.map(s=>s.token?{file:s.token.file,symbol:s.token.symbol}:{file:s.file,symbol:s.symbol})];
 const L=[...importBlock(entries,file,ext),'',"describe('"+plan.name+"', () => {","  it('calls services in plan order with planned arguments', async () => {"];
 const inp=sentinel('input',paths.get('input'),'    ');inp[0]='    const input = '+inp[0];inp[inp.length-1]+=' as unknown as '+plan.input.symbol+';';L.push(...inp);
 for(const s of plan.steps){const v=sentinel(s.id,paths.get(s.id),'    ');v[0]='    const '+s.id+' = '+v[0];v[v.length-1]+=';';L.push(...v);}
 for(const svc of plan.services){
  const methods=[...new Set(plan.steps.filter(s=>s.service===svc.name).map(s=>s.method))];
  L.push('    const '+svc.name+' = {');
  for(const m of methods){const chain=plan.steps.filter(s=>s.service===svc.name&&s.method===m).map(s=>'.'+(facts.steps.get(s.id)?.thenable===false?'mockReturnValueOnce':'mockResolvedValueOnce')+'('+s.id+')').join('');L.push('      '+m+': '+fn+chain+',');}
  L.push('    };');
 }
 L.push('    const moduleRef = await Test.createTestingModule({','      providers: [','        '+plan.name+',',...plan.services.map(s=>'        { provide: '+(s.token?.symbol??s.symbol)+', useValue: '+s.name+' },'),'      ],','    }).compile();','    const subject = moduleRef.get('+plan.name+');','');
 L.push('    await expect(subject.execute(input)).resolves.toBe('+expr(plan.returns)+');');
 const nth=new Map(),order=[];
 for(const s of plan.steps){const key=s.service+'.'+s.method,n=(nth.get(key)??0)+1;nth.set(key,n);order.push(key+'.mock.invocationCallOrder['+(n-1)+']');L.push(...callLine('    ','expect('+key+').toHaveBeenNthCalledWith',[String(n),...s.args.map(expr)],';'));}
 for(const [key,n] of nth)L.push('    expect('+key+').toHaveBeenCalledTimes('+n+');');
 if(order.length>1){L.push('    const callOrder = [',...order.map(o=>'      '+o+','),'    ];','    expect(callOrder).toEqual([...callOrder].sort((a, b) => a - b));');}
 L.push('  });','});','');
 return L.join('\n');
}
