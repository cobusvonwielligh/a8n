import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const script = await readFile(new URL('../scripts/frontend-browser-proof.py', import.meta.url), 'utf8');

test('frontend browser proof opens all-technologies only when needed', () => {
  assert.match(
    script,
    /if all_technologies\.get_attribute\("open"\) is None:\r?\n\s+all_technologies_summary\.click\(\)/m,
  );
});

test('frontend browser proof waits for target technology button actionability', () => {
  assert.match(script, /target_button = technology_button\(catalog, label\)/);
  assert.match(script, /expect\(target_button\)\.to_have_count\(1\)/);
  assert.match(script, /expect\(target_button\)\.to_be_visible\(timeout=30000\)/);
  assert.match(script, /expect\(target_button\)\.to_be_enabled\(\)/);
});

test('frontend browser proof closes all-technologies only when still open', () => {
  assert.match(
    script,
    /if all_technologies\.get_attribute\("open"\) is not None:\r?\n\s+all_technologies_summary\.click\(\)/m,
  );
});

test('frontend browser proof no longer uses unguarded summary-toggle click chain', () => {
  assert.doesNotMatch(
    script,
    /sidebar\.locator\("#all-technologies > summary"\)\.click\(\)\n\s+catalog\.get_by_role\("button", name=label, exact=True\)\.click\(\)\n\s+sidebar\.locator\("#all-technologies > summary"\)\.click\(\)/m,
  );
});
