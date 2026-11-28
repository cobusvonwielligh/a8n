import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const cli = 'bin/a8nexus.mjs', workflow = 'examples/discount/workflow.json', fixtures = 'examples/discount/fixtures.json';
const quote = text => "'" + text.replaceAll("'", "'\\''") + "'";
const pipe = (...args) => spawnSync(process.execPath, [cli, ...args], {cwd, encoding:'utf8'});

test('piped results and errors retain their JSON shape, and help groups commands', () => {
  assert.equal(JSON.parse(pipe('check',workflow).stdout).compilable,true);
  assert.equal(JSON.parse(pipe('verify',workflow,'--fixtures',fixtures).stdout).passed,true);
  assert.equal(JSON.parse(pipe('verify',workflow).stderr).error,'E2400');
  const help = pipe('--help').stdout;
  for (const heading of ['Create and revise','Inspect and deliver','Workspace and editor','n8n sandbox']) assert.ok(help.includes(heading));
});

test('native terminal summaries, JSON override, NO_COLOR and shell prompt use a real Linux PTY', {skip:process.platform!=='linux'}, async t => {
  const output = await mkdtemp(join(tmpdir(),'a8n-tty-'));
  t.after(() => rm(output,{recursive:true,force:true}));
  function tty(args, {color=false,input=''} = {}) {
    const env = {...process.env,TERM:'xterm-256color'};
    if(color) delete env.NO_COLOR;
    else env.NO_COLOR='1';
    const cmd = [process.execPath,cli,...args].map(quote).join(' ');
    const result = spawnSync('script',['-q','-e','-c',cmd,'/dev/null'], {cwd,env,input,encoding:'utf8',timeout:10000});
    if(result.error) throw result.error;
    return {status:result.status, text:result.stdout.replaceAll('\r','')};
  }
  const checked=tty(['check',workflow]);
  assert.equal(checked.status,0);
  assert.match(checked.text,/^Compatible  .*POST \/a8nexus-discount/);
  assert.doesNotMatch(checked.text,/\x1b/);
  assert.match(tty(['check',workflow],{color:true}).text,/\x1b\[/);
  assert.equal(JSON.parse(tty(['check',workflow,'--json'],{color:true}).text).compilable,true);
  assert.match(tty(['build',workflow,'--out',output]).text,/^Built  2 artifacts/);
  assert.match(tty(['verify',workflow,'--fixtures',fixtures]).text,/^Verified  5\/5 fixtures passed/);
  const failure=tty(['verify',workflow]);
  assert.equal(failure.status,1);
  assert.match(failure.text,/^Error E2400  --fixtures required/);
  assert.match(tty(['shell'],{input:'exit\n'}).text,/a8n ›/);
});
