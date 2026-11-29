import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, rm, readFile, writeFile, access, chmod, symlink, unlink, rename, readdir, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { previewNative, applyNative, rollbackNative, discardNative, planNative } from '../src/native-integration.mjs';
import { createProject, projectDiagnostics } from '../src/native-check.mjs';

const FIXTURE=join(dirname(fileURLToPath(import.meta.url)),'..','fixtures','native-nest');
const sha=t=>createHash('sha256').update(t).digest('hex');
async function project(t){
 const root=await mkdtemp(join(tmpdir(),'a8n-nest-'));t.after(()=>rm(root,{recursive:true,force:true}));
 await cp(FIXTURE,root,{recursive:true});execFileSync('git',['init','-q',root]);return root;
}
const MODULE_BEFORE=`import { Module } from '@nestjs/common';
import { PrismaModule } from "../prisma/prisma.module";
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service'

/**
 * Orders feature module.
 * Keep provider lists ordered by hand; reviewers check this file.
 */
@Module({
  imports: [ PrismaModule ],   // persistence
  controllers: [OrdersController],
  providers: [
    OrdersService, // core domain service
  ],
    exports: [OrdersService]
})
export class OrdersModule {}
`;
const plan=()=>({version:2,target:'nestjs-provider',name:'OrderWorkflow',file:'src/orders/order.workflow.ts',
 input:{file:'src/orders/dto/create-order.dto.ts',symbol:'CreateOrderDto'},output:{file:'src/orders/order.entity.ts',symbol:'Order'},
 services:[{name:'orders',file:'src/orders/orders.service.ts',symbol:'OrdersService'},{name:'payments',file:'src/payments/payments.service.ts',symbol:'PaymentsService'}],
 steps:[{id:'validated',service:'orders',method:'validate',args:[{ref:'input',path:[]}]},
  {id:'priced',service:'orders',method:'applyDiscount',args:[{ref:'validated',path:[]},{ref:'input',path:['couponCode']}]},
  {id:'payment',service:'payments',method:'charge',args:[{ref:'priced',path:['total']},{ref:'input',path:['currency']},{ref:'input',path:['customerId']}]},
  {id:'completed',service:'orders',method:'complete',args:[{ref:'priced',path:[]},{ref:'payment',path:[]}]}],
 returns:{ref:'completed',path:[]},module:{file:'src/orders/orders.module.ts',symbol:'OrdersModule',exports:true}});

const WORKFLOW=`import { Injectable } from '@nestjs/common';
import { PaymentsService } from '../payments/payments.service';
import type { CreateOrderDto } from './dto/create-order.dto';
import type { Order } from './order.entity';
import { OrdersService } from './orders.service';

@Injectable()
export class OrderWorkflow {
  constructor(
    private readonly orders: OrdersService,
    private readonly payments: PaymentsService,
  ) {}

  async execute(input: CreateOrderDto): Promise<Order> {
    const validated = await this.orders.validate(input);
    const priced = await this.orders.applyDiscount(validated, input.couponCode);
    const payment = await this.payments.charge(
      priced.total,
      input.currency,
      input.customerId,
    );
    const completed = await this.orders.complete(priced, payment);
    return completed;
  }
}
`;
const MODULE_AFTER=`import { Module } from '@nestjs/common';
import { PrismaModule } from "../prisma/prisma.module";
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service'
import { PaymentsModule } from '../payments/payments.module'
import { OrderWorkflow } from './order.workflow'

/**
 * Orders feature module.
 * Keep provider lists ordered by hand; reviewers check this file.
 */
@Module({
  imports: [ PrismaModule, PaymentsModule ],   // persistence
  controllers: [OrdersController],
  providers: [
    OrdersService, // core domain service
    OrderWorkflow,
  ],
    exports: [OrdersService, OrderWorkflow]
})
export class OrdersModule {}
`;
const MODULE_DIFF=`--- a/src/orders/orders.module.ts
+++ b/src/orders/orders.module.ts
@@ -2,17 +2,20 @@
 import { PrismaModule } from "../prisma/prisma.module";
 import { OrdersController } from './orders.controller';
 import { OrdersService } from './orders.service'
+import { PaymentsModule } from '../payments/payments.module'
+import { OrderWorkflow } from './order.workflow'
${' '}
 /**
  * Orders feature module.
  * Keep provider lists ordered by hand; reviewers check this file.
  */
 @Module({
-  imports: [ PrismaModule ],   // persistence
+  imports: [ PrismaModule, PaymentsModule ],   // persistence
   controllers: [OrdersController],
   providers: [
     OrdersService, // core domain service
+    OrderWorkflow,
   ],
-    exports: [OrdersService]
+    exports: [OrdersService, OrderWorkflow]
 })
 export class OrdersModule {}
`;

test('NestJS plan produces provider class, minimal module edit and spec that typecheck together',async t=>{
 const root=await project(t);assert.equal(await readFile(join(root,'src/orders/orders.module.ts'),'utf8'),MODULE_BEFORE);
 const p=await previewNative(root,plan());
 assert.deepEqual(p.diagnostics,[]);assert.equal(p.verification.passed,true,JSON.stringify(p.verification));
 assert.deepEqual(p.files.map(f=>[f.path,f.status,f.role]),[['src/orders/order.workflow.ts','new','workflow'],['src/orders/orders.module.ts','modified','module'],['src/orders/order.workflow.spec.ts','new','spec']]);
 assert.equal(p.code,WORKFLOW);assert.equal(p.files[0].after,WORKFLOW);
 assert.equal(p.files[1].before,MODULE_BEFORE);assert.equal(p.files[1].after,MODULE_AFTER);assert.equal(p.files[1].diff,MODULE_DIFF);
 assert.deepEqual(p.files[1].hash,{before:sha(MODULE_BEFORE),after:sha(MODULE_AFTER)});
 assert.deepEqual(p.review.map(r=>[r.code,r.symbol,r.file]),[['MODULE_IMPORT_ADDED','PaymentsModule','src/payments/payments.module.ts']]);
 assert.equal(p.files[0].diff,'--- /dev/null\n+++ b/src/orders/order.workflow.ts\n@@ -0,0 +1,25 @@\n'+WORKFLOW.trimEnd().split('\n').map(l=>'+'+l).join('\n')+'\n');
 const spec=p.files[2];assert.equal(spec.runner,'jest');
 for(const line of ["import { Test } from '@nestjs/testing';","        { provide: OrdersService, useValue: orders },","        { provide: PaymentsService, useValue: payments },","      validate: jest.fn().mockResolvedValueOnce(validated),","    await expect(subject.execute(input)).resolves.toBe(completed);","    expect(orders.complete).toHaveBeenNthCalledWith(1, priced, payment);","      payments.charge.mock.invocationCallOrder[0],"])assert.ok(spec.after.split('\n').includes(line),line);
 await assert.rejects(access(join(root,'src/orders/order.workflow.ts')),{code:'ENOENT'});
 assert.equal(await readFile(join(root,'src/orders/orders.module.ts'),'utf8'),MODULE_BEFORE,'preview never writes');
});

test('apply writes exactly the reviewed files with a backup, typechecks, and rollback restores bytes',async t=>{
 const root=await project(t),p=await previewNative(root,plan());
 const applied=await applyNative(root,plan(),p.revision);
 assert.equal(applied.file,'src/orders/order.workflow.ts');assert.equal(applied.verification.passed,true);assert.equal(applied.backup,'.a8n/backups/'+p.revision);
 for(const f of p.files)assert.equal(await readFile(join(root,f.path),'utf8'),f.after);
 assert.equal(await readFile(join(root,'.a8n/backups',p.revision,'files/src/orders/orders.module.ts'),'utf8'),MODULE_BEFORE);
 const manifest=JSON.parse(await readFile(join(root,'.a8n/backups',p.revision,'manifest.json'),'utf8'));
 assert.equal(manifest.state,'applied');assert.deepEqual(manifest.files.map(f=>[f.path,f.status,f.before,f.after]),[['src/orders/order.workflow.ts','new',null,sha(WORKFLOW)],['src/orders/orders.module.ts','modified',sha(MODULE_BEFORE),sha(MODULE_AFTER)],['src/orders/order.workflow.spec.ts','new',null,sha(p.files[2].after)]]);
 assert.equal(projectDiagnostics(createProject(root),root).passed,true);
 await assert.rejects(applyNative(root,plan(),p.revision),e=>['E2943','E2945'].includes(e.code));
 await assert.rejects(discardNative(root,p.revision),{code:'E2943'});
 const undone=await rollbackNative(root,p.revision);
 assert.deepEqual(undone.restored,['src/orders/orders.module.ts']);assert.deepEqual(undone.removed.sort(),['src/orders/order.workflow.spec.ts','src/orders/order.workflow.ts']);
 assert.equal(await readFile(join(root,'src/orders/orders.module.ts'),'utf8'),MODULE_BEFORE);
 await assert.rejects(access(join(root,'src/orders/order.workflow.ts')),{code:'ENOENT'});
 await assert.rejects(rollbackNative(root,p.revision),{code:'E2943'});
});

test('preview is deterministic across runs and project locations',async t=>{
 const a=await project(t),b=await project(t),pa=await previewNative(a,plan()),pa2=await previewNative(a,plan()),pb=await previewNative(b,plan());
 assert.match(pa.revision,/^[0-9a-f]{64}$/);
 for(const other of [pa2,pb]){assert.equal(other.revision,pa.revision);assert.deepEqual(other.files,pa.files);}
 const changed=plan();changed.module.exports=false;assert.notEqual((await previewNative(a,changed)).revision,pa.revision);
});

const step=(p,id)=>p.steps.find(s=>s.id===id);
test('checker binding reports precise, source-free diagnostics',async t=>{
 const root=await project(t);
 const cases=[
  [p=>{step(p,'payment').args[0]={ref:'input',path:['customerId']};},{code:'TYPE_MISMATCH',step:'payment',param:0,expected:'number',actual:'string'}],
  [p=>{step(p,'payment').args[1]={ref:'input',path:['couponCode']};},{code:'OPTIONAL_MISMATCH',step:'payment',param:1,expected:'string',actual:'string | undefined'}],
  [p=>{step(p,'payment').args[2]={ref:'input',path:['email']};},{code:'UNKNOWN_FIELD',step:'payment',param:2,ref:'input',field:'email',actual:'CreateOrderDto'}],
  [p=>{step(p,'validated').method='subtotal';},{code:'PRIVATE_METHOD',step:'validated',method:'subtotal'}],
  [p=>{step(p,'validated').method='label';},{code:'UNKNOWN_METHOD',step:'validated',method:'label'}],
  [p=>{step(p,'validated').method='invented';},{code:'UNKNOWN_METHOD',step:'validated',method:'invented'}],
  [p=>{step(p,'validated').args=[];},{code:'TOO_FEW_ARGUMENTS',step:'validated',method:'validate',expected:'1',actual:'0'}],
  [p=>{step(p,'completed').args.push({ref:'input',path:[]});},{code:'TOO_MANY_ARGUMENTS',step:'completed',method:'complete',expected:'2',actual:'3'}],
  [p=>{p.returns={ref:'priced',path:[]};},{code:'RETURN_MISMATCH',step:'returns',expected:'Order',actual:'PricedOrder'}],
  [p=>{step(p,'completed').args[1]={ref:'priced',path:[]};},{code:'TYPE_MISMATCH',step:'completed',param:1,expected:'PaymentReceipt',actual:'PricedOrder'}],
  [p=>{p.services[1]={name:'payments',file:'src/payments/legacy-gateway.ts',symbol:'LegacyGateway'};},{code:'NOT_EXPORTED',role:'service',service:'payments',symbol:'LegacyGateway',file:'src/payments/legacy-gateway.ts'}],
  [p=>{p.input={file:'src/orders/dto/missing.dto.ts',symbol:'CreateOrderDto'};},{code:'UNRESOLVED_FILE',role:'input',symbol:'CreateOrderDto',file:'src/orders/dto/missing.dto.ts'}],
 ];
 for(const [mutate,expected] of cases){
  const p=plan();mutate(p);const r=await previewNative(root,p);
  assert.equal(r.verification.passed,false);assert.deepEqual(r.diagnostics[0],expected);assert.deepEqual(r.files,[]);
  assert.doesNotMatch(JSON.stringify(r.diagnostics),/Math\.round|throw new|prisma\.order|SAVE10/);
 }
});

test('services unavailable to the module are rejected rather than inferred',async t=>{
 const root=await project(t),p=plan();delete p.output;p.services[1]={name:'email',file:'src/notifications/email.service.ts',symbol:'EmailService'};
 p.steps=[p.steps[0],{id:'sent',service:'email',method:'sendOrderConfirmation',args:[{ref:'input',path:['customerId']},{ref:'validated',path:['currency']}]}];p.returns={ref:'sent',path:[]};
 const r=await previewNative(root,p);
 assert.equal(r.verification.passed,false);assert.deepEqual(r.diagnostics,[{code:'PROVIDER_UNAVAILABLE',role:'module',symbol:'EmailService',service:'email'}]);assert.deepEqual(r.files,[]);
});

test('an already imported provider module is not added again and needs no review',async t=>{
 const root=await project(t),file=join(root,'src/orders/orders.module.ts');
 await writeFile(file,MODULE_BEFORE.replace("import { OrdersService } from './orders.service'","import { OrdersService } from './orders.service'\nimport { PaymentsModule } from '../payments/payments.module';").replace('imports: [ PrismaModule ]','imports: [ PrismaModule, PaymentsModule ]'));
 execFileSync('git',['-C',root,'add','-A']);
 const p=await previewNative(root,plan());assert.equal(p.verification.passed,true,JSON.stringify(p.verification));assert.deepEqual(p.review,[]);
 assert.match(p.files[1].after,/imports: \[ PrismaModule, PaymentsModule \],/);assert.equal(p.files[1].after.match(/PaymentsModule/g).length,2);
});

test('path traversal, unsafe identifiers and code-like plan fields are rejected before any file access',async t=>{
 const root=await project(t);
 const bad=[p=>{p.file='../escape.ts';},p=>{p.file='src/../../escape.ts';},p=>{p.file='/abs/escape.ts';},p=>{p.file='C:\\escape.ts';},p=>{p.file='src/.hidden/x.ts';},p=>{p.file='src/orders/x.d.ts';},
  p=>{p.module.file='../outside/orders.module.ts';},p=>{p.name='Order`Workflow';},p=>{p.name='orderWorkflow';},p=>{p.steps[0].id='a${b}';},p=>{p.steps[0].method='validate()*/';},p=>{p.steps[0].id='input';},
  p=>{p.services[0].name='this';},p=>{p.services[0].name='input';},p=>{p.steps[0].args[0]={ref:'input',path:['__proto__']};},p=>{p.steps[0].args[0]={ref:'input',path:['a\u2028b']};},p=>{p.steps[0].args[0]={code:'process.exit()'};},
  p=>{p.steps[0].args[0]={literal:Infinity};},p=>{p.steps[0].args[0]={literal:{}};},p=>{p.target='eval';},p=>{p.version=3;},p=>{p.extra=1;}];
 for(const mutate of bad){const p=plan();mutate(p);await assert.rejects(previewNative(root,p),e=>/^E(1101|1000|2941)$/.test(e.code),JSON.stringify(p).slice(0,120));}
 assert.deepEqual((await readdir(join(root,'src/orders'))).sort(),['dto','order.entity.ts','orders.controller.ts','orders.module.ts','orders.service.ts']);
});

test('existing target or spec files are never overwritten',async t=>{
 for(const existing of ['src/orders/order.workflow.ts','src/orders/order.workflow.spec.ts']){
  const root=await project(t);await writeFile(join(root,existing),'// user file\n');
  await assert.rejects(previewNative(root,plan()),{code:'E2945'});assert.equal(await readFile(join(root,existing),'utf8'),'// user file\n');
 }
});

test('a module edited between preview and apply is rejected as stale with no writes',async t=>{
 const root=await project(t),p=await previewNative(root,plan()),file=join(root,'src/orders/orders.module.ts');
 await writeFile(file,MODULE_BEFORE.replace('// persistence','// persistence layer'));
 await assert.rejects(applyNative(root,plan(),p.revision),{code:'E2943'});
 await assert.rejects(access(join(root,'src/orders/order.workflow.ts')),{code:'ENOENT'});
 assert.equal(await readFile(file,'utf8'),MODULE_BEFORE.replace('// persistence','// persistence layer'));
});

test('symlinked and read-only module files are refused',async t=>{
 const root=await project(t),file=join(root,'src/orders/orders.module.ts');
 await chmod(file,0o444);t.after(()=>chmod(file,0o644).catch(()=>{}));
 await assert.rejects(previewNative(root,plan()),{code:'E2945'});await chmod(file,0o644);
 await rename(file,join(root,'src/orders/real.module.txt'));
 try{await symlink(join(root,'src/orders/real.module.txt'),file);}catch(e){if(['EPERM','EACCES'].includes(e.code)){t.diagnostic('symlink creation not permitted on this host');return;}throw e;}
 await assert.rejects(previewNative(root,plan()),{code:'E2945'});
});

test('post-apply typecheck failure rolls every change back',async t=>{
 const root=await project(t),p=await previewNative(root,plan());
 await assert.rejects(applyNative(root,plan(),p.revision,{onWritten:()=>writeFile(join(root,'src/concurrent.ts'),"export const total: number = 'not a number';\n")}),e=>{
  assert.equal(e.code,'E2944');assert.equal(e.details.rolledBack,true);assert.equal(e.details.verification.passed,false);
  assert.ok(e.details.verification.errors.some(x=>x.file==='src/concurrent.ts'&&x.code===2322));return true;});
 assert.equal(await readFile(join(root,'src/orders/orders.module.ts'),'utf8'),MODULE_BEFORE);
 for(const f of ['src/orders/order.workflow.ts','src/orders/order.workflow.spec.ts'])await assert.rejects(access(join(root,f)),{code:'ENOENT'});
 assert.equal(JSON.parse(await readFile(join(root,'.a8n/backups',p.revision,'manifest.json'),'utf8')).state,'rolled-back');
});

test('concurrent applies of one revision write once',async t=>{
 const root=await project(t),p=await previewNative(root,plan());
 const results=await Promise.allSettled([applyNative(root,plan(),p.revision),applyNative(root,plan(),p.revision)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.ok(results.filter(r=>r.status==='rejected').every(r=>['E2811','E2943','E2945'].includes(r.reason.code)));
 assert.equal(await readFile(join(root,'src/orders/orders.module.ts'),'utf8'),MODULE_AFTER);
});

test('rollback refuses to overwrite edits made after apply',async t=>{
 const root=await project(t),p=await previewNative(root,plan());await applyNative(root,plan(),p.revision);
 const file=join(root,'src/orders/orders.module.ts');await writeFile(file,MODULE_AFTER+'// user edit\n');
 await assert.rejects(rollbackNative(root,p.revision),{code:'E2947'});
 assert.equal(await readFile(file,'utf8'),MODULE_AFTER+'// user edit\n');
 await assert.rejects(rollbackNative(root,'../../etc'),{code:'E2943'});
 assert.deepEqual(await discardNative(root,'0'.repeat(64)),{revision:'0'.repeat(64),discarded:true,changed:[]});
});

test('spec runner detection: Vitest imports, and no runner means no spec',async t=>{
 const root=await project(t);
 await writeFile(join(root,'package.json'),JSON.stringify({name:'x',devDependencies:{vitest:'^2.0.0'},scripts:{test:'vitest run'}}));
 await writeFile(join(root,'types/vitest.d.ts'),"declare module 'vitest' {\n  export const describe: (name: string, fn: () => void) => void;\n  export const it: (name: string, fn: () => Promise<void>) => void;\n  export const expect: (v: any) => any;\n  export const vi: { fn(): any };\n}\n");
 const p=await previewNative(root,plan());assert.equal(p.verification.passed,true,JSON.stringify(p.verification));
 assert.equal(p.files[2].runner,'vitest');assert.ok(p.files[2].after.includes("import { describe, expect, it, vi } from 'vitest';"));assert.ok(p.files[2].after.includes('validate: vi.fn().mockResolvedValueOnce(validated),'));assert.ok(!p.files[2].after.includes('jest'));
 await writeFile(join(root,'package.json'),JSON.stringify({name:'x'}));
 const q=await previewNative(root,plan());assert.deepEqual(q.files.map(f=>f.role),['workflow','module']);assert.ok(q.review.some(r=>r.code==='NO_TEST_RUNNER'));
});

test('literal arguments are escaped against string, template and comment injection',async t=>{
 const root=await project(t),p=plan(),nasty="x`${process.exit()}*/\u2028'\\\n</script>é";
 step(p,'priced').args[1]={literal:nasty};
 const r=await previewNative(root,p);assert.equal(r.verification.passed,true,JSON.stringify(r.verification));
 assert.ok(r.code.includes("    const priced = await this.orders.applyDiscount(\n      validated,\n      'x`${process.exit()}*/\\u2028\\'\\\\\\u000a</script>\\u00e9',\n    );\n"),r.code);
 assert.doesNotMatch(r.code,/[\u2028\u2029\u00e9]/);
});

test('project overlays resolve with mixed path separators and case on Windows',async t=>{
 const root=await project(t),code="import { OrdersService } from './orders.service';\nexport const x: OrdersService | null = null;\n";
 const slashed=join(root,'src/orders/overlay.ts').split('\\').join('/');
 const ok=projectDiagnostics(createProject(root,new Map([[process.platform==='win32'?slashed.toUpperCase():slashed,code]])),root);
 assert.equal(ok.passed,true,JSON.stringify(ok));
 const bad=projectDiagnostics(createProject(root,new Map([[slashed,code.replace('OrdersService |','Missing |')]])),root);
 assert.equal(bad.passed,false);assert.equal(bad.errors[0].file,'src/orders/overlay.ts');
});

test('planNative feeds structured binding diagnostics back for a v2 repair',async t=>{
 const root=await project(t),seen=[];
 const provider={complete:async(system,user)=>{const d=JSON.parse(user);seen.push(d.diagnostic);assert.match(system,/Bind only exact indexed/);
  if(seen.length===1){const p=plan();step(p,'payment').args[0]={ref:'input',path:['customerId']};return JSON.stringify(p);}return JSON.stringify(plan());}};
 const r=await planNative(provider,root,'validate an order, apply a discount, process payment and store the completed order');
 assert.equal(r.verification.passed,true);assert.equal(seen.length,2);assert.equal(seen[0],null);
 assert.equal(seen[1].code,'TYPECHECK');assert.deepEqual(seen[1].binding,[{code:'TYPE_MISMATCH',step:'payment',param:0,expected:'number',actual:'string'}]);
});

test('generated files are stable under Prettier with NestJS defaults when Prettier is available',async t=>{
 let prettierDir;try{prettierDir=dirname(createRequire(import.meta.url).resolve('prettier/package.json'));}catch{if(process.env.A8N_REQUIRE_PRETTIER_TEST)throw new Error('Prettier required');t.skip('prettier not installed');return;}
 const root=await project(t),plain=await previewNative(root,plan());
 await cp(prettierDir,join(root,'node_modules/prettier'),{recursive:true});await writeFile(join(root,'.prettierrc'),JSON.stringify({singleQuote:true,trailingComma:'all'}));
 const formatted=await previewNative(root,plan());
 assert.equal(formatted.formatter?.name,'prettier');
 assert.equal(formatted.files[0].after,plain.files[0].after);assert.equal(formatted.files[2].after,plain.files[2].after);
 assert.equal(formatted.files[1].after,MODULE_AFTER,'existing module is edited, never reformatted');
});

test('Nest integration emits its test in the repository test directory with the existing suffix',async t=>{
 const root=await project(t);
 await mkdir(join(root,'tests'));
 await writeFile(join(root,'tests/orders.test.ts'),'export {};');
 await writeFile(join(root,'tests/payments.test.ts'),'export {};');
 const config=JSON.parse(await readFile(join(root,'tsconfig.json'),'utf8'));
 config.include=[...(config.include??['src/**/*.ts']),'tests/**/*.ts'];
 await writeFile(join(root,'tsconfig.json'),JSON.stringify(config));
 const p=await previewNative(root,plan());
 assert.equal(p.verification.passed,true,JSON.stringify(p.verification));
 const spec=p.files.find(f=>f.role==='spec');
 assert.equal(spec.path,'tests/order.workflow.test.ts');
 assert.match(spec.after,/from '..\/src\/orders\/order\.workflow'/);
 assert.equal(spec.placement.path,spec.path);
 await applyNative(root,p.plan,p.revision);
 assert.equal(await readFile(join(root,spec.path),'utf8'),spec.after);
 await rollbackNative(root,p.revision);
 await assert.rejects(access(join(root,spec.path)),{code:'ENOENT'});
});
