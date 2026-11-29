import { NexusError } from './util.mjs';
// Conservative deterministic guard for clearly requested effects. This compiler
// currently has no effectful node lowering. Do not pass a payload off as delivery.
const effects=[
 ['message',/\b(?:send|deliver|dispatch|reply|respond|post|broadcast|notify)\b[\s\S]{0,100}\b(?:whatsapp|sms|email|telegram|slack|message|notification)\b|\b(?:whatsapp|sms|email|telegram|slack)\b[\s\S]{0,100}\b(?:send|deliver|dispatch|reply|bot|broadcast)\b/i],
 ['persistence',/\b(?:insert|persist|save|store|write|update|delete|create)\b[\s\S]{0,65}\b(?:database|postgres|mysql|mongodb|prisma|database record)\b/i],
 ['payment',/\b(?:charge|process|capture|refund|authorize)\b[\s\S]{0,55}\b(?:payment|credit card|stripe|transaction)\b/i],
 ['network',/\b(?:call|invoke|fetch|request)\b[\s\S]{0,65}\b(?:external api|third.party api|http endpoint|web service)\b/i]
];
export function requireSupportedIntent(prompt){
 const text=String(prompt??'');
 // Permit explicitly payload-only tasks without suggesting that they send anything.
 if(/\b(?:only|just)\s+(?:prepare|validate|format|construct|build|return)\b/i.test(text)&&!/\b(?:then|and)\s+(?:send|deliver|charge|persist|call|dispatch)\b/i.test(text))return;
 const effect=effects.find(([,pattern])=>pattern.test(text));
 if(effect)throw new NexusError('E2931','Requested external action is not supported by native compilation. No workflow was replaced.',{effect:effect[0]});
}
