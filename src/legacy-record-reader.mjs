// A bounded decoder for an existing exported scalar record type. No model
// source, inferred runtime values, storage writes, or permissive JSON fallback.
import ts from 'typescript';
import {invariant,keys} from './util.mjs';
import {importExtension,specifier} from './native-emit-common.mjs';

const identifier=/^[A-Za-z_$][A-Za-z0-9_$]*$/;
const unsafe=new Set(['__proto__','prototype','constructor','default']);
const scalar=new Map([[ts.TypeFlags.String,'string'],[ts.TypeFlags.Number,'number'],[ts.TypeFlags.Boolean,'boolean']]);
export function normalizeLegacyRecordReader(request){
  keys(request,['file','symbol','key'],'legacy record reader');
  const {file,symbol,key}=request;
  invariant(typeof file==='string'&&file.length<=240&&/^[A-Za-z0-9_@./() -]+\.ts$/.test(file)&&!file.split('/').some(s=>!s||s.startsWith('.')),'E2945','Select an indexed TypeScript record file');
  invariant(typeof symbol==='string'&&symbol.length<=100&&identifier.test(symbol)&&!unsafe.has(symbol),'E2941','Select an exported record interface or alias');
  invariant(typeof key==='string'&&/^[A-Za-z0-9_.:-]{1,120}$/.test(key),'E2941','Choose an explicit legacy localStorage key');
  return {file,symbol,key};
}

export function emitLegacyRecordReader(program,rootFile,outputFile,request){
  const plan=normalizeLegacyRecordReader(request);
  const checker=program.getTypeChecker(),sf=program.getSourceFile(rootFile);
  const mod=sf&&checker.getSymbolAtLocation(sf);
  const symbol=mod&&checker.getExportsOfModule(mod).find(s=>s.name===plan.symbol);
  invariant(symbol&&!(symbol.flags&ts.SymbolFlags.Alias)&&(symbol.flags&(ts.SymbolFlags.Interface|ts.SymbolFlags.TypeAlias)),'E2941','Legacy record must be an exported interface or type alias in the selected file');
  const type=checker.getDeclaredTypeOfSymbol(symbol);
  invariant((type.flags&ts.TypeFlags.Object)!==0&&(type.objectFlags&(ts.ObjectFlags.Interface|ts.ObjectFlags.Anonymous))!==0,'E2941','Legacy record must be a plain object type');
  invariant(!(symbol.declarations??[]).some(d=>d.typeParameters?.length)&&!checker.getIndexInfosOfType(type).length&&!type.getCallSignatures().length&&!type.getConstructSignatures().length,'E2941','Generic, indexed or callable legacy record types are not supported');
  const props=checker.getPropertiesOfType(type);
  invariant(props.length>0&&props.length<=64,'E2941','Legacy record requires a bounded scalar shape');
  const fields=props.map(p=>{
    const name=p.name,d=p.valueDeclaration??p.declarations?.[0];
    const flags=d?checker.getTypeOfSymbolAtLocation(p,d).flags:0;
    // TS represents the broad boolean primitive as a union of true/false.
    const kind=(flags&ts.TypeFlags.Boolean)!==0?'boolean':scalar.get(flags);
    invariant(identifier.test(name)&&!unsafe.has(name)&&!(p.flags&ts.SymbolFlags.Optional)&&kind,'E2941','Legacy record fields must be required plain string, number or boolean properties',{field:name});
    return {name,kind};
  }).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
  invariant(fields.some(f=>f.name==='id'&&f.kind==='string'),'E2941','Legacy record requires a string id');
  const from=specifier(outputFile,rootFile,importExtension(program.getCompilerOptions()));
  const checks=fields.map(({name,kind},index)=>{
    const k=JSON.stringify(name),v='field'+index;
    return '  const '+v+' = item['+k+'];\n  if (!Object.prototype.hasOwnProperty.call(item, '+k+') || typeof '+v+' !== '+JSON.stringify(kind)+(kind==='number'?' || !Number.isFinite('+v+')':'')+') {\n    throw new Error("Invalid legacy record field: '+name+'");\n  }';
  }).join('\n');
  const code=[
    'import { '+plan.symbol+' as LegacyRecord } from '+JSON.stringify(from)+';',
    '',
    'export function decodeLocalRecord(value: unknown): LegacyRecord {',
    '  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid legacy record");',
    '  const item = value as { [key: string]: unknown };',
    checks,
    '  const id = item["id"];',
    '  if (typeof id !== "string" || id.length === 0 || id.length > 200) throw new Error("Invalid legacy record id");',
    '  return item as unknown as LegacyRecord;',
    '}',
    '',
    '// A missing key is an empty legacy collection; invalid data is an error.',
    '// This helper never changes or removes the original storage key.',
    'export function readLegacyRecords(storage: Pick<Storage, "getItem"> = localStorage): ReadonlyArray<LegacyRecord> {',
    '  const text = storage.getItem('+JSON.stringify(plan.key)+');',
    '  if (text === null) return [];',
    '  if (text.length > 4 * 1024 * 1024) throw new Error("Legacy records size limit exceeded");',
    '  let parsed: unknown;',
    '  try { parsed = JSON.parse(text); } catch (_error) { throw new Error("Invalid legacy records JSON"); }',
    '  if (!Array.isArray(parsed) || parsed.length > 10000) throw new Error("Invalid legacy records snapshot");',
    '  const records = parsed.map(decodeLocalRecord);',
    '  if (new Set(records.map(record => record.id)).size !== records.length) throw new Error("Duplicate legacy record id");',
    '  return records;',
    '}',''
  ].join('\n');
  return {code,fields};
}
