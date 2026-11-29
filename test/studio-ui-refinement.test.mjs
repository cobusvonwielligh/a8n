import test from 'node:test';
import assert from 'node:assert/strict';
import studioUi from '../extensions/vscode/studio-ui.cjs';

test('shared focus-visible styling includes keyboard-focusable links', () => {
  const rule = studioUi.themeCss.match(/([^{}]*:focus-visible[^{}]*)\{([^{}]*)\}/);
  assert.ok(rule, 'shared theme should define a visible focus treatment');

  const [, selectors, declarations] = rule;
  assert.match(selectors, /button:focus-visible/);
  assert.match(selectors, /a\[href\]:focus-visible/);
  assert.match(selectors, /\[tabindex\]:focus-visible/);
  assert.match(declarations, /outline:2px solid var\(--vscode-focusBorder\)/);
  assert.match(declarations, /outline-offset:2px/);
});

test('shared form controls can shrink to narrow panel widths', () => {
  const rule = studioUi.themeCss.match(/button,select,textarea,input\s*\{([^{}]*)\}/);
  assert.ok(rule, 'shared theme should define control sizing');
  assert.match(rule[1], /min-width:0/);
  assert.match(rule[1], /max-width:100%/);
  assert.match(rule[1], /font:inherit/);
});

test('shared headings use the VS Code font and wrap cleanly in narrow panels', () => {
  const rule = studioUi.themeCss.match(/:where\(h1,h2,h3\)\s*\{([^{}]*)\}/);
  assert.ok(rule, 'shared theme should define heading typography');
  assert.match(rule[1], /font-family:var\(--a8n-font\)/);
  assert.match(rule[1], /text-wrap:balance/);
  assert.match(rule[1], /overflow-wrap:anywhere/);
});

test('shared copy elements keep readable line-height and safe wrapping', () => {
  const rule = studioUi.themeCss.match(/:where\(p,label,summary,li\)\s*\{([^{}]*)\}/);
  assert.ok(rule, 'shared theme should define copy readability defaults');
  assert.match(rule[1], /line-height:var\(--a8n-line\)/);
  assert.match(rule[1], /overflow-wrap:anywhere/);
});

test('buttons, selects and inputs use a consistent control height', () => {
  const rule = studioUi.themeCss.match(/button,select,input\s*\{([^{}]*)\}/);
  assert.ok(rule, 'shared theme should define control height rhythm');
  assert.match(rule[1], /min-height:var\(--a8n-control\)/);
});

test('button feedback is subtle and disabled when reduced motion is requested', () => {
  assert.match(studioUi.themeCss, /button\s*\{[^{}]*transition:background-color 120ms ease/);
  assert.match(studioUi.themeCss, /button:hover:not\(:disabled\)\s*\{[^{}]*background:var\(--a8n-hover\)/);
  assert.match(studioUi.themeCss, /button:hover:not\(:disabled\)\s*\{[^{}]*border-color:color-mix/);
  assert.match(studioUi.themeCss, /button:active:not\(:disabled\)\s*\{[^{}]*transform:translateY\(1px\)/);
  const reducedMotion = studioUi.themeCss.slice(studioUi.themeCss.indexOf('@media(prefers-reduced-motion:reduce)'));
  assert.match(reducedMotion, /button:active:not\(:disabled\)\s*\{[^{}]*transform:none!important/);
});
