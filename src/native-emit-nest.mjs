// NestJS provider target: an @Injectable orchestration class with constructor
// injection of existing providers. Services are value imports because Nest
// resolves constructor dependencies from emitted design:paramtypes metadata.
import { importBlock, body, callLine } from './native-emit-common.mjs';

export const typeEntries=plan=>[{...plan.input,type:true},...(plan.output?[{...plan.output,type:true}]:[])];
export function emitNestProvider(plan,facts,{ext}){
 const imports=importBlock([{external:'@nestjs/common',symbol:'Injectable'},...typeEntries(plan),...plan.services.map(s=>({file:s.file,symbol:s.symbol}))],plan.file,ext,[plan.name]);
 const params=plan.services.map(s=>'private readonly '+s.name+': '+s.symbol);
 const ctor=params.length>1||('  constructor('+params[0]+') {}').length>80?['  constructor(',...params.map(p=>'    '+p+','),'  ) {}']:['  constructor('+params[0]+') {}'];
 const sig=callLine('  ','async execute',['input: '+plan.input.symbol],(plan.output?': Promise<'+plan.output.symbol+'>':'')+' {');
 return [...imports,'','@Injectable()','export class '+plan.name+' {',...ctor,'',...sig,...body(plan,facts,s=>'this.'+s,'    '),'  }','}',''].join('\n');
}
