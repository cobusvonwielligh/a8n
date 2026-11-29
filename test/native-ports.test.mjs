// Regression tests for general fixes found while validating against a real-world
// NestJS repository: token-bound ports, spread provider lists, CQRS execute(),
// presence-check guards with narrowing, CRLF module files, and tsconfig extends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, rm, writeFile, appendFile, readFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { previewNative } from '../src/native-integration.mjs';
import { fakeRun, runGeneratedSpec } from '../src/native-verify.mjs';
import { loadConfig } from '../src/native-check.mjs';

const FIXTURE=join(dirname(fileURLToPath(import.meta.url)),'..','fixtures','native-nest');
const crlf=s=>s.replace(/\n/g,'\r\n');
async function project(t,{eol='\n'}={}){
 const root=await mkdtemp(join(tmpdir(),'a8n-ports-'));t.after(()=>rm(root,{recursive:true,force:true}));
 await cp(FIXTURE,root,{recursive:true});execFileSync('git',['init','-q',root]);
 await appendFile(join(root,'types/nestjs-common/index.d.ts'),'export type Provider = any;\nexport declare function Inject(token: unknown): ParameterDecorator;\n');
 await mkdir(join(root,'src/users'));
 const w=(f,s)=>writeFile(join(root,f),eol==='\n'?s:crlf(s));
 await w('src/users/user.port.ts',"export interface User {\n  id: string;\n  email: string;\n}\n\nexport interface Lookup<T> {\n  findById(id: string): Promise<T | null>;\n}\n\nexport interface UserPort extends Lookup<User> {\n  findByEmail(email: string): Promise<User | null>;\n}\n");
 await w('src/users/user.di.ts',"export const USER_PORT = Symbol('USER_PORT');\nexport let MUTABLE_PORT = Symbol('MUTABLE');\n");
 await w('src/users/register-user.command.ts',"export class RegisterUserCommand {\n  constructor(readonly email: string, readonly name: string) {}\n}\n");
 await w('src/users/register-user.handler.ts',"import { Injectable } from '@nestjs/common';\nimport { RegisterUserCommand } from './register-user.command';\n\n@Injectable()\nexport class RegisterUserHandler {\n  async execute(command: RegisterUserCommand): Promise<string> {\n    return command.email;\n  }\n}\n");
 await w('src/users/in-memory-user.repository.ts',"import { Injectable } from '@nestjs/common';\nimport { User, UserPort } from './user.port';\n\n@Injectable()\nexport class InMemoryUserRepository implements UserPort {\n  async findByEmail(email: string): Promise<User | null> {\n    return email ? null : null;\n  }\n\n  async findById(id: string): Promise<User | null> {\n    return id ? null : null;\n  }\n}\n");
 await w('src/users/users.module.ts',"import { Module, Provider } from '@nestjs/common';\nimport { InMemoryUserRepository } from './in-memory-user.repository';\nimport { RegisterUserHandler } from './register-user.handler';\nimport { USER_PORT } from './user.di';\n\nconst repositories: Provider[] = [{ provide: USER_PORT, useClass: InMemoryUserRepository }];\nconst handlers: Provider[] = [RegisterUserHandler];\n\n@Module({\n  providers: [\n    ...repositories,\n    ...handlers,\n  ],\n})\nexport class UsersModule {}\n");
 execFileSync('git',['-C',root,'add','-A']);
 return root;
}
const plan=()=>({version:2,target:'nestjs-provider',name:'RegisterIfAbsent',file:'src/users/register-if-absent.workflow.ts',input:{file:'src/users/register-user.command.ts',symbol:'RegisterUserCommand'},
 services:[{name:'users',file:'src/users/user.port.ts',symbol:'UserPort',token:{file:'src/users/user.di.ts',symbol:'USER_PORT'}},{name:'register',file:'src/users/register-user.handler.ts',symbol:'RegisterUserHandler'}],
 steps:[{id:'existing',service:'users',method:'findByEmail',args:[{ref:'input',path:['email']}]},
  {id:'absent',when:{left:{ref:'existing',path:[]},op:'falsy'},then:[{id:'created',service:'register',method:'execute',args:[{ref:'input',path:[]}]}]}],
 returns:{ref:'existing',path:[]},module:{file:'src/users/users.module.ts',symbol:'UsersModule'}});
const WORKFLOW=`import { Inject, Injectable } from '@nestjs/common';
import type { RegisterUserCommand } from './register-user.command';
import { RegisterUserHandler } from './register-user.handler';
import { USER_PORT } from './user.di';
import type { UserPort } from './user.port';

@Injectable()
export class RegisterIfAbsent {
  constructor(
    @Inject(USER_PORT)
    private readonly users: UserPort,
    private readonly register: RegisterUserHandler,
  ) {}

  async execute(input: RegisterUserCommand) {
    const existing = await this.users.findByEmail(input.email);
    if (!existing) {
      await this.register.execute(input);
    }
    return existing;
  }
}
`;

test('token-bound port, spread providers, CQRS execute() and presence guard: exact code, minimal module edit, fake-run DI',async t=>{
 const root=await project(t),p=await previewNative(root,plan());
 assert.equal(p.verification.passed,true,JSON.stringify({v:p.verification,d:p.diagnostics}));
 assert.equal(p.code,WORKFLOW);
 assert.equal(p.files[1].diff,`--- a/src/users/users.module.ts
+++ b/src/users/users.module.ts
@@ -2,6 +2,7 @@
 import { InMemoryUserRepository } from './in-memory-user.repository';
 import { RegisterUserHandler } from './register-user.handler';
 import { USER_PORT } from './user.di';
+import { RegisterIfAbsent } from './register-if-absent.workflow';
${' '}
 const repositories: Provider[] = [{ provide: USER_PORT, useClass: InMemoryUserRepository }];
 const handlers: Provider[] = [RegisterUserHandler];
@@ -10,6 +11,7 @@
   providers: [
     ...repositories,
     ...handlers,
+    RegisterIfAbsent,
   ],
 })
 export class UsersModule {}
`);
 assert.deepEqual(p.review,[{code:'SPEC_CONDITIONAL',reason:'Conditional plans are verified by the fake-run harness, not a generated spec.'}]);
 for(const [existing,created] of [[null,1],[{id:'u1',email:'a@b'},0]]){
  const calls=[],r=await fakeRun(p,{input:{email:'a@b',name:'Ada'},fakes:{users:{findByEmail:async e=>{calls.push(['find',e]);return existing;}},register:{execute:async c=>{calls.push(['execute',c.email]);return c.email;}}}});
  assert.deepEqual(r.injected,['users','register'],'@Inject(USER_PORT) wires the token-bound fake');assert.equal(r.result,existing);assert.equal(calls.filter(c=>c[0]==='execute').length,created);
 }
});

test('token-bound unconditional plan: generated spec provides the token and passes under the fake runtime',async t=>{
 const root=await project(t),q=plan();q.steps=[{id:'existing',service:'users',method:'findById',args:[{ref:'input',path:['name']}]},{id:'created',service:'register',method:'execute',args:[{ref:'input',path:[]}]}];q.returns={ref:'created',path:[]};
 const p=await previewNative(root,q);assert.equal(p.verification.passed,true,JSON.stringify(p.verification));
 const spec=p.files.find(f=>f.role==='spec').after;
 assert.ok(spec.includes('        { provide: USER_PORT, useValue: users },'));assert.ok(spec.includes("import { USER_PORT } from './user.di';"));assert.ok(!spec.includes('UserPort'));
 assert.deepEqual(await runGeneratedSpec(p),{total:1,passed:1,results:[{name:'calls services in plan order with planned arguments',passed:true}]});
});

test('token and guard misuse are precise diagnostics',async t=>{
 const root=await project(t),cases=[
  [p=>{delete p.services[0].token;},{code:'NOT_A_CLASS',service:'users',symbol:'UserPort'}],
  [p=>{p.services[0].token.symbol='MUTABLE_PORT';},{code:'TOKEN_NOT_CONST',service:'users',symbol:'MUTABLE_PORT'}],
  [p=>{p.services[0].token.symbol='MISSING_PORT';},{code:'NOT_EXPORTED',role:'token',service:'users',symbol:'MISSING_PORT',file:'src/users/user.di.ts'}],
  [p=>{p.steps[1].when={left:{ref:'input',path:['email']},op:'truthy'};},{code:'CONDITION_NOT_BOOLEAN',step:'absent',param:'left',expected:'boolean',actual:'string'}],
  [p=>{p.steps[1].when.op='truthy';p.steps[1].then=[{id:'created',service:'users',method:'findById',args:[{ref:'existing',path:['id']}]}];},{code:'UNUSED_SERVICE',service:'register'}],
  [p=>{p.steps[1].when.op='truthy';p.steps[1].then=[{id:'reloaded',service:'users',method:'findById',args:[{ref:'existing',path:['id']}]},{id:'created',service:'register',method:'execute',args:[{ref:'input',path:[]}]}];},null],
  [p=>{p.steps[1].then=[{id:'created',service:'users',method:'findById',args:[{ref:'existing',path:['id']}]},{id:'again',service:'register',method:'execute',args:[{ref:'input',path:[]}]}];},{code:'OPTIONAL_PATH',step:'created',param:0,ref:'existing',field:'',actual:'User | null'}],
 ];
 for(const [mutate,expected] of cases){const p=plan();mutate(p);const r=await previewNative(root,p);
  if(expected===null){assert.equal(r.verification.passed,true,'truthy arm narrows existing to User: '+JSON.stringify([r.diagnostics,r.verification,r.code]));continue;}
  assert.deepEqual(r.diagnostics[0],expected);}
 const unprovided=await project(t);await writeFile(join(unprovided,'src/users/users.module.ts'),(await readFile(join(unprovided,'src/users/users.module.ts'),'utf8')).replace('    ...repositories,\n',''));
 assert.deepEqual((await previewNative(unprovided,plan())).diagnostics,[{code:'PROVIDER_UNAVAILABLE',role:'module',symbol:'USER_PORT',service:'users'}]);
});

test('CRLF module files receive CRLF insertions and keep every other byte',async t=>{
 const root=await project(t,{eol:'\r\n'}),before=await readFile(join(root,'src/users/users.module.ts'),'utf8'),p=await previewNative(root,plan());
 assert.equal(p.verification.passed,true,JSON.stringify(p.verification));
 const after=p.files[1].after;assert.equal(after.split('\n').length,before.split('\n').length+2);assert.ok(!/[^\r]\n/.test(after),'no bare LF introduced');
 assert.equal(after.replace("import { RegisterIfAbsent } from './register-if-absent.workflow';\r\n",'').replace('    RegisterIfAbsent,\r\n',''),before);
});

test('tsconfig extends: in-root chains are followed and versioned; chains leaving the root are refused',async t=>{
 const root=await project(t),config=JSON.parse(await readFile(join(root,'tsconfig.json'),'utf8'));
 await mkdir(join(root,'configs'));await writeFile(join(root,'configs/base.json'),JSON.stringify({compilerOptions:{strict:true,noUnusedLocals:true}}));
 delete config.compilerOptions.strict;delete config.compilerOptions.noUnusedLocals;await writeFile(join(root,'tsconfig.json'),JSON.stringify({extends:'./configs/base.json',...config}));
 const loaded=loadConfig(root);assert.equal(loaded.options.strict,true);assert.match(loaded.configText,/configs\/base\.json/);
 const a=await previewNative(root,plan());assert.equal(a.verification.passed,true,JSON.stringify(a.verification));
 await writeFile(join(root,'configs/base.json'),JSON.stringify({compilerOptions:{strict:true,noUnusedLocals:true,noImplicitReturns:true}}));
 assert.notEqual((await previewNative(root,plan())).revision,a.revision,'a base config change invalidates the revision');
 const outside=await mkdtemp(join(tmpdir(),'a8n-outside-'));t.after(()=>rm(outside,{recursive:true,force:true}));await writeFile(join(outside,'base.json'),JSON.stringify({compilerOptions:{strict:false}}));
 await writeFile(join(root,'tsconfig.json'),JSON.stringify({extends:join(outside,'base.json').split('\\').join('/'),...config}));
 assert.throws(()=>loadConfig(root),{code:'E2945'});
});
