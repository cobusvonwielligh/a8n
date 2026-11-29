// Client orchestration uses caller-owned, typed service ports. No new HTTP
// endpoint, global store, credentials or runtime service imports are invented.
import {importBlock,body,referenced} from './native-emit-common.mjs';
import {typeEntries} from './native-emit-nest.mjs';

export function emitFrontend(plan,facts,{ext}){
 const react=plan.target==='react-hook';
 const imports=importBlock([...(react?[{external:'react',symbol:'useCallback'}]:[]),...typeEntries(plan),...plan.services.map(s=>({file:s.file,symbol:s.symbol,type:true}))],plan.file,ext,[plan.name]);
 const members=plan.services.map(s=>s.name+': '+s.symbol),inline='services: { '+members.join('; ')+' }',head='export function '+plan.name;
 const sig=(head+'('+inline+') {').length<=80?[head+'('+inline+') {']:[head+'(','  services: {',...members.map(m=>'    '+m+';'),'  },',') {'];
 const parameter=(referenced(plan).has('input')?'input':'_input')+': '+plan.input.symbol;
 const ret=plan.output?': Promise<'+plan.output.symbol+'>':'';
 const lines=body(plan,facts,s=>'services.'+s,'    ');
 return [...imports,'',...sig,'  return '+(react?'useCallback(async (':'async (')+parameter+')'+ret+' => {',...lines,react?'  }, [services]);':'  };','}',''].join('\n');
}
