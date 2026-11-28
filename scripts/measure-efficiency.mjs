// Usage: node scripts/measure-efficiency.mjs <baseline-checkout> <candidate-checkout> [tokenizer-prefix]
// Optional exact tokens: npm install --prefix /tmp/a8n-tokenizer --ignore-scripts tiktoken@1.0.22
// Then pass /tmp/a8n-tokenizer as the third argument. Inference and tokenization run locally.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const [baseline, candidate, tokenizerPrefix, ...extra] = process.argv.slice(2);
assert(baseline && candidate && !extra.length,
  'Expected <baseline-checkout> <candidate-checkout> [tokenizer-prefix]');
const exec = promisify(execFile);
const input = JSON.parse(await readFile(join(baseline, 'examples/discount/workflow.json')));
const output = structuredClone(input);
output.nodes.find(node => node.name === 'Eligible for discount').parameters.conditions.conditions[0].rightValue = 2000;
const requirement = 'Set the discount threshold to 2000 and preserve the two existing branches.';
const previous = 'Preserve the existing discount percentage, webhook path and response fields.';
const cleanEnv = {PATH: process.env.PATH, ...(process.env.SystemRoot ? {SystemRoot:process.env.SystemRoot} : {})};

const tokenizer = tokenizerPrefix
  ? createRequire(join(resolve(tokenizerPrefix), 'package.json'))('tiktoken').get_encoding('cl100k_base')
  : null;

async function capture(root, Workspace, hash, scenario, project) {
  const file = 'order.json';
  const captures = [];
  const server = createServer(async (req, res) => {
    const parts = [];
    for await (const part of req) parts.push(part);
    captures.push({path:req.url, raw:Buffer.concat(parts)});
    res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(output)}}]}));
  });
  await new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', done);
  });
  try {
    const cold = scenario === 'newWorkflow';
    if (!cold) {
      await writeFile(join(project,file), JSON.stringify(input));
      const ws = new Workspace(project);
      await ws.select(file);
      if (scenario === 'editRepeatedHistory') {
        for (const prompt of [previous,requirement,previous,requirement,previous]) {
          await ws.record(file, {prompt,workflowHash:hash(input)});
        }
      }
    }
    const cli = join(root, 'bin/a8nexus.mjs');
    const args = cold ? ['generate', file] : ['prompt', '--yes', '--team-size', '1'];
    await exec(process.execPath, [cli,...args,'--prompt',requirement,'--provider','ollama',
      '--model','benchmark','--base-url',`http://127.0.0.1:${server.address().port}/v1`],
      {cwd:project,env:cleanEnv,timeout:30000});
    assert.deepEqual(JSON.parse(await readFile(join(project,file))),output);
    assert.equal(captures.length,1);
    const {path,raw} = captures[0];
    assert.equal(path,'/v1/chat/completions');
    const {messages} = JSON.parse(raw);
    assert.deepEqual(messages.map(m => m.role), ['system','user']);
    return {requestBodyBytes:raw.length, ...(tokenizer ? {contentTokens:messages.reduce((sum,m) => sum + tokenizer.encode_ordinary(m.content).length, 0)} : {})};
  } finally {
    await new Promise(done => server.close(done));
  }
}

async function snapshot(dir) {
  const files = await readdir(dir);
  const map = new Map();
  for (const name of files) {
    const info = await stat(join(dir,name), {bigint:true});
    if (info.isFile()) map.set(name,{id:info.ino,time:info.mtimeNs,size:Number(info.size)});
  }
  return map;
}

async function measureHistory(Workspace, project) {
  const ws = new Workspace(project);
  for (let i = 0; i < 12; i++) {
    const file = `workflow-${i}.json`;
    await writeFile(join(project,file),'{}');
    await ws.select(file);
    for (let j = 0; j < 20; j++) await ws.record(file,{prompt:'x'.repeat(2048)});
  }
  const before = await snapshot(ws.dir);
  await ws.record('workflow-0.json',{prompt:'y'.repeat(2048)});
  let changedFiles = 0, serializedBytes = 0;
  for (const [name, after] of await snapshot(ws.dir)) {
    const prior = before.get(name);
    if (prior?.id === after.id && prior.time === after.time) continue;
    changedFiles++;
    serializedBytes += after.size;
  }
  return {changedFiles,serializedBytes};
}

const report = {
  tokenizer:tokenizerPrefix ? 'tiktoken cl100k_base, system and user content encoded separately, excluding chat framing' : null,
  historyCase:'Append one 2048-character ASCII prompt after filling 12 workflows with 20 same-length prompts each. Count surviving new or replaced files, excluding filesystem metadata.',
};
for (const [label,checkout] of Object.entries({baseline,candidate})) {
  const root = resolve(checkout);
  const {Workspace} = await import(pathToFileURL(join(root,'src/workspace.mjs')));
  const {hash} = await import(pathToFileURL(join(root,'src/util.mjs')));
  const {stdout} = await exec('git',['-C',root,'rev-parse','HEAD'],{env:cleanEnv});
  const result = {revision:stdout.trim()};
  for (const scenario of ['newWorkflow','editNoHistory','editRepeatedHistory','historyWrite']) {
    const dir = await mkdtemp(join(tmpdir(),'a8n-efficiency-'));
    try {
      result[scenario] = scenario === 'historyWrite' ? await measureHistory(Workspace,dir)
        : await capture(root,Workspace,hash,scenario,dir);
    } finally {
      await rm(dir,{recursive:true,force:true});
    }
  }
  report[label] = result;
}
tokenizer?.free();
console.log(JSON.stringify(report,null,2));
