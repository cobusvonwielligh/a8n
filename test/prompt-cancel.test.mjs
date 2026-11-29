import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { fork } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, writeFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Workspace } from '../src/workspace.mjs';

for (const size of [1, 5]) {
  test(`IPC cancellation stops a running ${size}-role prompt`, {timeout:15000}, async t => {
    const cwd = await mkdtemp(join(tmpdir(), 'a8n-prompt-'));
    t.after(() => rm(cwd, {recursive:true, force:true}));
    const file = join(cwd, 'workflow.json');
    const original = await readFile(new URL('../examples/discount/workflow.json', import.meta.url));
    await writeFile(file, original);
    const ws = new Workspace(cwd);
    await ws.select(file);
    const server = createServer();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => { server.closeAllConnections(); server.close(); });
    const received = once(server, 'request');
    const child = fork(new URL('../bin/a8nexus.mjs', import.meta.url), [
      'prompt', '--stdin', '--yes', '--team-size', String(size), '--provider','ollama',
      '--model','smoke','--base-url',`http://127.0.0.1:${server.address().port}`
    ], {cwd, silent:true});
    t.after(() => { if (child.exitCode === null) child.kill('SIGKILL'); });
    const exit = once(child, 'exit');
    const progress = new Promise(resolve=>{child.on('message',m=>{if(m.type==='progress'&&(size===1?/Synthesis attempt/:/architect: running/).test(m.message))resolve([m]);});});
    child.stdin.end('Edit the workflow');
    const [[message], [, response]] = await Promise.all([progress, received]);
    assert.equal(message.type, 'progress');
    assert.match(message.message, size === 1 ? /Synthesis attempt/ : /architect: running/);
    const closed = once(response, 'close');
    child.send({type:'cancel'});
    const [[code]] = await Promise.all([exit, closed]);
    assert.equal(code, 130);
    assert.deepEqual(await readFile(file), original);
    assert.deepEqual(await ws.history(), []);
    for (const lock of [file + '.a8n-edit.lock', join(cwd,'.a8n','workspace.lock')]) {
      await assert.rejects(access(lock), {code:'ENOENT'});
    }
  });
}

test('cancellation releases a workflow lock acquired during installation', {timeout:15000}, async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'a8n-prompt-lock-'));
  t.after(() => rm(cwd, {recursive:true, force:true}));
  const file = join(cwd, 'workflow.json');
  const original = await readFile(new URL('../examples/discount/workflow.json', import.meta.url), 'utf8');
  await writeFile(file, original);
  const ws = new Workspace(cwd);
  await ws.select(file);
  const server = createServer((req,res) => {
    res.end(JSON.stringify({choices:[{message:{content:original}}]}));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  // Pause precisely after the OS grants the lock. Resume when the child receives cancellation.
  const hook = join(cwd,'pause-lock.cjs');
  await writeFile(hook, `const fs = require('node:fs/promises');
const open = fs.open;
fs.open = async (...args) => {
  const handle = await open(...args);
  if (String(args[0]).endsWith('.a8n-edit.lock')) {
    await new Promise(resolve => {
      process.once('message', resolve);
      process.send({type:'locked'});
    });
  }
  return handle;
};
require('node:module').syncBuiltinESMExports();`);
  const child = fork(new URL('../bin/a8nexus.mjs', import.meta.url), [
    'prompt','--stdin','--yes','--team-size','1','--provider','ollama',
    '--model','smoke','--base-url',`http://127.0.0.1:${server.address().port}`
  ], {cwd,silent:true,execArgv:['--require',hook]});
  t.after(() => { if (child.exitCode === null) child.kill('SIGKILL'); });
  const exit = once(child, 'exit');
  child.on('message', message => {
    if (message.type === 'locked') child.send({type:'cancel'});
  });
  child.stdin.end('Update discount');
  const [code] = await exit;
  assert.equal(code, 130);
  assert.equal(await readFile(file,'utf8'), original);
  assert.deepEqual(await ws.history(), []);
  await assert.rejects(access(file + '.a8n-edit.lock'), {code:'ENOENT'});
});
