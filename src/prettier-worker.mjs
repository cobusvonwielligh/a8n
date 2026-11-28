import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
const chunks=[];for await(const chunk of process.stdin)chunks.push(chunk);
const {local,out,files}=JSON.parse(Buffer.concat(chunks).toString('utf8'));
const imported=await import(pathToFileURL(local).href),prettier=imported.default??imported;
const formatted={};
for(const [name,code] of Object.entries(files)){
 const filepath=join(out,name);
 const config=await prettier.resolveConfig(filepath,{editorconfig:true})??{};
 formatted[name]=await prettier.format(code,{...config,filepath});
}
process.stdout.write(JSON.stringify({version:prettier.version,files:formatted}));
