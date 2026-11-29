import { NexusError, invariant } from './util.mjs';
import { effectiveTarget, promptTargetIntent } from './repo-target.mjs';
// Conservative deterministic guard for clearly requested effects. This compiler
// currently has no effectful node lowering. Do not pass a payload off as delivery.
const effects=[
 ['message',/\b(?:send|deliver|dispatch|reply|respond|post|broadcast|notify)\b[\s\S]{0,100}\b(?:whatsapp|sms|email|telegram|slack|message|notification)\b|\b(?:whatsapp|sms|email|telegram|slack)\b[\s\S]{0,100}\b(?:send|deliver|dispatch|reply|bot|broadcast)\b/i],
 ['persistence',/\b(?:insert|persist|save|store|write|update|delete|create|send|sending)\b[\s\S]{0,65}\b(?:database|postgres|mysql|mongodb|prisma|database record)\b/i],
 ['payment',/\b(?:charge|process|capture|refund|authorize)\b[\s\S]{0,55}\b(?:payment|credit card|stripe|transaction)\b/i],
 ['network',/\b(?:call|invoke|fetch|request)\b[\s\S]{0,65}\b(?:external api|third.party api|http endpoint|web service)\b/i]
];
export function externalEffect(prompt){
 const text=String(prompt??'');
 // Permit explicitly payload-only tasks without suggesting that they send anything.
 if(/\b(?:only|just)\s+(?:prepare|validate|format|construct|build|return)\b/i.test(text)&&!/\b(?:then|and)\s+(?:send|deliver|charge|persist|call|dispatch)\b/i.test(text))return;
 return effects.find(([,pattern])=>pattern.test(text))?.[0];
}

export function requireSupportedIntent(prompt){
 const effect=externalEffect(prompt);
 if(effect)throw new NexusError('E2931','Standalone compilation cannot perform external actions. Use project-native integration (a8n integrate) with existing typed service bindings. No workflow was replaced.',{effect});
}

// The standalone compiler remains effect-free. Route only positively detected
// client frameworks to the independently typechecked native integration path.
export function promptRoute(prompt,settings,detected){
 const effect=externalEffect(prompt)??(/\b(?:update|set|write to|save to|persist to|use|using)\b[^.!?\n]{0,55}\b(?:state store|zustand|redux|pinia|svelte store|store)\b/i.test(String(prompt??''))?'state':undefined);
 if(!effect)return {mode:'workflow'};
 const requested=promptTargetIntent(prompt),effective=effectiveTarget(settings,detected);
 const candidates=effective.technologies.filter(id=>['react','vue','svelte'].includes(id)&&detected.technologies.includes(id));
 // Next.js may coexist with React. A single detected client framework is
 // actionable when auto-selection has no unique server/client adapter.
 const framework=requested.adapter??effective.adapter??(settings.adapter==='auto'&&candidates.length===1?candidates[0]:undefined);
 if(!['react','vue','svelte'].includes(framework)||!detected.technologies.includes(framework))return {mode:'workflow'};
 invariant((requested.language??effective.language)!=='javascript','E2940','Project-native integration currently requires TypeScript declarations; native JavaScript is not supported.',{reason:'native-typescript-required'});
 return {mode:'native',framework,effect};
}

