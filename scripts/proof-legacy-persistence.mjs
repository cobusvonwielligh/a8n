// Compile the actual emitted store and React binding with the BMI project's
// pinned TypeScript compiler, not the compiler used to implement A8N.
// This is a compatibility gate, not evidence of full application wiring.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync,spawnSync} from 'node:child_process';
import {emitLocalPersistence} from '../src/local-persistence.mjs';
import {emitReactLocalRecords} from '../src/react-local-records.mjs';

const argument=process.argv[2];
assert.ok(argument,'Provide a fresh directory with the pinned legacy dependencies installed');
const root=resolve(argument);
const requireLegacy=createRequire(join(root,'package.json'));
assert.equal(requireLegacy('typescript/package.json').version,'3.5.3');
assert.equal(requireLegacy('@types/react/package.json').version,'16.9.11');
assert.equal(requireLegacy('@types/prop-types/package.json').version,'15.7.15');
assert.equal(requireLegacy('csstype/package.json').version,'2.6.21');
const compiler=requireLegacy.resolve('typescript/lib/tsc.js');
const src=join(root,'src');
await mkdir(src);
const options={language:'typescript',collection:'entries'};
await writeFile(join(src,'a8n-entries-store.ts'),emitLocalPersistence({...options,namespace:'bmi-calculator'}).code,{flag:'wx'});
await writeFile(join(src,'a8n-entries-react.ts'),emitReactLocalRecords(options).code,{flag:'wx'});
// Compiler options reproduced from BMI fork cedffe4cfd7b55f64632e27f4aca6d9cf5555f61.
// Only the generated modules and synthetic typed consumer are in this fixture.
const config={compilerOptions:{
  target:'es5',lib:['dom','dom.iterable','esnext'],allowJs:true,skipLibCheck:true,
  esModuleInterop:true,allowSyntheticDefaultImports:true,strict:true,
  forceConsistentCasingInFileNames:true,module:'esnext',moduleResolution:'node',
  resolveJsonModule:true,isolatedModules:true,noEmit:true,jsx:'preserve'
},include:['src']};
const project=join(root,'tsconfig.json');
await writeFile(project,JSON.stringify(config,null,2),{flag:'wx'});
await writeFile(join(src,'consumer.ts'),[
  "import {createLocalRecordStore} from './a8n-entries-store';",
  "import {useLocalRecords} from './a8n-entries-react';",
  "interface Entry { id: string; bmi: number }",
  "const decode = (value: unknown): Entry => value as Entry;",
  "const legacy = (): ReadonlyArray<Entry> => [{id: 'example', bmi: 23}];",
  "const store = createLocalRecordStore(decode);",
  "export const initial: Promise<ReadonlyArray<Entry>> = store.initialize(legacy());",
  "export const replaced: Promise<ReadonlyArray<Entry>> = store.replaceIfUnchanged([], legacy());",
  "export const saved: Promise<Entry> = store.save({id: 'example', bmi: 23});",
  "export function useEntries() { return useLocalRecords(decode, legacy); }"
].join('\n'),{flag:'wx'});
const args=[compiler,'--project',project,'--pretty','false'];
execFileSync(process.execPath,args,{cwd:root,stdio:'inherit'});
console.log('Generated store, React binding and typed consumer compile with TypeScript 3.5.3 / ES5');
// Confirm the pinned compiler actually checks the generated generic contract.
await writeFile(join(src,'negative.ts'),[
  "import {createLocalRecordStore} from './a8n-entries-store';",
  "const store = createLocalRecordStore((value: unknown) => value as {id: string; bmi: number});",
  "store.save({id: 'invalid', bmi: 'not a number'});"
].join('\n'),{flag:'wx'});
const rejected=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8'});
if(rejected.error)throw rejected.error;
assert.notEqual(rejected.status,null,'Legacy compiler must complete');
assert.notEqual(rejected.status,0,'Invalid typed consumer must be rejected');
const diagnostics=rejected.stdout+'\n'+rejected.stderr;
assert.match(diagnostics,/negative\.ts.*error TS2322/);
assert.match(diagnostics,/not assignable to type 'number'/);
console.log('Legacy compiler rejects an invalid record type as expected');
