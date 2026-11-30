import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Approved v0.4.3 artwork (release commit be52eac8ae3fddd403de6b62fb0bae28cd06b156).
// Changing these expectations requires explicit owner approval; do not refresh on failure.
const approved = {
  'extensions/vscode/marketplace-icon.png': 'e2fd14af6c6e02bd361240545d25fce83209b491',
  'extensions/vscode/icon.svg': '03a7031a3b242a55c69fbe31533f1b65bcca0cff',
  'docs/assets/marketplace-icon.svg': '7868e7e54714c7a93b73173eba9f652b29c9574c',
};
const read = path => readFileSync(new URL('../' + path, import.meta.url));
function gitBlobHash(bytes) {
  return createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
}

for (const [path, expected] of Object.entries(approved)) {
  test('approved brand asset remains unchanged: ' + path, () => {
    assert.equal(gitBlobHash(read(path)), expected, 'Approved logo changed; obtain owner approval before replacing artwork.');
  });
}

test('extension manifest retains approved Marketplace and activity-bar icon references', () => {
  const manifest = JSON.parse(read('extensions/vscode/package.json').toString('utf8'));
  assert.equal(manifest.icon, 'marketplace-icon.png');
  const containers = manifest.contributes.viewsContainers.activitybar.filter(container => container.id === 'a8nexus');
  assert.equal(containers.length, 1);
  assert.equal(containers[0].icon, 'icon.svg');
});

test('repository and Marketplace-facing READMEs retain approved artwork references', () => {
  assert.match(read('README.md').toString('utf8'), /<img\b[^>]*\bsrc=["']extensions\/vscode\/marketplace-icon\.png["']/i);
  assert.match(read('extensions/vscode/README.md').toString('utf8'), /<img\b[^>]*\bsrc=["']marketplace-icon\.png["']/i);
});
