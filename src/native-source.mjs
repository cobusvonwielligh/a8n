// Conservative reverse compiler for the generated orchestration subset.
// Never executes project code. Full re-emission comparison rejects unrepresented edits.
import ts from 'typescript';
import {normalizePlan,frontendTargets} from './native-plan.mjs';
import {invariant} from './util.mjs';
const bad=(condition,message)=>invariant(condition,'E2948',message);
function parse(source){
 bad(typeof source==='string'&&source.length<=200000,'Native source is too large');
 const file=ts.createSourceFile('workflow.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 bad(!file.parseDiagnostics.length,'Native source contains syntax errors');return file;
}
function expression(node){
 bad(node,'Expected a native value');
 if(ts.isStringLiteral(node))return {literal:node.text};
 if(ts.isNumericLiteral(node))return {literal:Number(node.text)};
 if(ts.isPrefixUnaryExpression(node)&&node.operator===ts.SyntaxKind.MinusToken&&ts.isNumericLiteral(node.operand))return {literal:-Number(node.operand.text)};
 if(node.kind===ts.SyntaxKind.TrueKeyword||node.kind===ts.SyntaxKind.FalseKeyword)return {literal:node.kind===ts.SyntaxKind.TrueKeyword};
 const path=[];while(ts.isPropertyAccessExpression(node)&&!node.questionDotToken){path.unshift(node.name.text);node=node.expression;}
 bad(ts.isIdentifier(node),'Only literal and property references can be synchronized');
 return {ref:node.text,path};
}
const ops=new Map([[ts.SyntaxKind.EqualsEqualsEqualsToken,'==='],[ts.SyntaxKind.ExclamationEqualsEqualsToken,'!=='],[ts.SyntaxKind.LessThanToken,'<'],[ts.SyntaxKind.LessThanEqualsToken,'<='],[ts.SyntaxKind.GreaterThanToken,'>'],[ts.SyntaxKind.GreaterThanEqualsToken,'>=']]);
function condition(node){
 if(ts.isBinaryExpression(node)&&ops.has(node.operatorToken.kind))return {left:expression(node.left),op:ops.get(node.operatorToken.kind),right:expression(node.right)};
 if(ts.isPrefixUnaryExpression(node)&&node.operator===ts.SyntaxKind.ExclamationToken)return {left:expression(node.operand),op:'falsy'};
 return {left:expression(node),op:'truthy'};
}
function body(file,plan){
 if(plan.target==='nestjs-provider'){
  const cls=file.statements.find(s=>ts.isClassDeclaration(s)&&s.name?.text===plan.name);
  const fn=cls?.members.find(m=>ts.isMethodDeclaration(m)&&m.name?.getText(file)==='execute');
  bad(fn?.body,'Generated execute method not found');return [...fn.body.statements];
 }
 const fn=file.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text===plan.name);
 bad(fn?.body,'Generated workflow function not found');
 if(plan.target==='function')return [...fn.body.statements];
 const ret=fn.body.statements.find(ts.isReturnStatement);let arrow=ret?.expression;
 if(plan.target==='react-hook'){
  bad(arrow&&ts.isCallExpression(arrow)&&ts.isIdentifier(arrow.expression)&&arrow.expression.text==='useCallback'&&arrow.arguments.length===2,'Expected the generated React callback');
  arrow=arrow.arguments[0];
 }
 bad(arrow&&ts.isArrowFunction(arrow)&&ts.isBlock(arrow.body),'Generated request handler not found');
 let list=[...arrow.body.statements];
 if(plan.target==='express-handler'){
  bad(list.length===1&&ts.isTryStatement(list[0]),'Generated Express try block not found');list=[...list[0].tryBlock.statements];
 }
 if(!frontendTargets.includes(plan.target)&&list.length&&ts.isVariableStatement(list[0])&&list[0].declarationList.declarations[0]?.name.getText(file)==='input')list.shift();
 return list;
}
function callExpression(node,old,plan){
 bad(node,'Expected a service call');if(ts.isAwaitExpression(node))node=node.expression;
 bad(ts.isCallExpression(node)&&!node.questionDotToken&&!node.typeArguments?.length,'Expected a direct service call');
 const method=node.expression;
 bad(ts.isPropertyAccessExpression(method)&&!method.questionDotToken&&ts.isPropertyAccessExpression(method.expression)&&!method.expression.questionDotToken,'Expected a service method');
 const service=method.expression,receiver=service.expression;
 bad(plan.target==='nestjs-provider'?receiver.kind===ts.SyntaxKind.ThisKeyword:ts.isIdentifier(receiver)&&receiver.text==='services','Unexpected service receiver');
 return {id:old.id,service:service.name.text,method:method.name.text,args:node.arguments.map(expression)};
}
function call(statement,old,plan){
 let node;
 if(ts.isVariableStatement(statement)){
  const d=statement.declarationList.declarations;
  bad(d.length===1&&ts.isIdentifier(d[0].name)&&d[0].name.text===old.id,'Changing step identities or declaration structure is unsupported');node=d[0].initializer;
 }else if(ts.isExpressionStatement(statement))node=statement.expression;
 return callExpression(node,old,plan);
}
function outputValue(end,plan,file){
 if(plan.target==='express-handler'){
  bad(ts.isExpressionStatement(end)&&ts.isCallExpression(end.expression)&&end.expression.arguments.length===1&&end.expression.expression.getText(file)==='res.json','Expected generated response');return end.expression.arguments[0];
 }
 if(plan.target==='hono-handler'||plan.target==='next-handler'){
  const ret=ts.isReturnStatement(end)?end.expression:undefined,receiver=plan.target==='hono-handler'?'context.json':'Response.json';
  bad(ret&&ts.isCallExpression(ret)&&ret.arguments.length===1&&ret.expression.getText(file)===receiver,'Expected generated JSON response');return ret.arguments[0];
 }
 bad(ts.isReturnStatement(end),'Expected a return statement');return end.expression;
}
export function recoverNativePlan(raw,source){
 const plan=normalizePlan(raw),file=parse(source),list=body(file,plan),inline=list.length===plan.steps.length;
 bad(inline||list.length===plan.steps.length+1,'Adding/removing statements in source is unsupported; edit the graph instead');
 if(inline)bad(!plan.steps.at(-1).when,'A conditional terminal call cannot be returned directly');
 const arm=(block,old)=>{bad(ts.isBlock(block)&&block.statements.length===old.length,'Branch structure changed; edit the graph instead');return old.map((s,i)=>call(block.statements[i],s,plan));};
 const steps=plan.steps.map((old,i)=>{
  if(inline&&i===plan.steps.length-1)return callExpression(outputValue(list.at(-1),plan,file),old,plan);
  const s=list[i];if(!old.when)return call(s,old,plan);
  bad(ts.isIfStatement(s),'Expected an existing conditional');
  bad(!!s.elseStatement===!!old.else?.length,'Adding/removing conditional arms in source is unsupported');
  return {id:old.id,when:condition(s.expression),then:arm(s.thenStatement,old.then),...(s.elseStatement?{else:arm(s.elseStatement,old.else)}:{})};
 });
 const returns=inline?{ref:plan.steps.at(-1).id,path:[]}:expression(outputValue(list.at(-1),plan,file));
 return normalizePlan({...plan,steps,returns});
}
// Print the parsed AST, then compare tokens. Whitespace, comments, and quote
// style are ignored, but executable syntax, modifiers and wrapper edits are not.
export function equivalentNativeSource(a,b){
 const normalizeTerminalBinding=file=>ts.transform(file,[context=>{
  const visit=node=>{
   if(ts.isBlock(node)){
    const statements=[...node.statements],binding=statements.at(-2),output=statements.at(-1);
    if(binding&&output&&ts.isVariableStatement(binding)&&binding.declarationList.flags&ts.NodeFlags.Const&&binding.declarationList.declarations.length===1){
     const declaration=binding.declarationList.declarations[0],name=declaration.name,initializer=declaration.initializer;
     const direct=initializer&&(ts.isAwaitExpression(initializer)?initializer.expression:initializer);
     const serviceCall=direct&&ts.isCallExpression(direct)&&ts.isPropertyAccessExpression(direct.expression)&&ts.isPropertyAccessExpression(direct.expression.expression)&&
      (direct.expression.expression.expression.kind===ts.SyntaxKind.ThisKeyword||ts.isIdentifier(direct.expression.expression.expression)&&direct.expression.expression.expression.text==='services');
     let replace;
     if(ts.isIdentifier(name)&&initializer&&serviceCall){
      if(ts.isReturnStatement(output)&&ts.isIdentifier(output.expression)&&output.expression.text===name.text){
       replace=ts.factory.updateReturnStatement(output,initializer);
      }else if(ts.isExpressionStatement(output)&&ts.isCallExpression(output.expression)&&output.expression.arguments.length===1&&ts.isIdentifier(output.expression.arguments[0])&&output.expression.arguments[0].text===name.text&&output.expression.expression.getText(file)==='res.json'){
       const call=output.expression,updated=ts.factory.updateCallExpression(call,call.expression,call.typeArguments,[initializer]);
       replace=ts.factory.updateExpressionStatement(output,updated);
      }else if(ts.isReturnStatement(output)&&ts.isCallExpression(output.expression)&&output.expression.arguments.length===1&&ts.isIdentifier(output.expression.arguments[0])&&output.expression.arguments[0].text===name.text&&['Response.json','context.json'].includes(output.expression.expression.getText(file))){
       const call=output.expression,updated=ts.factory.updateCallExpression(call,call.expression,call.typeArguments,[initializer]);
       replace=ts.factory.updateReturnStatement(output,updated);
      }
     }
     if(replace)return ts.factory.updateBlock(node,[...statements.slice(0,-2).map(s=>ts.visitNode(s,visit)),ts.visitNode(replace,visit)]);
    }
    return ts.factory.updateBlock(node,statements.map(s=>ts.visitNode(s,visit)));
   }
   return ts.visitEachChild(node,visit,context);
  };
  return root=>visit(root);
 }]);
 const tokens=source=>{
  const file=parse(source),transformed=normalizeTerminalBinding(file);
  try{
   const printed=ts.createPrinter({removeComments:true}).printFile(transformed.transformed[0]),scan=ts.createScanner(ts.ScriptTarget.Latest,true,ts.LanguageVariant.Standard,printed),out=[];
   for(let k=scan.scan();k!==ts.SyntaxKind.EndOfFileToken;k=scan.scan())out.push([k,k===ts.SyntaxKind.StringLiteral?scan.getTokenValue():scan.getTokenText()]);
   return JSON.stringify(out);
  }finally{transformed.dispose();}
 };
 return tokens(a)===tokens(b);
}
