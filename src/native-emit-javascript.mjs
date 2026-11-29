// Deterministic JavaScript ESM emission with JSDoc contracts. No runtime imports
// of the project service implementations: the caller owns their instances.
import {posix} from 'node:path';
import {body,referenced} from './native-emit-common.mjs';
const refType=(plan,facts,ref)=>{
 let spec=posix.relative(posix.dirname(plan.file),ref.file).replace(/\.ts$/,'.js');
 if(!spec.startsWith('.'))spec='./'+spec;
 return (facts.references.get(ref.file+'#'+ref.symbol)?.value?'typeof ':'')+"import("+JSON.stringify(spec)+")."+ref.symbol;
};
const comment=(lines,indent='')=>[indent+'/**',...lines.map(l=>indent+' * '+l),indent+' */'];
export function emitJavascriptNative(plan,facts){
 const type=r=>refType(plan,facts,r),services='{'+plan.services.map(s=>s.name+': '+type(s)).join(', ')+'}';
 const input=type(plan.input),output=plan.output?type(plan.output):null,ret=output?'@returns {Promise<'+output+'>}':null;
 const fn=plan.name,used=referenced(plan).has('input'),param=used?'input':'_input';
 const serviceDoc='@param {'+services+'} services';
 const lines=['// @ts-check'];
 if(plan.target==='react-hook')lines.push("import { useCallback } from 'react';");
 lines.push('');
 if(plan.target==='function')return [...lines,...comment(['@param {'+input+'} input',serviceDoc,...(ret?[ret]:[])]),'export async function '+fn+'(input, services) {',...body(plan,facts,s=>'services.'+s,'  '),'}',''].join('\n');
 if(['react-hook','vue-composable','svelte-controller'].includes(plan.target)){
  lines.push(...comment([serviceDoc]),'export function '+fn+'(services) {');
  // The inline annotation types the callback even when the framework has no
  // contextual typing for its generic callback parameter.
  const docs='/** @param {'+input+'} '+param+' '+(ret?ret+' ':'')+'*/';
  lines.push('  return '+(plan.target==='react-hook'?'useCallback(':'')+docs+' async ('+param+') => {',...body(plan,facts,s=>'services.'+s,'    '),plan.target==='react-hook'?'  }, [services]);':'  };','}');
  return lines.join('\n')+'\n';
 }
 const express=plan.target==='express-handler',fastify=plan.target==='fastify-handler',hono=plan.target==='hono-handler';
 lines.push(...comment([serviceDoc,'@param {(body: unknown) => '+input+'} parse']),'export function '+fn+'(services, parse) {');
 const doc=express?"@param {import('express').Request} req @param {import('express').Response} res @param {import('express').NextFunction} next":fastify?"@param {import('fastify').FastifyRequest} request":hono?"@param {import('hono').Context} context":"@param {Request} request";
 const args=express?'req, res, next':hono?'context':'request',indent=express?'      ':'    ';
 lines.push('  return /** '+doc+' */ async ('+args+') => {');
 if(express)lines.push('    try {');
 if(used)lines.push(indent+'const input = parse('+(express?'req.body':fastify?'request.body':'await '+(hono?'context.req':'request')+'.json()')+');');
 const statements=body(plan,facts,s=>'services.'+s,indent);
 if(express)statements[statements.length-1]=statements.at(-1).replace(/^(\s*)return (.*);$/,'$1res.json($2);');
 else if(!fastify)statements[statements.length-1]=statements.at(-1).replace(/^(\s*)return (.*);$/,'$1return '+(hono?'context':'Response')+'.json($2);');
 lines.push(...statements);
 if(express)lines.push('    } catch (error) {','      next(error);','    }');
 lines.push('  };','}','');
 return lines.join('\n');
}
