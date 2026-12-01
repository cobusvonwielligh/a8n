const { createHash } = require('node:crypto');

function canonicalUrl(value) {
  return value ? new URL(value).href.replace(/\/$/, '') : undefined;
}

function secretName(workspace, url) {
  return 'n8n.' + createHash('sha256').update(JSON.stringify([workspace, canonicalUrl(url)])).digest('hex');
}

async function cliEnvironment(command, workspace, configuredUrl, secrets, inherited, extra) {
  const env = { ...inherited, ...extra };
  delete env.N8N_API_KEY;
  delete env.A8N_N8N_TEST_KEY;
  if (command !== 'n8n') return env;
  if(typeof extra?.A8N_N8N_TEST_KEY==='string'&&extra.A8N_N8N_TEST_KEY){env.N8N_API_KEY=extra.A8N_N8N_TEST_KEY;return env;}
  const url = canonicalUrl(configuredUrl || inherited.N8N_URL);
  if (!url) return env;
  env.N8N_URL = url;
  const stored = await secrets.get(secretName(workspace, url));
  const key = stored || (url === canonicalUrl(inherited.N8N_URL) && inherited.N8N_API_KEY);
  if (key) env.N8N_API_KEY = key;
  return env;
}

// Only allowlisted codes and numeric status cross the process boundary.
function commandDiagnostic(command, stderr, exitSignal) {
  const hints = {
    E2001: 'Check the configured endpoint URL.',
    E2002: 'Check connectivity, endpoint and TLS configuration.',
    E2003: 'The service did not return valid JSON. Check the endpoint.',
    E2004: 'The request timed out. Check connectivity or increase A8N: Model Timeout Seconds in VS Code Settings.',
    E2100: 'Configure the n8n API key.',
    E2103: 'Remote workflow changed. Review sync status before pushing again.',
    E2300: 'Generated output conflicts with an earlier build or existing files. Keep those files and generate in a new folder.',
    E2600: 'An earlier build has a context adapter. Supply its contract or generate in a new folder.',
    E2400: 'Check the prompt input and selected workflow.',
    E2402: 'This workflow is local only. Push or adopt it before opening the full n8n editor. AI generation and compilation do not require n8n.',
    E2403: 'The operation requires confirmation before sending data or changing files.',
    E2801: 'The local workspace profile or history is invalid. Review .a8n/workspace.json; do not delete workflow files.',
    E2941: 'Integration verification failed. Review the current plan and project type errors.',
    E2943: 'Integration revision changed or no longer exists. Inspect status and regenerate the preview.',
    E2944: 'Native integration binding could not be verified. Review the selected service methods and argument types.',
    E2945: 'Integration path or backup failed containment validation.',
    E2946: 'Integration update conflicts with user edits. Resolve conflicts before applying.',
    E2947: 'Rollback refused because an applied file or backup changed. Your current edits were not intentionally overwritten.',
    E2940: 'Native integration could not be verified. Ensure exported input types and typed API/store methods exist in the workspace, then inspect prompt context evidence and TypeScript errors. No existing files were overwritten.',
    E2930: 'Project index unavailable. Check workspace access and local Git/TypeScript installation.',
    E2931: 'This action requires native application integration. Standalone generation cannot execute external actions or substitute a payload for delivery. No workflow was replaced.',
    E2920: 'Enter a valid JSON object up to 256 KiB.',
    E2921: 'Input did not match the compiled workflow contract.',
    E2922: 'Select a running or waiting execution belonging to this workflow. Refresh history to confirm its current status.',
    E2923: 'Publish a reviewed, synced workflow with one static unauthenticated POST webhook in your dedicated n8n sandbox.',
    E2924: 'Webhook request or response interrupted. A remote run may still exist; refresh execution history before retrying.',
    E2910: 'Project-local Prettier failed. Check the local configuration or disable A8N: Format With Project Prettier, then retry. Existing output was not replaced.',
    E2900: 'Unexpected local engine error. Check the last activity stage and report this code.',
    E2901: 'A required local file or directory was not found. Check the selected workflow and workspace.',
    E2902: 'Local access denied. Check workspace permissions and whether another application has locked a file.',
    E2903: 'A local file is busy or already exists. Close conflicting operations and retry.',
    E2904: 'Insufficient disk space. Free space before retrying.',
    E2905: 'A local JSON file could not be parsed. Check workflow and A8N workspace settings.',
    E2401: 'The file already exists. Select it instead of overwriting it.',
    E2200: 'Check provider, model and API key configuration.',
    E2821: 'Choose a supported framework adapter or a new output directory.',
    E2201: 'The provider returned no usable text. Check the selected model.',
    E2203: 'The model reached its output limit. If automatic recovery could not complete the plan, choose a model with a larger output capacity. Your prompt is retained.',
    E2204: 'The model connected but could not pass the bundled example acceptance checks. Try another model or single-role generation.',
    E2202: 'The model could not produce a supported graph. Try a single POST webhook with scalar mappings and JSON responses, or select another model.',
    E2500: 'AI role returned an invalid plan, review or fixture format. Try single-role mode or a different model.',
    E2948: 'Source edits cannot be represented by the native graph. Keep the source and revise the tracked plan explicitly.',
    E2502: 'AI request or concurrency budget exceeded. Review the budget before retrying.',
    E2501: 'The candidate failed team review or acceptance. Your existing workflow was not replaced.',
    E2800: 'Open a trusted local workspace and create or select a workflow JSON.',
    E2802: 'Workspace state is locked. Finish the other A8N operation before retrying.',
    E2820: 'Check the selected technologies, context mode and system prompt length.',
    E2810: 'Check node parameters, coordinates and connection settings.',
    E2811: 'Workflow changed on disk. Refresh the canvas before editing again.'
  };
  let diagnostic;
  // Progress messages can precede the final JSON error; never display raw stderr.
  const lines = typeof stderr === 'string' ? stderr.trimEnd().split('\n') : [];
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].trimStart().startsWith('{')) continue;
    try {
      const value = JSON.parse(lines.slice(i).join('\n'));
      if (typeof value?.error === 'string' && /^E\d{4}$/.test(value.error)) diagnostic = value;
      break;
    } catch {}
  }
  const code = diagnostic?.error??(!exitSignal?'E2900':undefined);
  let hint = code && Object.hasOwn(hints, code) ? hints[code] : '';
  if (code === 'E2000') {
    const status = diagnostic.details?.status;
    hint = status === 401 || status === 403 ? (command==='n8n'?'Check the n8n API key and permissions. Connect again, then Test saved.':'Check API credentials and permissions. Open AI provider setup to replace the key, then Test.')
      : status === 429 ? 'Rate limit or quota reached. Try again later.'
      : status === 404 ? 'Model or endpoint not found. Select an exact model ID available to your API account, then Test.'
      : Number.isInteger(status) && status >= 500 && status <= 599 ? 'Remote service unavailable. Check service status.'
      : 'Check remote service and request configuration.';
  }
  const recoveryReasons = {
    'output-not-file':'An output path is not a regular file.',
    'output-changed':'Output changed while generation was running.',
    'previous-http':'The existing output includes an HTTP server.',
    'previous-context':'The existing output includes a context adapter.',
    'previous-framework':'The existing output includes a framework adapter.',
    'manifest-conflict':'The existing manifest is not a recognised generated build.',
    'artifact-conflict':'An existing output file was modified or is not managed by A8N.'
  };
  const reason=diagnostic?.details?.reason;
  if(code==='E2940'&&reason==='missing-native-contracts')hint='No verified plan can satisfy this request with the available application services. A8N cannot create a missing database/API on this route; unsupported scheduling or source wiring may also require a different integration. Inspect prompt context evidence. No project files changed.';
  if(code==='E2940'&&reason==='browser-monitor-contract-missing')hint='The five-minute BMI monitor needs the supported React BMI application source revision. The current source differs or is not indexed. No project files changed.';
  if(code==='E2940'&&reason==='native-framework-missing')hint='The requested framework was not detected in the workspace. Open the correct project or choose an installed framework.';
  if(code==='E2940'&&reason==='native-typescript-required')hint='Native integration requires existing exported API/store contracts. JavaScript may use existing exported objects, classes or JSDoc contracts; TypeScript may use exported declarations.';
  const targetHints={'ambiguous-framework':'Specify one output framework in the prompt.', 'ambiguous-language':'Specify JavaScript or TypeScript, not both.', 'unsupported-component':'JSX and TSX component output is not supported. Request a React hook in JavaScript or TypeScript.', 'unsupported-framework':'This framework has no standalone adapter. Choose a supported framework or use project-native integration.'};
  if(['E2820','E2821'].includes(code)&&typeof reason==='string'&&Object.hasOwn(targetHints,reason))hint=targetHints[reason];
  const recoverable=command==='build'&&['E2300','E2600','E2821'].includes(code)&&typeof reason==='string'&&Object.hasOwn(recoveryReasons,reason);
  if(recoverable)hint=recoveryReasons[reason]+' Generate in a new folder to preserve existing files.';
  const role = diagnostic?.details?.role;
  if(code==='E2500'&&typeof role==='string'&&/^(architect|test-designer|workflow-author|workflow-reviewer|integration-reviewer|security-reviewer|boundary-reviewer|contract-reviewer|maintainability-reviewer|release-reviewer)$/.test(role))hint='Role '+role+' returned invalid structured output twice. Try single-role mode or another model.';
  const safeCommand = typeof command === 'string' && /^[a-z-]{1,32}$/.test(command) ? command : 'command';
  const message = 'A8N ' + safeCommand + ' failed' + (code ? ' (' + code + ')' : '') + '. ' +
    (exitSignal ? 'The CLI process stopped unexpectedly. Check the local runtime.' : hint || 'Check the A8N configuration and try again.');
  return { code, message, ...(recoverable?{recovery:'new-output'}:{}) };
}
function commandFailure(command, stderr) {
  return commandDiagnostic(command, stderr).message;
}
// A standalone refusal is recoverable exactly once, not a license to bypass
// validation. Native errors propagate unchanged and never trigger another retry.
async function generateWithRecovery({generate,recover,isCancelled=()=>false}) {
  try { return {kind:'workflow',completed:await generate()}; }
  catch(error) {
    if(error?.code!=='E2931')throw error;
    if(isCancelled())return {kind:'cancelled'};
    await recover();
    return {kind:'native'};
  }
}
module.exports = { secretName, cliEnvironment, commandFailure, commandDiagnostic, generateWithRecovery };
