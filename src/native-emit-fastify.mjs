// Fastify route handler target. Fastify resolves an async handler's return value
// as the reply and routes thrown errors to its error handler, so no reply/next
// plumbing is emitted. The request body is parsed by an explicit parser.
import { importBlock, body, referenced } from './native-emit-common.mjs';

export function emitFastifyHandler(plan,facts,{ext}){
 const imports=importBlock([{external:'fastify',symbol:'FastifyRequest',type:true},{...plan.input,type:true},...(plan.output?[{...plan.output,type:true}]:[]),...plan.services.map(s=>({file:s.file,symbol:s.symbol,type:true}))],plan.file,ext,[plan.name]);
 const members=plan.services.map(s=>s.name+': '+s.symbol),inline='services: { '+members.join('; ')+' }',parse='parse: (body: unknown) => '+plan.input.symbol;
 const head='export function '+plan.name;let sig=[head+'('+inline+', '+parse+') {'];
 if(sig[0].length>80)sig=[head+'(',...(('  '+inline+',').length<=80?['  '+inline+',']:['  services: {',...members.map(m=>'    '+m+';'),'  },']),'  '+parse+',',') {'];
 const ret=plan.output?': Promise<'+plan.output.symbol+'>':'';
 return [...imports,'',...sig,'  return async (request: FastifyRequest)'+ret+' => {',...(referenced(plan).has('input')?['    const input = parse(request.body);']:[]),...body(plan,facts,s=>'services.'+s,'    '),'  };','}',''].join('\n');
}
