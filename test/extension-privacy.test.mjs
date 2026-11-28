import test from 'node:test';
import assert from 'node:assert/strict';
import privacy from '../extensions/vscode/cli-environment.cjs';

test('n8n keys follow both workspace and instance, with paired environment fallback', async () => {
  const a = 'https://a.example', b = 'https://b.example';
  const secrets = new Map([[privacy.secretName('/one', a), 'key-a'], ['n8nKey', 'legacy']]);
  const env = { N8N_URL: b, N8N_API_KEY: 'key-b' };
  const select = (cmd, root, url) => privacy.cliEnvironment(cmd, root, url, secrets, env);
  assert.equal((await select('n8n', '/one', a + '/')).N8N_API_KEY, 'key-a');
  assert.equal((await select('n8n', '/two', a)).N8N_API_KEY, undefined);
  assert.equal((await select('n8n', '/two', b)).N8N_API_KEY, 'key-b');
  assert.equal((await select('editor', '/one', a)).N8N_API_KEY, undefined);
});
test('command diagnostics contain a code without workflow or request values', () => {
  assert.equal(privacy.commandFailure('editor', '{"error":"E2810","message":"private node value"}'), 'A8N editor failed (E2810).');
});
