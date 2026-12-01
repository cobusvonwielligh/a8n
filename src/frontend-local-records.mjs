// Shared lifecycle/transaction semantics for Vue and Svelte. Fixed templates;
// the model selects only a reviewed framework, collection and language.
import ts from 'typescript';
import {keys,invariant} from './util.mjs';
const core=String.raw`import { createLocalRecordStore, LocalRecord, LocalRecordStore } from __STORE__;

export interface LocalRecordsState<T extends LocalRecord> {
  readonly records: ReadonlyArray<T>;
  readonly status: 'loading' | 'ready' | 'saving' | 'error';
  readonly error: string | null;
}
export interface LocalRecordsController<T extends LocalRecord> {
  subscribe(listener: (state: LocalRecordsState<T>) => void): () => void;
  getSnapshot(): LocalRecordsState<T>;
  start(): Promise<void>;
  reload(): Promise<void>;
  replace(expected: ReadonlyArray<T>, records: ReadonlyArray<T>): Promise<boolean>;
  dispose(): void;
}

// No browser API is touched before start(), so creating this controller during
// SSR is safe. Create one instance per mounted component, not a global singleton.
export function createLocalRecordsController<T extends LocalRecord>(
  decode: (value: unknown) => T,
  readLegacy: () => ReadonlyArray<T>
): LocalRecordsController<T> {
  let state: LocalRecordsState<T> = Object.freeze({records: Object.freeze([] as T[]), status: 'loading', error: null});
  let store: LocalRecordStore<T> | undefined;
  let initialized = false;
  let busy = false;
  let disposed = false;
  const listeners = new Set<(value: LocalRecordsState<T>) => void>();
  function publish(next: LocalRecordsState<T>): void {
    if (disposed) return;
    state = Object.freeze(next);
    for (const listener of Array.from(listeners)) {
      try { listener(state); } catch (_error) { /* isolate observers */ }
    }
  }
  async function reload(): Promise<void> {
    if (disposed || busy) return;
    busy = true;
    publish({...state,status:'loading',error:null});
    try {
      if (!store) store = createLocalRecordStore(decode);
      const records = initialized ? await store.load() : await store.initializeFrom(readLegacy);
      initialized = true;
      publish({records,status:'ready',error:null});
    } catch (_error) {
      publish({...state,status:'error',error:'Unable to load local records. Check browser storage and retry.'});
    } finally { busy = false; }
  }
  async function replace(expected: ReadonlyArray<T>, values: ReadonlyArray<T>): Promise<boolean> {
    if (disposed || busy || !store || state.status !== 'ready') return false;
    // A stale UI snapshot must not use a newer hidden state as its baseline.
    if (expected !== state.records) return false;
    busy = true;
    publish({...state,status:'saving',error:null});
    try {
      const records = await store.replaceIfUnchanged(expected,values);
      publish({records,status:'ready',error:null});
      return true;
    } catch (_error) {
      publish({...state,status:'error',error:'Unable to save local records. Existing records were retained; reload before retrying.'});
      return false;
    } finally { busy = false; }
  }
  return {
    subscribe(listener: (value: LocalRecordsState<T>) => void): () => void {
      if (disposed) return () => {};
      listeners.add(listener);
      try { listener(state); } catch (_error) { /* isolate observers */ }
      return () => { listeners.delete(listener); };
    },
    getSnapshot: () => state,
    start: reload,
    reload,
    replace,
    dispose(): void { disposed = true; listeners.clear(); }
  };
}
`;
const vue=String.raw`
export interface VueLocalRecordsBinding<T extends LocalRecord> {
  readonly state: Readonly<ShallowRef<LocalRecordsState<T>>>;
  replace(expected: ReadonlyArray<T>, records: ReadonlyArray<T>): Promise<boolean>;
  reload(): Promise<void>;
}
export function useLocalRecords<T extends LocalRecord>(
  decode: (value: unknown) => T,
  readLegacy: () => ReadonlyArray<T>
): VueLocalRecordsBinding<T> {
  const controller = createLocalRecordsController(decode,readLegacy);
  const state = shallowRef(controller.getSnapshot());
  const unsubscribe = controller.subscribe(value => { state.value = value; });
  onMounted(() => { void controller.start(); });
  onUnmounted(() => { unsubscribe(); controller.dispose(); });
  return {state,replace:controller.replace,reload:controller.reload};
}
`;
export function emitFrontendLocalRecords(options){
  keys(options,['framework','language','collection','storeModule'],'frontend local records');
  const {framework,language,collection}=options;
  invariant(['vue','svelte'].includes(framework)&&['typescript','javascript'].includes(language)&&typeof collection==='string'&&/^[a-z][a-z0-9-]{0,47}$/.test(collection),'E2941','Invalid frontend persistence binding');
  invariant(options.storeModule===undefined||/^[A-Za-z0-9_-]+\.a8n$/.test(options.storeModule),'E2941','Invalid generated store module');
  const specifier='./'+(options.storeModule??('a8n-'+collection+'-store'))+(language==='javascript'?'.mjs':'');
  const typescript=(framework==='vue'?"import { shallowRef, ShallowRef, onMounted, onUnmounted } from 'vue';\n":"")+core.replace('__STORE__',()=>JSON.stringify(specifier))+(framework==='vue'?vue:'');
  if(language==='typescript')return {code:typescript};
  const compilerOptions={target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext,strict:true};
  const js=ts.transpileModule(typescript,{compilerOptions,reportDiagnostics:true});
  const declaration=ts.transpileDeclaration(typescript,{compilerOptions:{...compilerOptions,declaration:true,isolatedDeclarations:true},reportDiagnostics:true});
  invariant(![...(js.diagnostics??[]),...(declaration.diagnostics??[])].some(d=>d.category===ts.DiagnosticCategory.Error),'E2940','Frontend persistence binding emission failed');
  return {code:js.outputText,declaration:declaration.outputText};
}
