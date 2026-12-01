// A deterministic, dependency-free browser database/store scaffold.
// No provider credentials, network, model-authored code, or localStorage fallback.
import ts from 'typescript';
import {invariant,keys} from './util.mjs';

const source=String.raw`export interface LocalRecord { id: string }
export interface LocalRecordStore<T extends LocalRecord> {
  load(): Promise<ReadonlyArray<T>>;
  initialize(records: ReadonlyArray<T>): Promise<ReadonlyArray<T>>;
  initializeFrom(readLegacy: () => ReadonlyArray<T>): Promise<ReadonlyArray<T>>;
  replaceIfUnchanged(expected: ReadonlyArray<T>, records: ReadonlyArray<T>): Promise<ReadonlyArray<T>>;
  save(record: T): Promise<T>;
  remove(id: string): Promise<void>;
  replaceAll(records: ReadonlyArray<T>): Promise<void>;
  getSnapshot(): ReadonlyArray<T>;
  subscribe(listener: () => void): () => void;
}

const databaseName = __DATABASE__;
const maxRecords = 10000;
const maxBytes = 4 * 1024 * 1024;

// This store persists one ordered JSON snapshot in one IndexedDB transaction.
// The browser scopes it to its origin. It does not synchronize across devices.
export function createLocalRecordStore<T extends LocalRecord>(
  decode: (value: unknown) => T,
  factory?: IDBFactory
): LocalRecordStore<T> {
  let snapshot: ReadonlyArray<T> = Object.freeze([] as T[]);
  let tail: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();

  function freeze(value: unknown): void {
    if (value === null || typeof value !== 'object') return;
    // TS 3.5 can retain null in an unknown value's object narrowing. The
    // explicit runtime guard above makes this local object assertion safe.
    const objectValue = value as object;
    if (Object.isFrozen(objectValue)) return;
    for (const key of Object.keys(objectValue)) {
      freeze((objectValue as { [key: string]: unknown })[key]);
    }
    Object.freeze(objectValue);
  }

  function copyJson(value: unknown): unknown {
    const text = JSON.stringify(value, (_key, item: unknown) => {
      if (item === undefined || typeof item === 'function' || typeof item === 'symbol' ||
          typeof item === 'bigint' || (typeof item === 'number' && !Number.isFinite(item))) {
        throw new Error('Local records must contain JSON data');
      }
      return item;
    });
    if (typeof text !== 'string' || text.length > maxBytes) throw new Error('Local record size limit exceeded');
    return JSON.parse(text);
  }

  function validId(id: unknown): id is string {
    return typeof id === 'string' && id.length > 0 && id.length <= 200;
  }

  function record(value: unknown): T {
    const item = copyJson(decode(copyJson(value))) as T;
    if (!item || typeof item !== 'object' || Array.isArray(item) || !validId(item.id)) {
      throw new Error('A local record requires a nonempty string id');
    }
    freeze(item);
    return item;
  }

  function records(value: unknown): ReadonlyArray<T> {
    if (!Array.isArray(value) || value.length > maxRecords) throw new Error('Invalid local records snapshot');
    const items = value.map(record);
    if (new Set(items.map(item => item.id)).size !== items.length) throw new Error('Duplicate local record id');
    if (JSON.stringify(items).length > maxBytes) throw new Error('Local records size limit exceeded');
    return Object.freeze(items);
  }

  function publish(items: ReadonlyArray<T>): void {
    snapshot = items;
    // Listener failure cannot turn a committed database transaction into a failed save.
    for (const listener of Array.from(listeners)) {
      try { listener(); } catch (_error) { /* Other observers still receive the update. */ }
    }
  }

  function enqueue<R>(action: () => Promise<R>): Promise<R> {
    const next = tail.then(action);
    tail = next.then(() => undefined, () => undefined);
    return next;
  }

  function openDatabase(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      // Resolve browser storage inside the promise, not during component render.
      const request = (factory === undefined ? indexedDB : factory).open(databaseName, 1);
      let blocked = false;
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('records')) request.result.createObjectStore('records');
      };
      request.onblocked = () => { blocked = true; reject(new Error('Local database upgrade blocked')); };
      request.onerror = () => reject(request.error || new Error('Local database unavailable'));
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) { db.close(); return; }
        db.onversionchange = () => db.close();
        resolve(db);
      };
    });
  }

  async function transact(change?: (current: ReadonlyArray<T>, initialized: boolean) => ReadonlyArray<T>): Promise<ReadonlyArray<T>> {
    const db = await openDatabase();
    try {
      return await new Promise<ReadonlyArray<T>>((resolve, reject) => {
        const transaction = db.transaction('records', change ? 'readwrite' : 'readonly');
        const store = transaction.objectStore('records');
        const request = store.get('snapshot');
        let next: ReadonlyArray<T> = snapshot;
        let failure: unknown;
        transaction.oncomplete = () => resolve(next);
        transaction.onabort = () => reject(failure || transaction.error || new Error('Local database transaction aborted'));
        request.onsuccess = () => {
          try {
            const initialized = request.result !== undefined;
            const current = records(initialized ? request.result : []);
            next = change ? records(change(current, initialized)) : current;
            if (change) store.put(next, 'snapshot');
          } catch (error) {
            failure = error;
            transaction.abort();
          }
        };
      });
    } finally {
      db.close();
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    load: () => enqueue(async () => {
      const items = await transact();
      publish(items);
      return items;
    }),
    // Import legacy data only before the first snapshot is committed. An empty
    // committed snapshot is authoritative: never resurrect deleted records.
    async initialize(values: ReadonlyArray<T>): Promise<ReadonlyArray<T>> {
      const initial = records(values);
      return enqueue(async () => {
        const items = await transact((current, initialized) => initialized ? current : initial);
        publish(items);
        return items;
      });
    },
    // Read legacy storage only if the same readwrite transaction observes no
    // committed snapshot. A failed reader or decoder aborts without marking
    // migration complete; an existing empty snapshot is authoritative too.
    async initializeFrom(readLegacy: () => ReadonlyArray<T>): Promise<ReadonlyArray<T>> {
      if (typeof readLegacy !== 'function') throw new Error('A legacy reader is required');
      return enqueue(async () => {
        const items = await transact((current, initialized) => initialized ? current : readLegacy());
        publish(items);
        return items;
      });
    },
    // Atomic compare-and-replace for snapshot-based retention and undo. Compare
    // against the committed database state, not an instance's cached snapshot.
    async replaceIfUnchanged(expected: ReadonlyArray<T>, values: ReadonlyArray<T>): Promise<ReadonlyArray<T>> {
      const baseline = JSON.stringify(records(expected));
      const replacement = records(values);
      return enqueue(async () => {
        const items = await transact(current => {
          if (JSON.stringify(current) !== baseline) throw new Error('Local records changed; reload before retrying');
          return replacement;
        });
        publish(items);
        return items;
      });
    },
    async save(value: T): Promise<T> {
      const item = record(value);
      return enqueue(async () => {
        const items = await transact(current => {
          const index = current.findIndex(existing => existing.id === item.id);
          return index < 0 ? [...current, item] : current.map(existing => existing.id === item.id ? item : existing);
        });
        publish(items);
        return item;
      });
    },
    async remove(id: string): Promise<void> {
      if (!validId(id)) throw new Error('Invalid local record id');
      return enqueue(async () => {
        const items = await transact(current => current.filter(item => item.id !== id));
        publish(items);
      });
    },
    async replaceAll(values: ReadonlyArray<T>): Promise<void> {
      const replacement = records(values);
      return enqueue(async () => {
        const items = await transact(() => replacement);
        publish(items);
      });
    }
  };
}
`;

// The caller must explicitly select local-browser persistence. The generated
// declaration and JS share the exact TypeScript source (no divergent emitter).
export function emitLocalPersistence(options){
  keys(options,['language','namespace','collection'],'local persistence');
  const {language,namespace,collection}=options;
  const safe=s=>typeof s==='string'&&/^[a-z][a-z0-9-]{0,47}$/.test(s);
  invariant(['typescript','javascript'].includes(language)&&safe(namespace)&&safe(collection),'E2941','Choose a valid local persistence namespace, collection and language');
  const database='a8n:'+namespace+':'+collection;
  const typescript=source.replace('__DATABASE__',()=>JSON.stringify(database));
  const semantics={kind:'indexeddb',scope:'browser-origin',remote:false,database,ordered:true,transactional:true};
  if(language==='typescript')return {language,code:typescript,semantics};
  const compilerOptions={target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext,strict:true};
  const js=ts.transpileModule(typescript,{compilerOptions,reportDiagnostics:true});
  const declaration=ts.transpileDeclaration(typescript,{compilerOptions:{...compilerOptions,declaration:true,isolatedDeclarations:true},reportDiagnostics:true});
  invariant(![...(js.diagnostics??[]),...(declaration.diagnostics??[])].some(d=>d.category===ts.DiagnosticCategory.Error),'E2940','Local persistence emission failed');
  return {language,code:js.outputText,declaration:declaration.outputText,semantics};
}
