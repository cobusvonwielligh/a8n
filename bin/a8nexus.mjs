#!/usr/bin/env node
import pkg from '../package.json' with { type: 'json' };
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { stat, readFile, copyFile, mkdir } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { analyse, capabilities, buildFile, verifyFile, N8nBridge, WorkflowSync, getSyncState, createProvider, synthesize, synthesizeTeam, scanContext, inspectDraft, teamRoles, verifyLinked, Workspace, editorSnapshot, nodeSnapshot, applyEdits, undoEdit } from '../src/index.mjs';
import { modelCache } from '../src/model-cache.mjs';
import { promptHistory } from '../src/prompt-history.mjs';
import { withWorkflowLock } from '../src/lock.mjs';
import { readJson, writeJson, invariant, hash } from '../src/util.mjs';
const examplePath = fileURLToPath(new URL('../examples/discount/workflow.json', import.meta.url));
const print = x => console.log(typeof x === 'string' ? x : JSON.stringify(x, null, 2));
const optionalJson = f => readJson(f).catch(e => { if (e.code === 'ENOENT') return undefined; throw e; });
const help = `A8Nexus / A8N ${pkg.version} — Intelligence, compiled.

  a8n init [workflow.json]             create editable demo
  a8n generate <workflow.json> --prompt TEXT --provider NAME --model ID [--team --rounds N --fixtures FILE]
  a8n check <workflow.json>            compiler compatibility
  a8n build <workflow.json> --out DIR   deterministic TypeScript + JS [--contract FILE] [--preset http] [--diff]
  a8n verify <workflow.json> --fixtures FILE [--reference-url URL --yes]
  a8n inspect <workflow.json>          graph and compatibility preview
  a8n context [repository]             metadata-only project scan
  a8n capabilities                     supported node versions
  a8n n8n list [--cursor CURSOR]        discover remote workflows
  a8n n8n adopt <workflow.json> --id ID pull existing draft into new local file
  a8n n8n push <workflow.json> --yes    create/update unpublished workflow
    --draft                            permit non-compilable workflows (explicit)
  a8n n8n pull <workflow.json>          import saved editor changes with backup
  a8n n8n status <workflow.json>        detect local/remote changes and compatibility
  a8n n8n snapshot <workflow.json> --out FILE  read remote draft into a new file
  a8n n8n diff <workflow.json>          show changed nodes/fields (no values)
  a8n n8n resolve <workflow.json> --take local|remote --yes
  a8n n8n executions <workflow.json>  read recent execution metadata
  a8n n8n verify <workflow.json> --fixtures FILE --yes  linked sandbox proof
  a8n n8n merge <workflow.json>       preview 3-way merge [--apply --yes]
  a8n n8n open <workflow.json>          print visual editor URL
  a8n workspace select FILE             shared CLI/VS Code workflow selection
  a8n workspace status                  non-secret profile and current selection
  a8n workspace profile --provider NAME --model ID [--team-size 1|5|10 --rounds N]
  a8n workspace cache-clear             clear this workspace’s provider cache locally
  a8n workspace history                 local prompt history (explicit display)
  a8n prompt --prompt TEXT --yes        revise selected workflow; uses saved profile
  a8n editor snapshot FILE              revision-checked canvas data
  a8n editor node FILE --id ID          selected node parameters
  a8n editor apply FILE --stdin --yes   apply JSON edits locally with backup
  a8n editor undo FILE --stdin --yes    restore edit using its undo receipt
  a8n shell                            interactive command loop; > TEXT opens prompt flow

Environment: N8N_URL, N8N_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY,
GEMINI_API_KEY, OPENROUTER_API_KEY, A8N_API_KEY (or A8NEXUS_API_KEY).
Provider IDs: openai, anthropic, gemini, openrouter, ollama, compatible.
Keys are never accepted as arguments or stored by the CLI.
`;
function parse(args) {
  const pos = [], opts = {};
  const flags = new Set(['json', 'yes', 'help', 'version', 'draft', 'team', 'apply', 'stdin', 'remember', 'diff']);
  const values = new Set(['prompt', 'provider', 'model', 'base-url', 'context', 'cache', 'out', 'function-name', 'fixtures', 'reference-url', 'url', 'id', 'cursor', 'take', 'contract', 'team-config', 'prompt-file', 'preset', 'rounds', 'team-size']);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const k = a.slice(2);
    invariant(flags.has(k) || values.has(k), 'E2400', `Unknown option ${a}`);
    if (flags.has(k)) opts[k] = true;
    else { invariant(args[i + 1] && !args[i + 1].startsWith('--'), 'E2400', `Missing value for ${a}`); opts[k] = args[++i]; }
  }
  return { pos, opts };
}
async function stdinText(limit=1024*1024, signal){
  signal?.throwIfAborted();
  const abort = () => process.stdin.destroy(signal.reason);
  signal?.addEventListener('abort',abort,{once:true});
  try {
    let total=0;
    const chunks=[];
    for await(const chunk of process.stdin){
      total+=chunk.length;
      invariant(total<=limit,'E2400','Input exceeds limit');
      chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks).toString('utf8');
  } finally { signal?.removeEventListener('abort',abort); }
}
const generation = new AbortController();
function reportGeneration(message) {
  console.error(message);
  if (process.connected) process.send({type:'progress', message}, () => {});
}
async function run(args, promptOverride, sessionContext) {
  const { pos, opts } = parse(args); const [cmd, ...rest] = pos;
  if (opts.version) { print(pkg.version); return; }
  if (!cmd || cmd === 'help' || opts.help) { print(help); return; }
  if (cmd === 'shell') {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    print('A8N shell. Type help, exit, or a command. Double and single quotes supported.');
    const lines = rl[Symbol.asyncIterator]();
    const readLine = async message => {
      process.stdout.write(message);
      const line = await lines.next();
      return line.done ? undefined : line.value.trim();
    };
    try {
      while (true) {
        const command = await readLine('a8n> ');
        if (command === undefined || command === 'exit') break;
        try {
          if (command.startsWith('>')) {
            const answer = await readLine('Send current workflow, context and recent prompts to the saved provider? [y/N] ');
            if (answer === undefined) break;
            if (answer.toLowerCase() === 'y') await run(['prompt','--yes'], command.slice(1).trim());
            continue;
          }
          const words = command.match(/"[^"]*"|'[^']*'|[^\s]+/g)?.map(x => x.replace(/^(["'])(.*)\1$/, '$2')) ?? [];
          if (words[0] !== 'shell') await run(words);
        } catch (e) { console.error(e.code ?? 'ERROR', e.message); }
      }
    }
    finally { rl.close(); } return;
  }
  if(cmd==='workspace'){
    const ws=new Workspace();const [action,file]=rest;
    if(action==='select'){invariant(file,'E2400','Workflow file required');print(await ws.select(file));return;}
    if(action==='status'){print(await ws.status());return;}
    if (action === 'cache-clear') {
      await modelCache({ ...process.env, A8N_MODEL_CACHE: 'clear' }, process.cwd())(null);
      print({ cleared: true });
      return;
    }
    if(action==='history'){print(await ws.history(file));return;}
    if(action==='profile'){print(await ws.profile({provider:opts.provider,model:opts.model,teamSize:Number(opts['team-size']??5),rounds:Number(opts.rounds??1)}));return;}
    throw new Error('Unknown workspace command');
  }
  if(cmd==='editor'){
    const [action,file]=rest;const target=await new Workspace().selected(file);
    if(action==='snapshot'){print(editorSnapshot(await readJson(target.absolute)));return;}
    if(action==='node'){print(nodeSnapshot(await readJson(target.absolute),opts.id));return;}
    if(action==='apply'){invariant(opts.yes&&opts.stdin,'E2403','Use --stdin --yes for a local edit');print(await applyEdits(target.absolute,JSON.parse(await stdinText())));return;}
    if (action === 'undo') {
      invariant(opts.yes && opts.stdin, 'E2403', 'Use --stdin --yes with an undo receipt');
      print(await undoEdit(target.absolute, JSON.parse(await stdinText())));
      return;
    }
    throw new Error('Unknown editor command');
  }
  if(cmd==='prompt'){
    invariant(opts.yes,'E2403','Use --yes to approve sending the workflow, repository metadata and recent prompt history to the selected model provider');
    const ws=new Workspace();const selected=await ws.selected(rest[0]);const profile=(await ws.read()).profile??{};
    const supplied=[opts.prompt!==undefined,opts['prompt-file']!==undefined,!!opts.stdin,promptOverride!==undefined].filter(Boolean).length;
    invariant(supplied===1,'E2400','Supply one prompt source');
    const prompt=promptOverride??(opts.stdin?await stdinText(400000, generation.signal):opts['prompt-file']?await readFile(opts['prompt-file'],'utf8'):opts.prompt);
    const provider=opts.provider??profile.provider??process.env.A8N_PROVIDER, model=opts.model??profile.model??process.env.A8N_MODEL;
    const size=Number(opts['team-size']??profile.teamSize??5), rounds=Number(opts.rounds??profile.rounds??1);
    invariant([1,5,10].includes(size),'E2500','Use 1, 5 or 10 roles');
    const memory = promptHistory(await ws.history(selected.relative), prompt, process.env.A8N_HISTORY_BYTES);
    if (memory.omitted) console.error(`Using ${memory.history.length} prior requirements. ${memory.omitted} omitted from this request. Full history is available locally.`);
    await run(['generate',selected.absolute,'--provider',provider??'', '--model',model??'', '--context',process.cwd(),'--yes',...(opts.cache?['--cache',opts.cache]:[]),...(opts['base-url']?['--base-url',opts['base-url']]:[]),...(size>1?['--team','--team-size',String(size),'--rounds',String(rounds)]:[]),...(opts.fixtures?['--fixtures',opts.fixtures]:[])],prompt,memory);
    await ws.record(selected.relative,{prompt,workflowHash:hash(await readJson(selected.absolute)),provider,model,teamSize:size});return;
  }
  if (cmd === 'capabilities') { print(capabilities); return; }
  if (cmd === 'context') { print(await scanContext(rest[0] ?? process.cwd())); return; }
  if (cmd === 'init') { const f = resolve(rest[0] ?? 'workflow.json'); invariant(!await stat(f).catch(e => { if (e.code === 'ENOENT') return null; throw e; }), 'E2401', 'File already exists'); await mkdir(dirname(f),{recursive:true}); await withWorkflowLock(f,async()=>{invariant(!await optionalJson(f),'E2401','File already exists');await writeJson(f,await readJson(examplePath));}); print({ workflow: f }); return; }
  if (cmd === 'n8n') {
    const [action, file] = rest;
    if (action === 'open') { invariant(file, 'E2400', 'Workflow file required'); const state = await getSyncState(file); invariant(state, 'E2402', 'Push or adopt first'); print(state.editor); return; }
    const bridge = new N8nBridge({ url: opts.url ?? process.env.N8N_URL, apiKey: process.env.N8N_API_KEY });
    if (action === 'list') { const page = await bridge.list(opts.cursor); print({ workflows: (page.data ?? []).map(w => ({ id: w.id, name: w.name, active: w.active, updatedAt: w.updatedAt, editor: bridge.editor(w.id) })), nextCursor: page.nextCursor ?? null }); return; }
    invariant(file, 'E2400', 'Workflow file required');
    const sync = new WorkflowSync(bridge, file);
    if (action === 'executions') { const state=await sync.linked();print(await bridge.executions(state.id,opts.cursor));return; }
    if (action === 'verify') { invariant(opts.yes&&opts.fixtures,'E2403','Use --fixtures FILE --yes for live dedicated sandbox execution');const report=await verifyLinked(bridge,file,opts.fixtures,{referenceUrl:opts['reference-url']});print(report);if(!report.passed)process.exitCode=1;return; }
    if (action === 'adopt') { invariant(opts.id, 'E2400', '--id required'); print(await sync.adopt(opts.id)); return; }
    if (action === 'push') { invariant(opts.yes, 'E2403', 'Use --yes to explicitly approve a remote write to a dedicated sandbox'); print(await sync.push({ draft: !!opts.draft })); return; }
    if (action === 'pull') { print(await sync.pull()); return; }
    if (action === 'snapshot') { invariant(opts.out, 'E2400', '--out required'); print(await sync.snapshot(opts.out)); return; }
    if (action === 'status' || action === 'diff') { const status = await sync.status(); print(action === 'diff' ? { status: status.status, ...status.diff } : status); return; }
    if (action === 'merge') { invariant(!opts.apply || opts.yes, 'E2403', 'Use --apply --yes after reviewing merge preview'); const report=await sync.merge({apply:!!opts.apply}); print(report); if(!report.clean)process.exitCode=1; return; }
    if (action === 'resolve') { invariant(opts.yes && ['local', 'remote'].includes(opts.take), 'E2403', 'Use --take local|remote --yes after reviewing the conflict'); print(opts.take === 'local' ? await sync.keepLocal() : await sync.pull({ takeRemote: true })); return; }
    throw new Error('Unknown n8n command');
  }
  const f = resolve(rest[0] ?? 'workflow.json');
  if (cmd === 'generate') {
    invariant([opts.prompt!==undefined,opts['prompt-file']!==undefined,!!opts.stdin,promptOverride!==undefined].filter(Boolean).length===1,'E2400','Choose one prompt source');
    const prompt = promptOverride??(opts.stdin?await stdinText(400000, generation.signal):opts['prompt-file'] ? await readFile(opts['prompt-file'], 'utf8') : opts.prompt);
    invariant(prompt.trim().length > 0 && prompt.length <= 100000, 'E2400', 'Prompt must be 1–100000 characters');
    const existing = await optionalJson(f);
    invariant(!existing || opts.yes, 'E2403', 'File exists; use --yes to approve replacement and provider submission');
    if (existing) analyse(existing);
    const cacheOptions = {
      env: opts.cache ? { ...process.env, A8N_MODEL_CACHE: opts.cache } : process.env,
      onCacheHit: () => reportGeneration('Reused a validated local provider response'),
    };
    const provider = createProvider({ ...cacheOptions, provider: opts.provider ?? process.env.A8N_PROVIDER, model: opts.model ?? process.env.A8N_MODEL, baseUrl: opts['base-url'] });
    const input = { signal: generation.signal, prompt, example: await readJson(examplePath), existing, context: sessionContext ? {project:opts.context?await scanContext(opts.context):undefined,previousRequirements:sessionContext.history} : opts.context ? await scanContext(opts.context) : undefined };
    let workflow;
    if (opts.team) {
      const reportFile = `${f}.team-report.json`;
      const providers = {};
      if (opts['team-config']) {
        const profiles = await readJson(opts['team-config']);
        invariant(profiles && typeof profiles === 'object' && !Array.isArray(profiles), 'E2500', 'Team config must be an object');
        for (const [role, profile] of Object.entries(profiles)) {
          invariant(teamRoles.includes(role) && profile && typeof profile === 'object' && Object.keys(profile).every(k => ['provider','model','baseUrl'].includes(k)), 'E2500', 'Invalid team profile; keys must remain in the environment');
          providers[role] = createProvider({ ...profile, ...cacheOptions });
        }
      }
      const report = await synthesizeTeam(provider, { ...input, providers, teamSize: Number(opts['team-size']??5), rounds: opts.rounds === undefined ? 1 : Number(opts.rounds), acceptanceFixtures: opts.fixtures ? await readJson(opts.fixtures) : undefined, onStage: s => reportGeneration(`${s.role}: ${s.state}`) });
      generation.signal.throwIfAborted();
      await writeJson(reportFile, report);
      invariant(report.passed, 'E2501', `Team review or acceptance failed. Candidate not installed. Review ${reportFile}`);
      workflow = report.workflow;
    } else workflow = await synthesize(provider, { ...input, onAttempt: i => reportGeneration(`Synthesis attempt ${i}/3`) });
    // Do not overwrite changes made while the model was responding.
    await mkdir(dirname(f),{recursive:true});
    await withWorkflowLock(f,async()=>{
      generation.signal.throwIfAborted();
      const current = await optionalJson(f);
      invariant(hash(current ?? null) === hash(existing ?? null), 'E2103', 'Local workflow changed during generation. Retry.');
      if (existing && hash(current) === hash(workflow)) return;
      if (existing) {
        const folder = join(dirname(f), '.a8n', 'backups');
        await mkdir(folder, { recursive: true, mode: 0o700 });
        await copyFile(f, join(folder, `${randomUUID()}.pre-generation.workflow.json`), 1);
      }
      invariant(hash(await optionalJson(f)??null)===hash(existing??null),'E2103','Workflow changed while backing up generation');
      generation.signal.throwIfAborted();
      await writeJson(f, workflow);
    });
    print({ workflow: f, nodes: workflow.nodes.length, verified: false, ...(opts.team ? { teamReport: `${f}.team-report.json`, nativeAcceptance: true } : {}) }); return;
  }
  if (cmd === 'inspect') { print(inspectDraft(await readJson(f))); return; }
  if (cmd === 'check') { const ir = analyse(await readJson(f)); print({ compilable: true, name: ir.name, route: ir.graph.path }); return; }
  if (cmd === 'build') {
    const build = await buildFile(f, opts.out ?? join(dirname(f), 'generated'), { functionName: opts['function-name'], contract: opts.contract ? await readJson(opts.contract) : undefined, preset: opts.preset ?? 'library', diff:opts.diff });
    if (opts.diff) process.stdout.write(build.patch);
    else print(build);
    return;
  }
  if (cmd === 'verify') { invariant(opts.fixtures, 'E2400', '--fixtures required'); invariant(!opts['reference-url'] || opts.yes, 'E2403', 'Live reference execution requires --yes and a dedicated sandbox endpoint'); const report = await verifyFile(f, opts.fixtures, { referenceUrl: opts['reference-url'] }); print(report); if (!report.passed) process.exitCode = 1; return; }
  throw new Error(`Unknown command: ${cmd}`);
}
const cancellable = ['prompt','generate'].includes(process.argv[2]);
const cancel = () => generation.abort(new Error('Generation cancelled'));
const receive = message => { if (message?.type === 'cancel') cancel(); };
if (cancellable) {
  process.on('SIGINT', cancel);
  process.on('SIGTERM', cancel);
  if (process.send) {
    process.on('message', receive);
    process.on('disconnect', cancel);
  }
}
try {
  await run(process.argv.slice(2));
} catch (e) {
  console.error(JSON.stringify({error:e.code ?? 'ERROR', message:e.message, details:e.details ?? {}}, null, 2));
  process.exitCode = generation.signal.aborted ? 130 : 1;
} finally {
  if (cancellable) {
    process.off('SIGINT', cancel);
    process.off('SIGTERM', cancel);
    process.off('message', receive);
    process.off('disconnect', cancel);
    if (process.connected) process.disconnect();
  }
}
