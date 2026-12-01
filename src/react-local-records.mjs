// Deterministic React 16.8+ binding for a browser-local IndexedDB store.
// The component supplies its own validated domain decoder and legacy reader.
import ts from 'typescript';
import {keys,invariant} from './util.mjs';

const source=String.raw`import { useEffect, useRef, useState } from 'react';
import { createLocalRecordStore, LocalRecord, LocalRecordStore } from __STORE__;

export interface LocalRecordsBinding<T extends LocalRecord> {
  records: ReadonlyArray<T>;
  status: 'loading' | 'ready' | 'saving' | 'error';
  error: string | null;
  replace(records: ReadonlyArray<T>): Promise<boolean>;
  reload(): void;
}

// decode and readLegacy are fixed for this mounted binding. They must not
// depend on changing props; remount the component to change collections.
export function useLocalRecords<T extends LocalRecord>(
  decode: (value: unknown) => T,
  readLegacy: () => ReadonlyArray<T>
): LocalRecordsBinding<T> {
  const [store] = useState<LocalRecordStore<T>>(() => createLocalRecordStore(decode));
  const [legacy] = useState(() => readLegacy);
  const [records, setRecords] = useState<ReadonlyArray<T>>([]);
  const [status, setStatus] = useState<LocalRecordsBinding<T>['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const mounted = useRef(false);
  const locked = useRef(true);
  const initialized = useRef(false);

  useEffect(() => {
    const token = ++generation.current;
    mounted.current = true;
    locked.current = true;
    setStatus('loading');
    setError(null);
    // Promise boundary also catches synchronous legacy-reader exceptions.
    Promise.resolve().then(() => initialized.current ? store.load() : store.initializeFrom(legacy)).then(items => {
      if (!mounted.current || generation.current !== token) return;
      initialized.current = true;
      setRecords(items);
      setStatus('ready');
    }, () => {
      if (!mounted.current || generation.current !== token) return;
      setError('Unable to load local records. Check browser storage and retry.');
      setStatus('error');
    }).then(() => {
      if (mounted.current && generation.current === token) locked.current = false;
    });
    return () => { mounted.current = false; locked.current = true; };
  }, [store, legacy, attempt]);

  async function replace(values: ReadonlyArray<T>): Promise<boolean> {
    if (!mounted.current || locked.current || status !== 'ready') return false;
    locked.current = true;
    const token = generation.current;
    setStatus('saving');
    setError(null);
    try {
      // Use the snapshot rendered by this callback, not a newer hidden cache.
      // Concurrent or stale callbacks must not silently overwrite records.
      const items = await store.replaceIfUnchanged(records, values);
      if (mounted.current && token === generation.current) {
        setRecords(items);
        setStatus('ready');
      }
      return true;
    } catch (_error) {
      if (mounted.current && token === generation.current) {
        setError('Unable to save local records. Existing records were retained; reload before retrying.');
        setStatus('error');
      }
      return false;
    } finally {
      if (mounted.current && token === generation.current) locked.current = false;
    }
  }

  function reload(): void {
    if (!mounted.current || locked.current) return;
    locked.current = true;
    setStatus('loading');
    setAttempt(value => value + 1);
  }

  return { records, status, error, replace, reload };
}
`;

export function emitReactLocalRecords(options){
  keys(options,['language','collection','storeModule'],'React local records');
  const {language,collection}=options;
  invariant(['typescript','javascript'].includes(language)&&typeof collection==='string'&&/^[a-z][a-z0-9-]{0,47}$/.test(collection),'E2941','Invalid React persistence binding');
  invariant(options.storeModule===undefined||/^[A-Za-z0-9_-]+\.a8n$/.test(options.storeModule),'E2941','Invalid generated store module');
  const specifier='./'+(options.storeModule??('a8n-'+collection+'-store'))+(language==='javascript'?'.mjs':'');
  const typescript=source.replace('__STORE__',()=>JSON.stringify(specifier));
  if(language==='typescript')return {code:typescript};
  const compilerOptions={target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext,strict:true};
  const js=ts.transpileModule(typescript,{compilerOptions,reportDiagnostics:true});
  const declaration=ts.transpileDeclaration(typescript,{compilerOptions:{...compilerOptions,declaration:true,isolatedDeclarations:true},reportDiagnostics:true});
  invariant(![...(js.diagnostics??[]),...(declaration.diagnostics??[])].some(d=>d.category===ts.DiagnosticCategory.Error),'E2940','React persistence binding emission failed');
  return {code:js.outputText,declaration:declaration.outputText};
}
