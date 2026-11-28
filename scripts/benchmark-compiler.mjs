import { readFile } from 'node:fs/promises';
import { cpus, release } from 'node:os';
import { performance } from 'node:perf_hooks';
import { analyse, compile } from '../src/compiler.mjs';
import { hash } from '../src/util.mjs';

const fixture = 'examples/discount/workflow.json';
const workflow = JSON.parse(await readFile(new URL('../' + fixture, import.meta.url), 'utf8'));
const warmup = 100;
const iterations = 1000;
const baseline = compile(workflow);
const outputHash = hash(baseline);

function measure(operation, verify) {
  for (let i = 0; i < warmup; i++) operation(workflow);
  let elapsedMs = 0;
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    const result = operation(workflow);
    elapsedMs += performance.now() - start;
    verify?.(result);
  }
  return Number((elapsedMs / iterations).toFixed(6));
}

const analysis = measure(analyse);
const compilation = measure(compile, result => {
  if (hash(result) !== outputHash) throw new Error('Compiled output changed during benchmark');
});
console.log(JSON.stringify({
  fixture, workflowHash: hash(workflow), nodes:workflow.nodes.length,
  compiler:baseline.manifest.compiler, node:process.version, os:process.platform,
  osRelease:release(), arch:process.arch, cpu:cpus()[0]?.model,
  warmup, iterations, meanMilliseconds:{analysis, compilationIncludingAnalysis:compilation},
  compiledOutputSha256:outputHash
}, null, 2));
