// NestJS provider target: an @Injectable orchestration class with constructor
// injection of existing providers. Services are value imports because Nest
// resolves constructor dependencies from emitted design:paramtypes metadata.
import { importBlock, body, callLine } from './native-emit-common.mjs';

export const typeEntries=plan=>[{...plan.input,type:true},...(plan.output?[{...plan.output,type:true}]:[])];
export function emitNestProvider(plan,facts,{ext}){
 const tokens=plan.services.some(s=>s.token);
 // Token-bound ports are type-only imports when they are interfaces; the token is a value import.
 const imports=importBlock([{external:'@nestjs/common',symbol:'Injectable'},...(tokens?[{external:'@nestjs/common',symbol:'Inject'}]:[]),...typeEntries(plan),...plan.services.flatMap(s=>[{file:s.file,symbol:s.symbol,type:!!(s.token&&facts.services.get(s.name)?.typeOnly)},...(s.token?[{file:s.token.file,symbol:s.token.symbol}]:[])])],plan.file,ext,[plan.name]);
 const params=plan.services.map(s=>'private readonly '+s.name+': '+s.symbol);
 const ctor=tokens?['  constructor(',...plan.services.flatMap((s,i)=>[...(s.token?['    @Inject('+s.token.symbol+')']:[]),'    '+params[i]+',']),'  ) {}']:params.length>1||('  constructor('+params[0]+') {}').length>80?['  constructor(',...params.map(p=>'    '+p+','),'  ) {}']:['  constructor('+params[0]+') {}'];
 const sig=callLine('  ','async execute',['input: '+plan.input.symbol],(plan.output?': Promise<'+plan.output.symbol+'>':'')+' {');
 return [...imports,'','@Injectable()','export class '+plan.name+' {',...ctor,'',...sig,...body(plan,facts,s=>'this.'+s,'    '),'  }','}',''].join('\n');
}
