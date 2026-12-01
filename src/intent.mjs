import { NexusError, invariant } from './util.mjs';
import { effectiveTarget, promptTargetIntent, technologyCatalog, nativeFrameworkTargets } from './repo-target.mjs';
// Conservative deterministic guard for clearly requested effects. This compiler
// currently has no effectful node lowering. Do not pass a payload off as delivery.
const effects=[
 ['message',/\b(?:send|deliver|dispatch|reply|respond|post|broadcast|notify)\b[\s\S]{0,100}\b(?:whatsapp|sms|email|telegram|slack|message|notification)\b|\b(?:whatsapp|sms|email|telegram|slack)\b[\s\S]{0,100}\b(?:send|deliver|dispatch|reply|bot|broadcast)\b/i],
 ['persistence',/\b(?:insert|persist|save|store|write|update|delete|create|send|sending)\b[\s\S]{0,65}\b(?:database|postgres(?:ql)?|mysql|mongodb|prisma|drizzle|typeorm|mongoose|sqlite|database record)\b/i],
 ['payment',/\b(?:charge|process|capture|refund|authorize)\b[\s\S]{0,55}\b(?:payment|credit card|stripe|transaction)\b/i],
 ['state',/\b(?:update|set|write to|save to|persist to|use|using|dispatch)\b[^.!?\n]{0,55}\b(?:state store|zustand|redux|pinia|vuex|jotai|mobx|xstate|svelte store|store)\b/i],
 ['queue',/\b(?:enqueue|publish|schedule|dispatch|add|send)\b[^.!?\n]{0,55}\b(?:job queue|queue|bullmq|job)\b/i],
 ['network',/\b(?:call|invoke|fetch|request)\b[\s\S]{0,65}\b(?:external api|third.party api|http endpoint|web service|axios)\b/i]
];
// Recognize only the bounded, fully implemented monitoring request. Extra
// requirements fall through to normal planning rather than being discarded.
export function bmiMonitorIntent(prompt){
 const text=String(prompt??'').trim().toLowerCase().replace(/\s+/g,' ').replace(/[.!?]+$/,'');
 return /^(?:create (?:a |new |a new )?workflow for )?(?:updating|update) (?:the )?bmi (?:info|information) every 5 minutes(?: on a (?:schedule|shedule))? and (?:checks?|checking) (?:whether|weather) you are obese[,.]? (?:if you are obese,? (?:an )?alert (?:appear|appears|should appear) on the main page|and show an alert on the main page)$/.test(text) ||
  text==='check the latest bmi every 5 minutes and show an obesity alert on the main page';
}
export function externalEffect(prompt){
 const text=String(prompt??'');
 if(bmiMonitorIntent(text))return 'browser-monitor';
 // Permit explicitly payload-only tasks without suggesting that they send anything.
 if(/\b(?:only|just)\s+(?:prepare|validate|format|construct|build|return)\b/i.test(text)&&!/\b(?:then|and)\s+(?:send|deliver|charge|persist|call|dispatch|save|store|write|update|insert|delete|enqueue|publish|set)\b/i.test(text))return;
 return effects.find(([,pattern])=>pattern.test(text))?.[0];
}

export function requireSupportedIntent(prompt){
 const effect=externalEffect(prompt);
 if(effect)throw new NexusError('E2931','Standalone compilation cannot perform external actions. Use project-native integration (a8n integrate) with existing typed service bindings. No workflow was replaced.',{effect});
}

// Catalog technologies without a dedicated emitter can use verified typed
// service orchestration; this does not imply framework-specific codegen.
export function promptRoute(prompt,settings,detected,{nativeFallback=false}={}){
 const effect=externalEffect(prompt);
 if(!effect&&!nativeFallback)return {mode:'workflow'};
 const requested=promptTargetIntent(prompt),effective=effectiveTarget(settings,detected);
 const selected=effective.technologies.filter(id=>detected.technologies.includes(id));
 const client=selected.filter(id=>['react','vue','svelte'].includes(id));
 const frameworks=selected.filter(id=>technologyCatalog.some(t=>t.id===id&&['frontend','framework'].includes(t.category)));
 const supported=frameworks.filter(id=>Object.hasOwn(nativeFrameworkTargets,id));
 const explicit=requested.adapter??(settings.adapter!=='auto'?settings.adapter:undefined);
 if(explicit&&explicit!=='none')invariant(detected.technologies.includes(explicit),'E2940','Requested framework is not detected in this repository',{reason:'native-framework-missing'});
 if(!explicit&&!effective.adapter&&client.length>1)throw new NexusError('E2820','Multiple frontend frameworks detected; select the intended framework',{reason:'ambiguous-framework'});
 const framework=explicit??effective.adapter??(client.length===1?client[0]:supported.length===1?supported[0]:frameworks.length===1?frameworks[0]:'none');
 // Even a project without detected JS/TS should get a native contract
 // diagnostic, not be sent back to a compiler that cannot perform the effect.
 return {mode:'native',framework,effect:effect??'standalone-refused'};
}
