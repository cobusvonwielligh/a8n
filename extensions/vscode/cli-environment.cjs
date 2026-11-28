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
  if (command !== 'n8n') return env;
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
    E2401: 'The file already exists. Select it instead of overwriting it.',
    E2200: 'Check provider, model and API key configuration.',
    E2821: 'Choose a supported framework adapter or a new output directory.',
    E2201: 'The provider returned no usable text. Check the selected model.',
    E2202: 'The model could not produce a supported graph. Try a single POST webhook with scalar mappings and JSON responses, or select another model.',
    E2500: 'AI role returned an invalid plan, review or fixture format. Try single-role mode or a different model.',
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
  const code = diagnostic?.error;
  let hint = code && Object.hasOwn(hints, code) ? hints[code] : '';
  if (code === 'E2000') {
    const status = diagnostic.details?.status;
    hint = status === 401 || status === 403 ? 'Check API credentials and permissions.'
      : status === 429 ? 'Rate limit or quota reached. Try again later.'
      : status === 404 ? 'Check the endpoint, model or resource.'
      : Number.isInteger(status) && status >= 500 && status <= 599 ? 'Remote service unavailable. Check service status.'
      : 'Check remote service and request configuration.';
  }
  const safeCommand = typeof command === 'string' && /^[a-z-]{1,32}$/.test(command) ? command : 'command';
  const message = 'A8N ' + safeCommand + ' failed' + (code ? ' (' + code + ')' : '') + '. ' +
    (exitSignal ? 'The CLI process stopped unexpectedly. Check the local runtime.' : hint || 'Check the A8N configuration and try again.');
  return { code, message };
}
function commandFailure(command, stderr) {
  return commandDiagnostic(command, stderr).message;
}
module.exports = { secretName, cliEnvironment, commandFailure, commandDiagnostic };
