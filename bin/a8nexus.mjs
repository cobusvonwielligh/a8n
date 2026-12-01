#!/usr/bin/env node
import pkg from '../package.json' with { type: 'json' };
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { stat, readFile, copyFile, mkdir } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { planNative, previewNative, applyNative, rollbackNative, discardNative, updateNative, statusNative, sourceGraphNative, indexProject, retrieveProject, requireSupportedIntent, executeLocal, executionList, executionDetails, stopExecution, triggerLinked, analyse, compile, capabilities, buildFile, verifyFile, N8nBridge, WorkflowSync, getSyncState, createProvider, synthesize, synthesizeTeam, scanContext, inspectDraft, teamRoles, verifyLinked, Workspace, editorSnapshot, nodeSnapshot, applyEdits, undoEdit } from '../src/index.mjs';
import { graphToPlan } from '../src/native-graph.mjs';
import { previewExpression } from '../src/expression-preview.mjs';
import { modelCache } from '../src/model-cache.mjs';
import { promptHistory } from '../src/prompt-history.mjs';
import { promptRoute } from '../src/intent.mjs';
import { workflowPlacement } from '../src/workflow-placement.mjs';
import { previewWorkflowCreation, applyWorkflowCreation } from '../src/workflow-create.mjs';
import { previewPersistenceScaffold, applyPersistenceScaffold } from '../src/persistence-scaffold.mjs';
import { previewBmiSourceWiring, applyBmiSourceWiring } from '../src/bmi-source-wiring.mjs';
import { detectTechnologies } from '../src/repo-target.mjs';
import { defaultTarget, promptTargetIntent, resolvePromptTarget } from '../src/repo-target.mjs';
import { withWorkflowLock } from '../src/lock.mjs';
import { readJson, writeJson, invariant, hash } from '../src/util.mjs';
const examplePath = fileURLToPath(new URL('../examples/discount/workflow.json', import.meta.url));
const print = x => console.log(typeof x === 'string' ? x : JSON.stringify(x, null, 2));
const optionalJson = f => readJson(f).catch(e => { if (e.code === 'ENOENT') return undefined; throw e; });
const help = `A8Nexus / A8N ${pkg.version}

Create and revise
  a8n start                                Create and select an offline starter workflow
  a8n init [workflow.json]                  Create an editable starter workflow
  a8n shell                                 Open the interactive command prompt
  a8n prompt --prompt TEXT --yes             Revise the selected workflow using its profile
  a8n generate FILE --prompt TEXT --provider NAME --model ID [--team --rounds N --fixtures FILE --max-requests N --max-concurrency N]

Inspect and deliver
  a8n check FILE                            Check compiler compatibility
  a8n inspect FILE                          Inspect graph and compatibility
  a8n build FILE --out DIR [--contract FILE] [--preset http] [--framework auto|none|express|fastify|next|hono|react|vue|svelte] [--format auto|prettier|none] [--diff]
  a8n verify FILE --fixtures FILE [--reference-url URL --yes]
  a8n provider-test --provider NAME --model ID --yes   Test model connectivity (may incur a charge)
  a8n context [repository]                  Scan project metadata
  a8n integrate --stdin --yes [--expand-query] [--partial] [--tag-generated]               AI plan and typecheck native service integration
  a8n integration preview --stdin           Preview declarative integration plan
  a8n integration persistence-preview --stdin  Review browser-local database/store files
  a8n integration bmi-source-preview --stdin  Review verified BMI application wiring
  a8n integration bmi-source-apply --stdin --yes  Apply reviewed BMI application wiring
  a8n integration persistence-apply --stdin --yes  Apply a reviewed persistence revision
  a8n integration graph-preview --stdin     Validate edited native graph and preview patches
  a8n integration graph-update --stdin      Validate graph edits for an applied integration
  a8n integration source-graph --stdin       Recover a tracked integration graph from TypeScript
  a8n integration apply --stdin --yes       Apply verified plan and revision from preview
  a8n integration status                    Inspect applied native integrations
  a8n integration update --stdin            Preview a v2 update plan
  a8n integration update --stdin --yes      Apply an update with its reviewed revision
  a8n integration rollback --stdin --yes    Roll back an applied revision
  a8n integration discard --stdin           Discard an unapplied revision
  a8n capabilities                          Show supported node versions

Workspace and editor
  a8n workspace select FILE                 Select a workflow for CLI and VS Code
  a8n workspace index                       Refresh local architecture index
  a8n workspace evidence --stdin             Inspect relevant repository context locally
  a8n workspace prompt-route --stdin         Select a generation mode locally
  a8n workspace workflow-placement --stdin   Recommend repository-relative workflow folders
  a8n workspace workflow-create-preview --stdin  Review a new validated workflow and destination
  a8n workspace workflow-create-apply --stdin --yes  Create the reviewed workflow without overwriting
  a8n workspace status                      Show profile and current workflow
  a8n workspace profile --provider NAME --model ID [--team-size 1|5|10 --rounds N]
  a8n workspace cache-clear                 Clear local provider responses
  a8n workspace history                     Read local prompt history
  a8n workspace target                      Detect and display project technology settings
  a8n workspace target --stdin --yes        Save context settings as JSON
  a8n editor snapshot FILE                  Read the canvas and revision
  a8n editor node FILE --id ID              Inspect node parameters
  a8n editor apply FILE --stdin --yes       Apply local edits with a backup
  a8n editor undo FILE --stdin --yes        Restore an edit using its receipt

n8n sandbox
  a8n n8n list [--cursor CURSOR]             Discover workflows
  a8n n8n adopt FILE --id ID                 Save a remote draft to a new file
  a8n n8n open FILE                         Print the visual editor URL
  a8n n8n push FILE --yes [--draft]          Write a workflow; --draft permits unsupported nodes
  a8n n8n pull FILE                         Import saved editor changes
  a8n n8n status FILE                       Check local and remote revisions
  a8n n8n snapshot FILE --out FILE           Save a copy of the remote draft
  a8n n8n diff FILE                         List changed nodes and fields
  a8n n8n merge FILE [--apply --yes]         Preview or apply a three-way merge
  a8n n8n resolve FILE --take local|remote --yes
  a8n execute FILE --stdin [--trace]        Run compiled workflow with a JSON body, locally
  a8n n8n executions FILE                   Read recent execution metadata
  a8n n8n execution FILE --id ID             Inspect an execution and node results
  a8n n8n trigger FILE --stdin --yes          Trigger a published static POST webhook
  a8n n8n stop FILE --id ID --yes             Stop a running or waiting execution
  a8n n8n verify FILE --fixtures FILE --yes  Verify against the linked sandbox

Use --json for machine-readable command results. Piped results retain their native format.
Providers: openai, anthropic, gemini, openrouter, ollama, compatible.
Environment: N8N_URL, N8N_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY, GEMINI_API_KEY,
OPENROUTER_API_KEY, A8N_API_KEY (or A8NEXUS_API_KEY). Keys stay out of command arguments.
`;
function terminalText(value) {
  return String(value).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
}
function accent(text, code, stream) {
  return stream.isTTY && !Object.hasOwn(process.env,'NO_COLOR') && process.env.TERM !== 'dumb'
    ? `\x1b[${code}m${text}\x1b[0m` : text;
}
function summary(label, detail, ok = true) {
  console.log(accent(label, ok ? '1;32' : '1;31', process.stdout) + '  ' + terminalText(detail));
}
function printError(e, json) {
  if (e?.name === 'TimeoutError') e = {code:'E2004',message:'Request timed out. Check connectivity or increase the model timeout.'};
  if (!/^E\d{4}$/.test(e?.code??'')) {
    const mapped={ENOENT:'E2901',ENOTDIR:'E2901',EACCES:'E2902',EPERM:'E2902',EBUSY:'E2903',ENOSPC:'E2904',EISDIR:'E2901',EEXIST:'E2903'};
    e={code:mapped[e?.code]??(e instanceof SyntaxError?'E2905':'E2900'),message:'Local A8N operation failed. Check the reported stage and error code.'};
  }
  if (!json && process.stderr.isTTY) {
    console.error(accent('Error ' + terminalText(e.code ?? 'ERROR'), '1;31', process.stderr) + '  ' + terminalText(e.message));
  } else {
    console.error(JSON.stringify({error:e.code ?? 'ERROR', message:e.message, details:e.details ?? {}}, null, 2));
  }
}
function parse(args) {
  const pos = [], opts = {};
  const flags = new Set(['json', 'yes', 'help', 'version', 'draft', 'team', 'apply', 'stdin', 'remember', 'diff', 'workflow-test', 'expand-query', 'native-fallback', 'trace', 'partial', 'tag-generated']);
  const values = new Set(['prompt', 'provider', 'model', 'base-url', 'context', 'cache', 'out', 'function-name', 'fixtures', 'reference-url', 'url', 'id', 'cursor', 'take', 'contract', 'team-config', 'prompt-file', 'preset', 'rounds', 'team-size', 'framework', 'format', 'max-requests', 'max-concurrency']);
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
  console.error(process.stderr.isTTY && !process.argv.includes('--json') ? accent('Working', '36', process.stderr) + '  ' + terminalText(message) : message);
  if (process.connected) process.send({type:'progress', message}, () => {});
}
async function run(args, promptOverride, sessionContext) {
  const { pos, opts } = parse(args); const [cmd, ...rest] = pos;
  const human = process.stdout.isTTY && !opts.json;
  if (opts.version) { print(pkg.version); return; }
  if (!cmd || cmd === 'help' || opts.help) { print(help); return; }
  if (cmd === 'shell') {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    print('A8N shell   Enter a command, or start a workflow prompt with >. Type help or exit.');
    const lines = rl[Symbol.asyncIterator]();
    const readLine = async message => {
      process.stdout.write(message);
      const line = await lines.next();
      return line.done ? undefined : line.value.trim();
    };
    try {
      while (true) {
        const command = await readLine(human ? accent('a8n', '1;36', process.stdout) + ' › ' : 'a8n> ');
        if (command === undefined || command === 'exit') break;
        try {
          if (command.startsWith('>')) {
            const answer = await readLine('Send current workflow, context and recent prompts to the saved provider? [y/N] ');
            if (answer === undefined) break;
            if (answer.toLowerCase() === 'y') await run(['prompt','--yes'], command.slice(1).trim());
            continue;
          }
          const words = command.match(/"[^"]*"|'[^']*'|[^\s]+/g)?.map(x => x.replace(/^(["'])(.*)\1$/, '$2')) ?? [];
          if (words.length && words[0] !== 'shell') await run(opts.json ? [...words,'--json'] : words);
        } catch (e) { printError(e, opts.json); }
      }
    }
    finally { rl.close(); } return;
  }
  if(cmd==='provider-test'){
    invariant(opts.yes,'E2403','Use --yes to approve a minimal provider request');
    const provider=createProvider({provider:opts.provider??process.env.A8N_PROVIDER,model:opts.model??process.env.A8N_MODEL,baseUrl:opts['base-url'],env:{...process.env,A8N_MODEL_CACHE:'off'}});
    reportGeneration('Waiting for model response');
    if(opts['workflow-test']){
      const example=await readJson(examplePath);
      const candidate=await synthesize(provider,{prompt:'Revise the example discount workflow to apply a 10 percent discount at 1500 and above instead of 1000. Preserve the remaining behavior.',existing:example,example,attempts:3,signal:generation.signal,onAttempt:i=>reportGeneration('Example synthesis attempt '+i+'/3'),onRejected:code=>reportGeneration('Example candidate rejected: '+code)});
      const {js}=compile(candidate);
      const {runWorkflow}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
      for(const [amount,discount] of [[1000,0],[1499,0],[1500,150],[2000,200]]){const actual=runWorkflow({body:{amount}});invariant(hash(actual)===hash({status:200,body:{amount,discount,total:amount-discount}}),'E2204','Example workflow failed acceptance checks');}
      print({connected:true,exampleVerified:true,provider:provider.provider,model:provider.model});return;
    }
    await provider.complete('Respond with OK.','Connectivity test only. No project data.',{signal:generation.signal});
    print({connected:true,provider:provider.provider,model:provider.model});return;
  }
  if(cmd==='workspace'){
    const ws=new Workspace();const [action,file]=rest;
    if(action==='select'){invariant(file,'E2400','Workflow file required');print(await ws.select(file));return;}
    if(action==='index'){const index=await indexProject();print(index.stats);return;}
    if(action==='prompt-route'){
      invariant(opts.stdin,'E2400','Use workspace prompt-route --stdin');
      const prompt=await stdinText(400000,generation.signal);
      invariant(prompt.trim()&&prompt.length<=100000,'E2400','Supply a nonempty prompt up to 100000 characters');
      const state=await ws.read();
      print(promptRoute(prompt,state.target??defaultTarget(),await detectTechnologies(),{nativeFallback:opts['native-fallback']===true}));return;
    }
    if(action==='workflow-placement'){
      invariant(opts.stdin,'E2400','Use workspace workflow-placement --stdin');
      const prompt=await stdinText(400000,generation.signal);
      invariant(prompt.trim()&&prompt.length<=100000,'E2400','Supply a nonempty prompt up to 100000 characters');
      const index=await indexProject();generation.signal.throwIfAborted();
      print(await workflowPlacement(process.cwd(),retrieveProject(index,prompt)));return;
    }
    if(action==='workflow-create-preview'||action==='workflow-create-apply'){
      invariant(opts.stdin,'E2400','Supply the creation request as JSON on stdin');
      invariant(action!=='workflow-create-apply'||opts.yes,'E2403','Review the creation preview before applying with --yes');
      const request=JSON.parse(await stdinText(400000,generation.signal));
      invariant(typeof request?.prompt==='string'&&request.prompt.trim()&&request.prompt.length<=100000,'E2400','Supply a nonempty prompt up to 100000 characters');
      const index=await indexProject();generation.signal.throwIfAborted();
      const context=retrieveProject(index,request.prompt);
      print(await (action==='workflow-create-preview'?previewWorkflowCreation:applyWorkflowCreation)(ws,request,context,{signal:generation.signal}));return;
    }
    if(action==='evidence'){
      invariant(opts.stdin,'E2400','Use workspace evidence --stdin');
      const prompt=await stdinText(400000,generation.signal);
      invariant(prompt.trim()&&prompt.length<=100000,'E2400','Supply a nonempty prompt up to 100000 characters');
      const index=await indexProject();generation.signal.throwIfAborted();
      const evidence=retrieveProject(index,prompt);
      print({stats:index.stats,engine:evidence.engine,bytes:evidence.bytes,items:evidence.items});return;
    }
    if(action==='status'){print(await ws.status());return;}
    if(action==='target'){invariant(!opts.stdin||opts.yes,'E2403','Use --stdin --yes to save context settings');print(await ws.target(opts.stdin?JSON.parse(await stdinText(64000)):undefined,{file}));return;}
    if (action === 'cache-clear') {
      await modelCache({ ...process.env, A8N_MODEL_CACHE: 'clear' }, process.cwd())(null);
      print({ cleared: true });
      return;
    }
    if(action==='history'){print(await ws.history(file));return;}
    if(action==='profile'){print(await ws.profile({provider:opts.provider,model:opts.model,teamSize:Number(opts['team-size']??5),rounds:Number(opts.rounds??1)}));return;}
    throw new Error('Unknown workspace command');
  }
  if(cmd==='expression-preview'){
    invariant(opts.stdin,'E2400','Supply an expression preview request on stdin');
    const request=JSON.parse(await stdinText(300000,generation.signal));
    try{print({valid:true,...previewExpression(request)});}catch(error){if(!['E1200','E1201','E1000','E1101'].includes(error.code)&&!(error instanceof SyntaxError))throw error;print({valid:false,error:error instanceof SyntaxError?'Invalid expression literal':error.message});}return;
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
    const entries=await ws.history(selected.relative);
    const memory = promptHistory(entries, prompt, process.env.A8N_HISTORY_BYTES);
    requireSupportedIntent(prompt);
    reportGeneration('Refreshing local repository symbol index');
    const target=await ws.target(undefined,{includeIndex:false,prompts:[...entries,prompt]});
    reportGeneration('Output target: '+(target.effective.adapter??'core library')+' · '+(target.effective.language??'TypeScript default'));
    if (memory.omitted) console.error(`Using ${memory.history.length} prior requirements. ${memory.omitted} omitted from this request. Full history is available locally.`);
    await run(['generate',selected.absolute,'--provider',provider??'', '--model',model??'', '--context',process.cwd(),'--yes',...(opts.cache?['--cache',opts.cache]:[]),...(opts['base-url']?['--base-url',opts['base-url']]:[]),...(size>1?['--team','--team-size',String(size),'--rounds',String(rounds)]:[]),...(opts.fixtures?['--fixtures',opts.fixtures]:[]),...(opts['max-requests']?['--max-requests',opts['max-requests']]:[]),...(opts['max-concurrency']?['--max-concurrency',opts['max-concurrency']]:[])],prompt,{...memory,target});
    try{await ws.record(selected.relative,{prompt,workflowHash:hash(await readJson(selected.absolute)),provider,model,teamSize:size});}catch{reportGeneration('Workflow saved, but local prompt history could not be recorded. Check workspace permissions.');}return;
  }
  if(cmd==='integrate'){
    invariant(opts.stdin&&opts.yes,'E2403','Use --stdin --yes to submit integration requirements');
    const state=await new Workspace().read();
    const profile=state.profile??{};
    const prompt=await stdinText(400000,generation.signal);
    const provider=createProvider({provider:opts.provider??profile.provider??process.env.A8N_PROVIDER,model:opts.model??profile.model??process.env.A8N_MODEL,baseUrl:opts['base-url'],onProgress:reportGeneration});
    print(await planNative(provider,process.cwd(),prompt,{signal:generation.signal,onProgress:reportGeneration,expand:opts['expand-query']===true,target:state.target,requiredFramework:opts.framework,offerPersistence:true,allowPartial:opts.partial===true,tagGenerated:opts['tag-generated']===true}));return;
  }
  if(cmd==='integration'){
    if(rest[0]==='status'){print(await statusNative(process.cwd()));return;}
    invariant(opts.stdin,'E2400','Supply a JSON plan or revision on stdin');
    const data=JSON.parse(await stdinText(400000));
    if(rest[0]==='rollback'){invariant(opts.yes,'E2403','Review rollback before applying');print(await rollbackNative(process.cwd(),data.revision));return;}
    if(rest[0]==='discard'){print(await discardNative(process.cwd(),data.revision));return;}
    if(rest[0]==='update'){if(opts.yes){invariant(typeof data.revision==='string','E2403','A reviewed update revision is required');print(await updateNative(process.cwd(),data.plan,data.revision));}else{invariant(data.revision===undefined,'E2403','Use --yes to apply a reviewed revision');print(await updateNative(process.cwd(),data.plan));}return;}
    if(rest[0]==='source-graph'){print(await sourceGraphNative(process.cwd(),data.file));return;}
    if(rest[0]==='graph-preview'||rest[0]==='graph-update'){
      const {plan,diagnostics}=await graphToPlan(data,process.cwd());
      if(!plan||diagnostics.length){print({diagnostics,preview:null});return;}
      const preview=rest[0]==='graph-update'?await updateNative(process.cwd(),plan):await previewNative(process.cwd(),plan);
      print({diagnostics:preview.diagnostics??[],preview});return;
    }
    if(rest[0]==='bmi-source-preview'){print(await previewBmiSourceWiring(process.cwd(),data,{signal:generation.signal}));return;}
    if(rest[0]==='bmi-source-apply'){invariant(opts.yes,'E2403','Review the BMI source wiring before applying');print(await applyBmiSourceWiring(process.cwd(),data.plan,data.revision,{signal:generation.signal}));return;}
    if(rest[0]==='persistence-preview'){print(await previewPersistenceScaffold(process.cwd(),data,{signal:generation.signal}));return;}
    if(rest[0]==='persistence-apply'){invariant(opts.yes,'E2403','Review the persistence scaffold before applying');print(await applyPersistenceScaffold(process.cwd(),data.plan,data.revision,{signal:generation.signal}));return;}
    if(rest[0]==='preview'){print(await previewNative(process.cwd(),data));return;}
    if(rest[0]==='apply'){invariant(opts.yes,'E2403','Review the verified integration before applying');print(await applyNative(process.cwd(),data.plan,data.revision));return;}
    invariant(false,'E2400','Choose integration preview, persistence-preview, persistence-apply, bmi-source-preview, bmi-source-apply, graph-preview, graph-update, source-graph, apply, status, update, rollback or discard');
  }
  if (cmd === 'capabilities') { print(capabilities); return; }
  if (cmd === 'context') { print(await scanContext(rest[0] ?? process.cwd())); return; }
  if (cmd === 'start') {
    invariant(rest.length===0,'E2400','Run a8n start inside your project folder');
    const ws = new Workspace();
    const file = resolve('workflow.json');
    await withWorkflowLock(file, async () => {
      try { await writeJson(file, await readJson(examplePath), { exclusive: true }); }
      catch (e) { if (e.code==='EEXIST') invariant(false,'E2401','workflow.json already exists; select it with a8n workspace select workflow.json'); throw e; }
    });
    await indexProject();
    print(await ws.select(file));
    return;
  }
  if (cmd === 'init') { const f = resolve(rest[0] ?? 'workflow.json'); invariant(!await stat(f).catch(e => { if (e.code === 'ENOENT') return null; throw e; }), 'E2401', 'File already exists'); await mkdir(dirname(f),{recursive:true}); await withWorkflowLock(f,async()=>{invariant(!await optionalJson(f),'E2401','File already exists');await writeJson(f,await readJson(examplePath));}); print({ workflow: f }); return; }
  if(cmd==='execute'){invariant(rest[0]&&opts.stdin,'E2400','Use execute FILE --stdin');print(await executeLocal(rest[0],JSON.parse(await stdinText(256*1024)),{trace:opts.trace===true}));return;}
  if (cmd === 'n8n') {
    const [action, file] = rest;
    if (action === 'open') { invariant(file, 'E2400', 'Workflow file required'); const state = await getSyncState(file); invariant(state, 'E2402', 'Push or adopt first'); print(state.editor); return; }
    const bridge = new N8nBridge({ url: opts.url ?? process.env.N8N_URL, apiKey: process.env.N8N_API_KEY });
    if (action === 'list') { const page = await bridge.list(opts.cursor); invariant(Array.isArray(page.data),'E2101','Invalid workflow list');print({ workflows: page.data.map(w => ({ id: w.id, name: w.name, active: w.active, updatedAt: w.updatedAt, editor: bridge.editor(w.id) })), nextCursor: page.nextCursor ?? null }); return; }
    invariant(file, 'E2400', 'Workflow file required');
    const sync = new WorkflowSync(bridge, file);
    if(action==='executions'){print(await executionList(bridge,file,opts.cursor));return;}
    if(action==='execution'){print(await executionDetails(bridge,file,opts.id));return;}
    if(action==='trigger'){invariant(opts.yes&&opts.stdin,'E2403','Explicit remote trigger requires --stdin --yes');print(await triggerLinked(bridge,file,JSON.parse(await stdinText(256*1024))));return;}
    if(action==='stop'){invariant(opts.yes,'E2403','Explicit remote stop requires --yes');print(await stopExecution(bridge,file,opts.id));return;}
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
    requireSupportedIntent(prompt);
    const existing = await optionalJson(f);
    invariant(!existing || opts.yes, 'E2403', 'File exists; use --yes to approve replacement and provider submission');
    if (existing) analyse(existing);
    const cacheOptions = {
      env: opts.cache ? { ...process.env, A8N_MODEL_CACHE: opts.cache } : process.env,
      onCacheHit: () => reportGeneration('Reused a validated local provider response'),
      onProgress: message => reportGeneration(message),
    };
    const provider = createProvider({ ...cacheOptions, provider: opts.provider ?? process.env.A8N_PROVIDER, model: opts.model ?? process.env.A8N_MODEL, baseUrl: opts['base-url'] });
    const repository=opts.context?retrieveProject(await indexProject(opts.context),prompt):undefined;
    if(repository)reportGeneration('Retrieved '+repository.items.length+' relevant repository files ('+repository.engine+')');
    const explicit=sessionContext?{}:promptTargetIntent(prompt);
    const hasExplicit=explicit.adapter!==undefined||explicit.language!==undefined;
    const directWorkspace=new Workspace(opts.context??process.cwd());
    // Without --context, send only explicit output intent, not repository metadata.
    const directTarget=sessionContext?undefined:opts.context?(await directWorkspace.target(undefined,{includeIndex:false,prompts:[prompt]})).effective:hasExplicit?resolvePromptTarget(defaultTarget(),{technologies:[],language:null,moduleSystem:null},[prompt]):undefined;
    const input = { signal: generation.signal, prompt, example: await readJson(examplePath), existing, context: sessionContext ? {project:sessionContext.target?.effective,previousRequirements:sessionContext.history,repository} : opts.context ? {...directTarget,repository} : directTarget ? {project:directTarget} : undefined, systemPrompt: sessionContext?.target?.config.systemPrompt??'' };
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
      const report = await synthesizeTeam(provider, { ...input, providers, teamSize: Number(opts['team-size']??5), rounds: opts.rounds === undefined ? 1 : Number(opts.rounds), acceptanceFixtures: opts.fixtures ? await readJson(opts.fixtures) : undefined, maxRequests:opts['max-requests']===undefined?undefined:Number(opts['max-requests']), maxConcurrency:opts['max-concurrency']===undefined?undefined:Number(opts['max-concurrency']), onStage: s => reportGeneration(`${s.role}: ${s.state}`) });
      generation.signal.throwIfAborted();
      await writeJson(reportFile, report);
      invariant(report.passed, 'E2501', `Team review or acceptance failed. Candidate not installed. Review ${reportFile}`);
      workflow = report.workflow;
    } else workflow = await synthesize(provider, { ...input, onAttempt: i => reportGeneration(`Synthesis attempt ${i}/3`), onRejected: code => reportGeneration('Candidate rejected ('+code+'); checking remaining attempts') });
    reportGeneration('Validating candidate and checking workflow revision');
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
    if(!sessionContext&&hasExplicit){
      try{await directWorkspace.record(f,{prompt,workflowHash:hash(await readJson(f)),provider:provider.provider,model:provider.model,teamSize:opts.team?Number(opts['team-size']??5):1});}
      catch{reportGeneration('Workflow saved, but explicit output intent could not be recorded locally. Use --framework when building.');}
    }
    print({ workflow: f, nodes: workflow.nodes.length, verified: false, ...(opts.team ? { teamReport: `${f}.team-report.json`, nativeAcceptance: true } : {}) }); return;
  }
  if (cmd === 'inspect') { print(inspectDraft(await readJson(f))); return; }
  if (cmd === 'check') { const ir = analyse(await readJson(f)); if (human) summary('Compatible', ir.name + ' · POST /' + ir.graph.path);
    else print({ compilable: true, name: ir.name, route: ir.graph.path }); return; }
  if (cmd === 'build') {
    let framework=opts.framework;
    if(framework==='none')framework=undefined;
    else if(framework==='auto'||framework===undefined){
      const ws=new Workspace();
      if(framework==='auto')framework=(await ws.target(undefined,{includeIndex:false,file:f})).effective.adapter??undefined;
      else{
        const entries=await ws.history(f).catch(e=>{if(e.code==='E2800')return [];throw e;});
        if(entries.length){
          const target=(await ws.target(undefined,{includeIndex:false,prompts:entries})).effective;
          if(target.requestedAdapter!==undefined)framework=target.adapter??undefined;
        }
      }
    }
    const build = await buildFile(f, opts.out ?? join(dirname(f), 'generated'), { functionName: opts['function-name'], contract: opts.contract ? await readJson(opts.contract) : undefined, preset: opts.preset ?? 'library', framework, format:opts.format??'none', diff:opts.diff });
    if (opts.diff) process.stdout.write(build.patch);
    else if (human) summary('Built', Object.keys(build.manifest.artifacts).length + ' artifacts → ' + build.output);
    else print(build);
    return;
  }
  if (cmd === 'verify') { invariant(opts.fixtures, 'E2400', '--fixtures required'); invariant(!opts['reference-url'] || opts.yes, 'E2403', 'Live reference execution requires --yes and a dedicated sandbox endpoint'); const report = await verifyFile(f, opts.fixtures, { referenceUrl: opts['reference-url'] });
    if (human) {
      const failed = report.results.filter(row => !row.passed);
      summary(report.passed ? 'Verified' : 'Failed', (report.results.length - failed.length) + '/' + report.results.length + ' fixtures passed · ' + report.mode, report.passed);
      for (const row of failed) console.log('  ' + terminalText(row.name) + (row.error ? ' · ' + terminalText(row.error) : ' · result differs from expectation'));
    } else print(report);
    if (!report.passed) process.exitCode = 1; return; }
  throw new Error(`Unknown command: ${cmd}`);
}
const cancellable = ['prompt','generate','provider-test','integrate'].includes(process.argv[2]);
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
  printError(e, process.argv.includes('--json') || !process.stdout.isTTY);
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
