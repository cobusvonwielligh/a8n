// Stage a self-contained extension folder without downloading dependencies.
import { cp, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { basename, join } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const out = join(root, 'dist', 'vscode');
await rm(out,{recursive:true,force:true});
await mkdir(join(out,'engine'),{recursive:true});
for(const name of ['package.json','extension.cjs','setup.cjs','cli-environment.cjs','integration-review.cjs','native-canvas.cjs','sidebar.cjs','studio-ui.cjs','preview.cjs','canvas.cjs','icon.svg','marketplace-icon.png','README.md','LICENSE','CHANGELOG.md'])await cp(join(root,'extensions','vscode',name),join(out,name));
for (const name of ['src', 'bin', 'examples', 'package.json']) {
  await cp(join(root, name), join(out, 'engine', name), {
    recursive: true,
    filter: source => basename(source) !== 'generated',
  });
}
await cp(join(root,'node_modules','typescript'),join(out,'engine','node_modules','typescript'),{recursive:true});
console.log(`Extension staged at ${out}. Run @vscode/vsce there to package the VSIX.`);
