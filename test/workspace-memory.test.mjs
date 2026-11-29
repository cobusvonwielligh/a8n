import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Workspace } from '../src/workspace.mjs';
import { hash, writeJson } from '../src/util.mjs';

async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), 'a8n-memory-'));
  t.after(() => rm(root, {recursive:true, force:true}));
  await Promise.all(['a', 'b'].map(id => writeFile(join(root, id + '.json'), '{}')));
  const ws = new Workspace(root);
  await ws.select('a.json');
  return ws;
}

// Atomic replacement changes the inode even when the serialized contents match.
const revision = async path => {
  const info = await stat(path, {bigint:true});
  return [info.ino, info.mtimeNs];
};

test('recording updates only one bounded history and identical selections and profiles skip writes', async t => {
  const ws = await setup(t);
  const profile = {provider:'ollama', model:'example', teamSize:1, rounds:1};
  await ws.profile(profile);
  const metadata = await revision(ws.file);
  await ws.profile(profile);
  await ws.select('a.json');
  await ws.record('b.json', {prompt:'other workflow'});
  const other = ws.historyFile(hash('b.json'));
  const otherRevision = await revision(other);
  for (let i = 1; i <= 22; i++) await ws.record(null, {prompt:String(i)});
  assert.deepEqual(await revision(ws.file), metadata);
  assert.deepEqual(await revision(other), otherRevision);
  assert.deepEqual((await ws.history()).map(entry => entry.prompt),
    Array.from({length:20}, (_, i) => String(i + 3)));
  assert.equal((await ws.status()).historyCount, 20);
});

test('old and migrated histories coexist, and an interrupted migration resumes without loss or duplication', async t => {
  const ws = await setup(t);
  const state = await ws.read();
  const a = hash('a.json'), b = hash('b.json');
  state.features[a] = {file:'a.json', prompts:[{prompt:'first'}], custom:'preserved'};
  state.features[b] = {file:'b.json', prompts:[{prompt:'second'}]};
  await writeJson(ws.file, state);
  const metadata = await revision(ws.file);
  assert.deepEqual(await ws.history('a.json'), [{prompt:'first'}]);
  assert.deepEqual(await revision(ws.file), metadata);
  // Crash after copying the legacy list, before committing the metadata change.
  await writeJson(ws.historyFile(a), state.features[a].prompts);
  await ws.record('a.json', {prompt:'third'});
  assert.deepEqual((await ws.history()).map(x => x.prompt), ['first','third']);
  assert.deepEqual((await ws.read()).features[a], {file:'a.json',custom:'preserved'});
  assert.deepEqual((await ws.read()).features[b], state.features[b]);
  assert.deepEqual(await ws.history('b.json'), [{prompt:'second'}]);
  const other = await revision(ws.historyFile(a));
  await ws.record('b.json', {prompt:'fourth'});
  assert.deepEqual((await ws.history('b.json')).map(x => x.prompt), ['second','fourth']);
  assert.deepEqual(await revision(ws.historyFile(a)), other);
});

test('locked writes can be retried and conflicting migration data survives intact', async t => {
  const ws = await setup(t);
  const lock = join(ws.dir, 'workspace.lock');
  await writeFile(lock, '');
  await assert.rejects(ws.record(null, {prompt:'once'}), {code:'E2802'});
  await rm(lock);
  await ws.record(null, {prompt:'once'});
  const key = hash('a.json'), path = ws.historyFile(key);
  const successful = await readFile(path);
  const state = await ws.read();
  state.features[key] = {file:'a.json', prompts:[{prompt:'different'}]};
  await writeJson(ws.file, state);
  const metadata = await revision(ws.file);
  await assert.rejects(ws.record(null, {prompt:'retry'}), {code:'E2801'});
  assert.deepEqual(await readFile(path), successful);
  assert.deepEqual(await revision(ws.file), metadata);
});

test('explicit output intent survives the bounded history and remains isolated per workflow',async t=>{
 const ws=await setup(t);
 await ws.record('a.json',{prompt:'Build for React using JavaScript'});
 for(let i=0;i<22;i++)await ws.record('a.json',{prompt:'Improve the validation step '+i});
 const first=await ws.target(undefined,{file:'a.json',includeIndex:false});
 assert.equal(first.effective.adapter,'react');assert.equal(first.effective.language,'javascript');
 assert.equal((await ws.history('a.json')).length,20);
 assert.equal((await ws.target(undefined,{file:'b.json',includeIndex:false})).effective.requestedAdapter,undefined);
 await ws.record('a.json',{prompt:'Build for Vue'});
 const second=await ws.target(undefined,{file:'a.json',includeIndex:false});
 assert.equal(second.effective.adapter,'vue');assert.equal(second.effective.language,'javascript');
 await ws.record('a.json',{prompt:'Use plain TypeScript'});
 const third=await ws.target(undefined,{file:'a.json',includeIndex:false});
 assert.equal(third.effective.adapter,null);assert.equal(third.effective.language,'typescript');
});
test('historical ambiguous requests do not block a new explicit output choice',async t=>{
 const ws=await setup(t);
 await writeJson(ws.historyFile(hash('a.json')),[{prompt:'Build for React and Vue'}]);
 await ws.record('a.json',{prompt:'Build for Hono using TypeScript'});
 assert.equal((await ws.target(undefined,{file:'a.json',includeIndex:false})).effective.adapter,'hono');
});
