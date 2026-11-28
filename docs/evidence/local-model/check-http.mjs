// Run against the independent fixture file and the compiled standalone HTTP target.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

if (!process.argv[2]) throw new Error('Pass the generated server.mjs path');
const { createWorkflowServer } = await import(pathToFileURL(resolve(process.argv[2])));
const fixtures = JSON.parse(await readFile(new URL('./fixtures.json', import.meta.url), 'utf8'));
const server = createWorkflowServer();
server.listen(0, '127.0.0.1');
try {
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/triple`;
  for (const fixture of fixtures) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(fixture.body),
      signal: AbortSignal.timeout(5000)
    });
    assert.deepEqual({ status: response.status, body: await response.json() }, fixture.expected, fixture.name);
    console.log(`PASS POST /triple: ${fixture.name}`);
  }
} finally {
  await new Promise((done, reject) => server.close(error => error ? reject(error) : done()));
}
