// Hono and Next.js route factories with explicit, caller-owned request validation.
// No route registration or error semantics are invented by the generator.
import {importBlock,body,referenced} from './native-emit-common.mjs';
export function emitWebHandler(plan,facts,{ext}){
 const hono=plan.target==='hono-handler';
 const imports=importBlock([...(hono?[{external:'hono',symbol:'Context',type:true}]:[]),{...plan.input,type:true},...plan.services.map(s=>({file:s.file,symbol:s.symbol,type:true}))],plan.file,ext,[plan.name]);
 const members=plan.services.map(s=>s.name+': '+s.symbol),inline='services: { '+members.join('; ')+' }',parse='parse: (body: unknown) => '+plan.input.symbol;
 const head='export function '+plan.name;
 let sig=[head+'('+inline+', '+parse+') {'];
 if(sig[0].length>80)sig=[head+'(',...(('  '+inline+',').length<=80?['  '+inline+',']:['  services: {',...members.map(m=>'    '+m+';'),'  },']),'  '+parse+',',') {'];
 const lines=body(plan,facts,s=>'services.'+s,'    ');
 lines[lines.length-1]=lines.at(-1).replace(/^(\s*)return (.*);$/,'$1return '+(hono?'context':'Response')+'.json($2);');
 return [...imports,'',...sig,'  return async ('+(hono?'context: Context':'request: Request')+') => {',...(referenced(plan).has('input')?['    const input = parse(await '+(hono?'context.req':'request')+'.json());']:[]),...lines,'  };','}',''].join('\n');
}
