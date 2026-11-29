import { importBlock, body } from './native-emit-common.mjs';
import { typeEntries } from './native-emit-nest.mjs';
// Function target (v2): real type names, optional declared return type.
export function emitFunction(plan,facts,{ext}){
 const imports=importBlock([...typeEntries(plan),...plan.services.map(s=>({file:s.file,symbol:s.symbol,type:true}))],plan.file,ext,[plan.name]);
 const members=plan.services.map(s=>s.name+': '+s.symbol),ret=plan.output?': Promise<'+plan.output.symbol+'>':'';
 const inline='services: { '+members.join('; ')+' }',head='export async function '+plan.name;
 let sig=[head+'(input: '+plan.input.symbol+', '+inline+')'+ret+' {'];
 if(sig[0].length>80)sig=('  '+inline+',').length<=80?[head+'(','  input: '+plan.input.symbol+',','  '+inline+',',')'+ret+' {']:[head+'(','  input: '+plan.input.symbol+',','  services: {',...members.map(m=>'    '+m+';'),'  },',')'+ret+' {'];
 return [...imports,'',...sig,...body(plan,facts,s=>'services.'+s,'  '),'}',''].join('\n');
}
