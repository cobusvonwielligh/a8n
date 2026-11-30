// Bounded React snapshot/history operation. This is deliberately not a generic
// model-authored source patch: every changed call is selected by its AST and
// resolved symbol. Unknown use sites cause the entire operation to be refused.
import ts from 'typescript';
import {invariant,keys} from './util.mjs';
import {importExtension,specifier} from './native-emit-common.mjs';

const ident=/^[A-Za-z_$][A-Za-z0-9_$]*$/;
const check=(ok,message)=>invariant(ok,'E2941',message);
export function normalizeHistoryWiring(request){
  keys(request,['component','state','undoKey'],'React record history wiring');
  const {component,state,undoKey}=request;
  check(typeof component==='string'&&ident.test(component)&&typeof state==='string'&&ident.test(state),'Select a named component and records state');
  check(typeof undoKey==='string'&&/^[A-Za-z0-9_.:-]{1,120}$/.test(undoKey),'Select an explicit legacy undo key');
  return {component,state,undoKey};
}
const unwrap=n=>{while(n&&ts.isParenthesizedExpression(n))n=n.expression;return n;};
const walk=(n,fn)=>{fn(n);ts.forEachChild(n,child=>walk(child,fn));};
const matches=(n,predicate)=>{const out=[];walk(n,x=>{if(predicate(x))out.push(x);});return out;};
const textKey=(n,key)=>n&&ts.isStringLiteral(n)&&n.text===key;
const empty=n=>n&&ts.isArrayLiteralExpression(n)&&n.elements.length===0;
const fallback=n=>{n=unwrap(n);return n&&ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.BarBarToken&&empty(n.right)?unwrap(n.left):null;};
const directCall=n=>ts.isExpressionStatement(n)&&ts.isCallExpression(n.expression)?n.expression:null;
const namedImport=(checker,node,module,name)=>{
  if(!node||!ts.isIdentifier(node))return false;
  const d=checker.getSymbolAtLocation(node)?.declarations?.[0];
  return d&&ts.isImportSpecifier(d)&&(d.propertyName??d.name).text===name&&d.parent.parent.parent.moduleSpecifier.text===module;
};

export function rewriteReactHistory(program,componentFile,recordFile,legacy,wiring,historyFile){
  const plan=normalizeHistoryWiring(wiring);
  check(plan.undoKey!==legacy.key,'Undo and record keys must be distinct');
  const checker=program.getTypeChecker(),sf=program.getSourceFile(componentFile),record=program.getSourceFile(recordFile);
  check(sf&&record&&!sf.isDeclarationFile&&sf.fileName.endsWith('.tsx'),'Select an indexed TSX component');
  const declarations=sf.statements.filter(ts.isVariableStatement).flatMap(s=>[...s.declarationList.declarations]);
  const component=declarations.find(d=>ts.isIdentifier(d.name)&&d.name.text===plan.component);
  check(component?.initializer&&ts.isArrowFunction(component.initializer)&&ts.isBlock(component.initializer.body),'Select a component with a block-bodied arrow function');
  const body=component.initializer.body;
  const vars=body.statements.filter(ts.isVariableStatement).flatMap(s=>[...s.declarationList.declarations]);
  const state=vars.find(d=>ts.isArrayBindingPattern(d.name)&&d.name.elements.length===2&&ts.isBindingElement(d.name.elements[0])&&ts.isIdentifier(d.name.elements[0].name)&&d.name.elements[0].name.text===plan.state);
  check(state&&ts.isBindingElement(state.name.elements[1])&&ts.isIdentifier(state.name.elements[1].name)&&state.initializer&&ts.isCallExpression(state.initializer)&&namedImport(checker,state.initializer.expression,'react','useState'),'Select a React useState record tuple');
  check(state.parent.declarations.length===1&&ts.isVariableStatement(state.parent.parent),'State declaration must be standalone');
  const [stateName,setName]=state.name.elements.map(e=>e.name);
  const sym=n=>checker.getSymbolAtLocation(n);
  const same=(n,s)=>n&&ts.isIdentifier(n)&&sym(n)===s;
  const stateSymbol=sym(stateName),setSymbol=sym(setName);
  check(stateSymbol&&setSymbol,'State symbols must resolve');
  const args=state.initializer.arguments,types=state.initializer.typeArguments;
  const recordModule=checker.getSymbolAtLocation(record);
  const exported=recordModule&&checker.getExportsOfModule(recordModule).find(s=>s.name===legacy.symbol);
  const resolved=n=>{const s=sym(n);return s&&(s.flags&ts.SymbolFlags.Alias)?checker.getAliasedSymbol(s):s;};
  const recordArray=t=>t&&ts.isArrayTypeNode(t)&&ts.isTypeReferenceNode(t.elementType)&&resolved(t.elementType.typeName)===exported;
  check(exported&&types?.length===1&&recordArray(types[0])&&args.length===1&&ts.isIdentifier(args[0]),'State must explicitly use the selected exported record array');
  const initialSymbol=sym(args[0]),initial=vars.find(d=>ts.isIdentifier(d.name)&&sym(d.name)===initialSymbol);
  check(initial&&initial.parent.declarations.length===1&&ts.isVariableStatement(initial.parent.parent)&&initial.initializer&&ts.isArrowFunction(initial.initializer)&&initial.initializer.parameters.length===0&&!ts.isBlock(initial.initializer.body),'Unsupported legacy initializer');
  const read=fallback(initial.initializer.body);
  check(read&&ts.isCallExpression(read)&&ts.isIdentifier(read.expression)&&read.arguments.length===1&&textKey(read.arguments[0],legacy.key)&&read.typeArguments?.length===1&&recordArray(read.typeArguments[0]),'Legacy initializer must read the selected key and default missing records to an empty array');
  const readSymbol=sym(read.expression);
  const reader=readSymbol?.declarations?.[0];
  check(reader&&ts.isImportSpecifier(reader),'Legacy reader must be an imported symbol');
  const importDecl=reader.parent.parent.parent;
  const named=importDecl.importClause?.namedBindings;
  check(named&&ts.isNamedImports(named)&&named.elements.length===2&&!importDecl.importClause.name,'Legacy helper import must contain only reader and writer');
  const writer=named.elements.find(e=>e!==reader),writeSymbol=sym(writer.name);
  // Verify the imported functions' existing implementation contains the expected
  // localStorage/JSON operations. Reject unrelated or external helper contracts.
  function verifiedHelper(alias,method,jsonMethod){
    const s=checker.getAliasedSymbol(alias),d=s.valueDeclaration;
    if(!d||!ts.isVariableDeclaration(d)||!d.initializer||!ts.isArrowFunction(d.initializer)||!ts.isBlock(d.initializer.body)||d.getSourceFile().isDeclarationFile)return false;
    const fn=d.initializer,statements=fn.body.statements;
    if(statements.length!==2||!ts.isIfStatement(statements[0])||!ts.isTryStatement(statements[1]))return false;
    const guard=statements[0];
    if(!ts.isPrefixUnaryExpression(guard.expression)||guard.expression.operator!==ts.SyntaxKind.ExclamationToken||!ts.isIdentifier(guard.expression.operand)||guard.expression.operand.text!=='localStorage'||!ts.isReturnStatement(guard.thenStatement)||guard.thenStatement.expression||guard.elseStatement)return false;
    const t=statements[1],ret=t.tryBlock.statements[0];
    if(t.finallyBlock||!t.catchClause||t.tryBlock.statements.length!==1||!ret||!ts.isReturnStatement(ret)||!ret.expression)return false;
    const calls=matches(ret.expression,ts.isCallExpression);
    const property=(c,obj,prop)=>ts.isPropertyAccessExpression(c.expression)&&ts.isIdentifier(c.expression.expression)&&c.expression.expression.text===obj&&c.expression.name.text===prop;
    const storage=calls.find(c=>property(c,'localStorage',method)),json=calls.find(c=>property(c,'JSON',jsonMethod));
    if(calls.length!==2||!storage||!json||fn.parameters.length!==(method==='getItem'?1:2)||!fn.parameters.every(p=>ts.isIdentifier(p.name)))return false;
    if(!same(storage.arguments[0],sym(fn.parameters[0].name)))return false;
    if(method==='getItem'){
      const inner=unwrap(json.arguments[0]);
      return ret.expression===json&&json.arguments.length===1&&storage.arguments.length===1&&inner&&ts.isAsExpression(inner)&&inner.expression===storage;
    }
    return ret.expression===storage&&storage.arguments.length===2&&storage.arguments[1]===json&&json.arguments.length===1&&same(json.arguments[0],sym(fn.parameters[1].name));
  }
  check(readSymbol&&writeSymbol&&verifiedHelper(readSymbol,'getItem','parse')&&verifiedHelper(writeSymbol,'setItem','stringify'),'Existing storage helper does not match the supported localStorage contract');
  const calls=s=>matches(sf,n=>ts.isCallExpression(n)&&same(n.expression,s));
  const reads=calls(readSymbol),writes=calls(writeSymbol),sets=calls(setSymbol);
  check(reads.length===3&&writes.length===2&&sets.length===3,'Unrecognized reader, writer or state replacement use');
  const effect=writes.find(c=>c.arguments.length===2&&textKey(c.arguments[0],legacy.key)&&same(c.arguments[1],stateSymbol));
  const deletion=writes.find(c=>c.arguments.length===2&&textKey(c.arguments[0],plan.undoKey)&&same(c.arguments[1],stateSymbol));
  check(effect&&deletion&&ts.isExpressionStatement(effect.parent)&&ts.isExpressionStatement(deletion.parent),'Expected standalone persistence and undo writes');
  const effectBlock=effect.parent.parent;
  check(ts.isBlock(effectBlock)&&ts.isArrowFunction(effectBlock.parent)&&ts.isCallExpression(effectBlock.parent.parent)&&namedImport(checker,effectBlock.parent.parent.expression,'react','useEffect'),'Record persistence must be inside a React effect');
  const effectArgs=effectBlock.parent.parent.arguments;
  check(effectArgs.length===2&&effectArgs[0]===effectBlock.parent&&ts.isArrayLiteralExpression(effectArgs[1])&&effectArgs[1].elements.length===1&&same(effectArgs[1].elements[0],stateSymbol),'Expected state-dependent persistence effect');
  for(const c of sets)check(c.arguments.length===1&&ts.isExpressionStatement(c.parent)&&ts.isBlock(c.parent.parent)&&ts.isArrowFunction(c.parent.parent.parent)&&c.parent.parent.statements.at(-1)===c.parent,'Expected a terminal standalone state replacement in an arrow handler');
  const del=sets.find(c=>c.parent.parent===deletion.parent.parent);
  const undo=sets.find(c=>{const v=fallback(c.arguments[0]);return v&&ts.isCallExpression(v)&&same(v.expression,readSymbol)&&v.arguments.length===1&&textKey(v.arguments[0],plan.undoKey)&&v.typeArguments?.length===1&&recordArray(v.typeArguments[0]);});
  const add=sets.find(c=>c!==del&&c!==undo);
  check(del&&undo&&add&&del!==undo&&deletion.getStart(sf)<del.getStart(sf),'Expected distinct record replacement, deletion and undo handlers');
  const conditionRead=reads.find(c=>c!==read&&c!==fallback(undo.arguments[0]));
  const cond=conditionRead?.parent;
  check(conditionRead&&conditionRead.arguments.length===1&&textKey(conditionRead.arguments[0],plan.undoKey)&&ts.isBinaryExpression(cond)&&cond.left===conditionRead&&cond.operatorToken.kind===ts.SyntaxKind.ExclamationEqualsEqualsToken&&cond.right.kind===ts.SyntaxKind.NullKeyword&&ts.isConditionalExpression(cond.parent),'Expected conditional Undo rendering');
  const allowed=new Map([[readSymbol,new Set([reader.name,...reads.map(c=>c.expression)])],[writeSymbol,new Set([writer.name,...writes.map(c=>c.expression)])],[setSymbol,new Set([setName,...sets.map(c=>c.expression)])],[initialSymbol,new Set([initial.name,args[0]])]]);
  walk(sf,n=>{if(ts.isIdentifier(n)){const s=sym(n);if(allowed.has(s))check(allowed.get(s).has(n),'Unsupported indirect state or storage reference');}});
  check(!matches(sf,n=>ts.isIdentifier(n)&&['a8nHistory','useLocalRecordHistory'].includes(n.text)).length,'Generated binding name conflicts with existing source');
  const returned=body.statements.find(ts.isReturnStatement),jsx=returned&&unwrap(returned.expression);
  check(jsx&&ts.isJsxElement(jsx),'Expected a component with one JSX root element');
  const before=sf.text,nl=before.includes('\r\n')?'\r\n':'\n',edits=[];
  const change=(n,value)=>edits.push({start:n.getStart(sf),end:n.end,value});
  const insertion=(pos,value)=>edits.push({start:pos,end:pos,value});
  const indent=n=>before.slice(before.lastIndexOf('\n',n.getStart(sf)-1)+1,n.getStart(sf)).match(/^[ \t]*/)[0];
  const source=specifier(componentFile,historyFile,importExtension(program.getCompilerOptions()));
  change(importDecl,'import { useLocalRecordHistory } from '+JSON.stringify(source)+';');
  change(initial.parent.parent,'');
  change(state.parent.parent,'const a8nHistory = useLocalRecordHistory();'+nl+indent(state.parent.parent)+'const '+stateName.text+' = a8nHistory.records;');
  change(effect.parent,'');
  change(deletion.parent,'');
  change(add.parent,'return a8nHistory.replaceRecords('+add.arguments[0].getText(sf)+');');
  change(del.parent,'return a8nHistory.deleteRecords('+del.arguments[0].getText(sf)+');');
  change(undo.parent,'return a8nHistory.undo();');
  change(cond,'a8nHistory.canUndo');
  // Keep the original chart, form, card rendering and handler bodies. While
  // loading/saving/error, disable the existing interactive controls as a group.
  insertion(jsx.openingElement.end,nl+'      {a8nHistory.status !== "ready" && <div role="status">{a8nHistory.error || a8nHistory.status}{a8nHistory.status === "error" && <button type="button" onClick={a8nHistory.reload}>Reload records</button>}</div>}'+nl+'      <fieldset disabled={a8nHistory.status !== "ready"} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>');
  insertion(jsx.closingElement.getStart(sf),'</fieldset>'+nl+'    ');
  edits.sort((a,b)=>b.start-a.start||b.end-a.end);
  let after=before,last=before.length;
  for(const e of edits){check(e.end<=last,'Overlapping source wiring edits');after=after.slice(0,e.start)+e.value+after.slice(e.end);last=e.start;}
  return {before,after};
}

export function emitReactHistory(collection,undoKey){
  check(/^[a-z][a-z0-9-]{0,47}$/.test(collection)&&/^[A-Za-z0-9_.:-]{1,120}$/.test(undoKey),'Invalid history configuration');
  return [
    'import { useLocalRecords } from "./a8n-'+collection+'-react";',
    'import { decodeLocalRecord, readLegacyRecords } from "./a8n-'+collection+'-legacy";',
    '',
    'type Entry = ReturnType<typeof decodeLocalRecord>;',
    'type History = { id: string; records: ReadonlyArray<Entry>; undo: ReadonlyArray<Entry> | null };',
    'const empty: ReadonlyArray<Entry> = [];',
    'function decodeEntries(value: unknown): ReadonlyArray<Entry> {',
    '  if (!Array.isArray(value) || value.length > 10000) throw new Error("Invalid history records");',
    '  const entries = value.map(decodeLocalRecord);',
    '  if (new Set(entries.map(entry => entry.id)).size !== entries.length) throw new Error("Duplicate history record");',
    '  return entries;',
    '}',
    'function decodeHistory(value: unknown): History {',
    '  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid history snapshot");',
    '  const data = value as { id?: unknown; records?: unknown; undo?: unknown };',
    '  if (data.id !== "history") throw new Error("Invalid history identity");',
    '  return { id: "history", records: decodeEntries(data.records), undo: data.undo === null ? null : decodeEntries(data.undo) };',
    '}',
    'function readLegacyHistory(): ReadonlyArray<History> {',
    '  const records = readLegacyRecords();',
    '  const raw = localStorage.getItem('+JSON.stringify(undoKey)+');',
    '  const undo = raw === null ? null : readLegacyRecords({ getItem: () => raw });',
    '  return [{ id: "history", records, undo }];',
    '}',
    '',
    'export function useLocalRecordHistory() {',
    '  const binding = useLocalRecords(decodeHistory, readLegacyHistory);',
    '  const current = binding.records.length === 1 ? binding.records[0] : null;',
    '  const malformed = binding.status === "ready" && current === null;',
    '  const status = malformed ? "error" : binding.status;',
    '  const error = malformed ? "Unexpected persisted history format. Existing data was retained." : binding.error;',
    '  async function replaceRecords(records: ReadonlyArray<Entry>): Promise<boolean> {',
    '    if (!current || status !== "ready") return false;',
    '    return binding.replace([{ id: "history", records, undo: current.undo }]);',
    '  }',
    '  async function deleteRecords(records: ReadonlyArray<Entry>): Promise<boolean> {',
    '    if (!current || status !== "ready") return false;',
    '    return binding.replace([{ id: "history", records, undo: current.records }]);',
    '  }',
    '  async function undo(): Promise<boolean> {',
    '    if (!current || current.undo === null || status !== "ready") return false;',
    '    return binding.replace([{ id: "history", records: current.undo, undo: current.undo }]);',
    '  }',
    '  return { records: current ? current.records : empty, canUndo: !!current && current.undo !== null, status, error, replaceRecords, deleteRecords, undo, reload: binding.reload };',
    '}',''
  ].join('\n');
}
