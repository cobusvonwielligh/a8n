// Express handler target: a factory taking explicit service instances and an
// explicit request-body parser, so no unchecked type assertion on req.body is
// emitted. Errors are forwarded to next() (Express 4 does not catch async errors).
import { importBlock, body, referenced } from './native-emit-common.mjs';

export function emitExpressHandler(plan,facts,{ext}){
 const imports=importBlock([...['NextFunction','Request','Response'].map(symbol=>({external:'express',symbol,type:true})),{...plan.input,type:true},...plan.services.map(s=>({file:s.file,symbol:s.symbol,type:true}))],plan.file,ext,[plan.name]);
 const members=plan.services.map(s=>s.name+': '+s.symbol),inline='services: { '+members.join('; ')+' }',parse='parse: (body: unknown) => '+plan.input.symbol;
 const head='export function '+plan.name;let sig=[head+'('+inline+', '+parse+') {'];
 if(sig[0].length>80)sig=[head+'(',...(('  '+inline+',').length<=80?['  '+inline+',']:['  services: {',...members.map(m=>'    '+m+';'),'  },']),'  '+parse+',',') {'];
 const lines=body(plan,facts,s=>'services.'+s,'      ');
 lines[lines.length-1]=lines[lines.length-1].replace(/^(\s*)return (.*);$/,'$1res.json($2);');
 return [...imports,'',...sig,'  return async (req: Request, res: Response, next: NextFunction) => {','    try {',...(referenced(plan).has('input')?['      const input = parse(req.body);']:[]),...lines,'    } catch (error) {','      next(error);','    }','  };','}',''].join('\n');
}
