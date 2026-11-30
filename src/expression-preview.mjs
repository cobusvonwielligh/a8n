// Pure, bounded preview using the compiler's own grammar. No eval, generated
// code execution, remote requests, workflow execution, or file access.
import {parseValue} from './expressions.mjs';
import {invariant,keys,isObject} from './util.mjs';
const finite=value=>{invariant(typeof value==='number'&&Number.isFinite(value),'E1200','Expected a finite number');return value;};
export function previewExpression(request){
 keys(request,['value','sample','expected'],'expression preview');
 const {value,sample,expected}=request;
 invariant(isObject(sample),'E1200','Provide an incoming JSON object');
 invariant(expected===undefined||['number','string','boolean'].includes(expected),'E1200','Unsupported operand type');
 const encoded=JSON.stringify(sample);
 invariant(typeof encoded==='string'&&encoded.length<=256*1024,'E1200','Preview sample exceeds the limit');
 const json=JSON.parse(encoded);
 const e=parseValue(value);
 function run(node){
  switch(node.kind){
   case 'literal':return node.value;
   case 'path':{
    let current=json;
    for(const key of node.path){
     invariant(isObject(current)&&Object.hasOwn(current,key),'E1200','Missing sample property: '+key);
     current=current[key];
    }
    return current;
   }
   case 'unary':return finite(-finite(run(node.value)));
   case 'round':return finite(Math.round(finite(run(node.value))));
   case 'math':{
    const methods={round:Math.round,floor:Math.floor,ceil:Math.ceil,abs:Math.abs};
    invariant(Object.hasOwn(methods,node.method),'E1200','Unsupported Math method');
    return finite(methods[node.method](finite(run(node.value))));
   }
   case 'binary':{
    const a=finite(run(node.left)),b=finite(run(node.right));
    switch(node.op){
     case '+':return finite(a+b);case '-':return finite(a-b);case '*':return finite(a*b);case '/':return finite(a/b);case '%':return finite(a%b);
     default:invariant(false,'E1200','Unsupported arithmetic operation');
    }
    break;
   }
   default:invariant(false,'E1200','Unsupported expression');
  }
 }
 const result=run(e);
 invariant(expected===undefined||typeof result===expected,'E1200','Expected '+expected+' result');
 return {kind:e.kind,value:result,type:result===null?'null':Array.isArray(result)?'array':typeof result};
}
