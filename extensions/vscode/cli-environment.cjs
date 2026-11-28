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

function commandFailure(command, stderr) {
  const code = stderr.match(/"error"\s*:\s*"(E\d{4})"/)?.[1];
  return 'A8N ' + command + ' failed' + (code ? ' (' + code + ')' : '') + '.';
}
module.exports = { secretName, cliEnvironment, commandFailure };
