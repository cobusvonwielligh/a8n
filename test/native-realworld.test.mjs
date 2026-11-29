// Opt-in real-world validation against an unmodified open-source NestJS app:
// Sairyss/domain-driven-hexagon (MIT), pinned by commit SHA. Nothing is vendored;
// the repository is fetched into a temp dir. Skipped unless A8N_REALWORLD=1
// (network: git fetch and npm install). Never part of the default suite or CI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { previewNative, applyNative, rollbackNative, statusNative } from '../src/native-integration.mjs';
import { createProject, projectDiagnostics } from '../src/native-check.mjs';

const REPO='https://github.com/Sairyss/domain-driven-hexagon.git',SHA='5c2d15a7e2d69e83dfddf28468ee9f30e02c30de';
const opts={skip:process.env.A8N_REALWORLD==='1'?false:'set A8N_REALWORLD=1 to validate against a pinned real-world NestJS repository (network)',timeout:30*60*1000};
const git=(root,...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',stdio:'pipe',timeout:5*60*1000}).trim();
async function tracked(root){const out={};for(const f of git(root,'ls-files','-z').split('\0').filter(Boolean))out[f]=createHash('sha256').update(await readFile(join(root,f))).digest('hex');return out;}
const untracked=root=>git(root,'ls-files','--others','--exclude-standard').split('\n').filter(f=>f&&!f.startsWith('.a8n/')&&f!=='package-lock.json').sort();

// A realistic orchestration of EXISTING providers: the UserRepositoryPort bound through
// its DI token (@Inject(USER_REPOSITORY)) and the CreateUserService command handler.
const MODULE='src/modules/user/user.module.ts',WORKFLOW='src/modules/user/commands/create-user/register-user-if-absent.workflow.ts';
const plan={version:2,target:'nestjs-provider',name:'RegisterUserIfAbsentWorkflow',file:WORKFLOW,
 input:{file:'src/modules/user/commands/create-user/create-user.command.ts',symbol:'CreateUserCommand'},
 services:[{name:'users',file:'src/modules/user/database/user.repository.port.ts',symbol:'UserRepositoryPort',token:{file:'src/modules/user/user.di-tokens.ts',symbol:'USER_REPOSITORY'}},
  {name:'createUser',file:'src/modules/user/commands/create-user/create-user.service.ts',symbol:'CreateUserService'}],
 steps:[{id:'existing',service:'users',method:'findOneByEmail',args:[{ref:'input',path:['email']}]},
  {id:'register',when:{left:{ref:'existing',path:[]},op:'falsy'},then:[{id:'created',service:'createUser',method:'execute',args:[{ref:'input',path:[]}]}]}],
 returns:{ref:'existing',path:[]},module:{file:MODULE,symbol:'UserModule'}};
const WORKFLOW_CODE=`import { Inject, Injectable } from '@nestjs/common';
import type { UserRepositoryPort } from '../../database/user.repository.port';
import { USER_REPOSITORY } from '../../user.di-tokens';
import type { CreateUserCommand } from './create-user.command';
import { CreateUserService } from './create-user.service';

@Injectable()
export class RegisterUserIfAbsentWorkflow {
  constructor(
    @Inject(USER_REPOSITORY)
    private readonly users: UserRepositoryPort,
    private readonly createUser: CreateUserService,
  ) {}

  async execute(input: CreateUserCommand) {
    const existing = await this.users.findOneByEmail(input.email);
    if (!existing) {
      await this.createUser.execute(input);
    }
    return existing;
  }
}
`;
// Hand-written proof run by the repository's own Jest/ts-jest against the real Nest container.
const DI_PROOF=`import { Test } from '@nestjs/testing';
import { UserModule } from '@modules/user/user.module';
import { RegisterUserIfAbsentWorkflow } from '@modules/user/commands/create-user/register-user-if-absent.workflow';
import { USER_REPOSITORY } from '@modules/user/user.di-tokens';
import { CreateUserCommand } from '@modules/user/commands/create-user/create-user.command';
import { UserEntity } from '@modules/user/domain/user.entity';
import { Address } from '@modules/user/domain/value-objects/address.value-object';
import { RequestContext } from 'nestjs-request-context';

// Commands read the request context (AsyncLocalStorage), as in an HTTP request.
const inRequest = <T>(fn: () => Promise<T>) => RequestContext.cls.run(new RequestContext({ requestId: 'a8n-proof' }, {}), fn);
const command = () => new CreateUserCommand({ email: 'ada@example.test', country: 'NL', postalCode: '1011', street: 'Damrak', metadata: { correlationId: 'a8n-proof', timestamp: 1 } });
async function workflowWith(existing: UserEntity | null) {
  const inserted: UserEntity[] = [];
  const repo = { findOneByEmail: async () => existing, transaction: async <T>(handler: () => Promise<T>) => handler(), insert: async (user: UserEntity) => { inserted.push(user); } };
  const moduleRef = await Test.createTestingModule({ imports: [UserModule] }).overrideProvider(USER_REPOSITORY).useValue(repo).useMocker(() => ({})).compile();
  return { workflow: moduleRef.get(RegisterUserIfAbsentWorkflow), inserted };
}
describe('A8N real-world DI proof', () => {
  it('resolves the workflow from the modified UserModule and creates an absent user through the real CreateUserService', async () => {
    const { workflow, inserted } = await workflowWith(null);
    await expect(inRequest(() => workflow.execute(command()))).resolves.toBeNull();
    expect(inserted).toHaveLength(1);
    expect(inserted[0].getProps().email).toBe('ada@example.test');
  });
  it('returns an existing user without creating one', async () => {
    const existing = await inRequest(async () => UserEntity.create({ email: 'ada@example.test', address: new Address({ country: 'NL', postalCode: '1011', street: 'Damrak' }) }));
    const { workflow, inserted } = await workflowWith(existing);
    await expect(inRequest(() => workflow.execute(command()))).resolves.toBe(existing);
    expect(inserted).toHaveLength(0);
  });
});
`;

test('real-world NestJS repository: token-bound port + command handler, minimal module edit, typecheck, real DI, byte-identical rollback',opts,async t=>{
 const root=await mkdtemp(join(tmpdir(),'a8n-realworld-'));t.after(()=>rm(root,{recursive:true,force:true,maxRetries:5}));
 execFileSync('git',['init','-q',root]);git(root,'remote','add','origin',REPO);git(root,'fetch','-q','--depth','1','origin',SHA);git(root,'config','core.autocrlf','false');git(root,'checkout','-q','FETCH_HEAD');
 assert.equal(git(root,'rev-parse','HEAD'),SHA);
 const original=await tracked(root),moduleBefore=await readFile(join(root,MODULE),'utf8');
 // The repository has no lockfile and its declared peers conflict (slonik vs @slonik/migrator),
 // so npm ci is impossible and plain npm install fails with ERESOLVE. Resolution is therefore not pinned.
 execSync('npm install --ignore-scripts --no-audit --no-fund --legacy-peer-deps',{cwd:root,stdio:'pipe',timeout:20*60*1000});
 const version=p=>JSON.parse(execFileSync(process.execPath,['-p','JSON.stringify(require("'+p+'/package.json").version)'],{cwd:root,encoding:'utf8'}));
 t.diagnostic('resolved: @nestjs/core '+version('@nestjs/core')+', jest '+version('jest')+', ts-jest '+version('ts-jest')+', prettier '+version('prettier')+', repo typescript '+version('typescript'));
 const baseline=projectDiagnostics(createProject(root),root);assert.equal(baseline.passed,true,'repository typechecks before the patch: '+JSON.stringify(baseline.errors.slice(0,5)));

 const p=await previewNative(root,plan);
 assert.equal(p.verification.passed,true,JSON.stringify({v:p.verification,d:p.diagnostics}));
 assert.deepEqual(p.files.map(f=>[f.path,f.status]),[[WORKFLOW,'new'],[MODULE,'modified']]);
 assert.equal(p.formatter?.name,'prettier','the repository Prettier and .prettierrc are used for new files');
 assert.equal(p.code,WORKFLOW_CODE);
 // Minimal, format-preserving module edit: two inserted lines, nothing removed or reprinted.
 const mod=p.files[1],added=mod.diff.split('\n').filter(l=>l.startsWith('+')&&!l.startsWith('+++')),removed=mod.diff.split('\n').filter(l=>l.startsWith('-')&&!l.startsWith('---'));
 assert.deepEqual(removed,[]);
 assert.deepEqual(added,["+import { RegisterUserIfAbsentWorkflow } from './commands/create-user/register-user-if-absent.workflow';",'+    RegisterUserIfAbsentWorkflow,']);
 assert.equal(mod.after.replace("import { RegisterUserIfAbsentWorkflow } from './commands/create-user/register-user-if-absent.workflow';\n",'').replace('    ...mappers,\n    RegisterUserIfAbsentWorkflow,\n','    ...mappers,\n'),moduleBefore);
 const prettierCheck=files=>{try{execFileSync(process.execPath,[join(root,'node_modules/prettier/bin-prettier.js'),'--check',...files],{cwd:root,stdio:'pipe'});return true;}catch{return false;}};
 const moduleWasClean=prettierCheck([MODULE]);

 const applied=await applyNative(root,plan,p.revision);assert.equal(applied.verification.passed,true);
 assert.equal(projectDiagnostics(createProject(root),root).passed,true,'post-apply project typecheck from disk');
 assert.equal(prettierCheck([WORKFLOW]),true,'generated file satisfies the repository Prettier config');
 if(moduleWasClean)assert.equal(prettierCheck([MODULE]),true,'module stays Prettier-clean');
 assert.equal((await statusNative(root)).integrations[0].state,'in-sync');

 // Real Nest DI with the repository's own Jest + ts-jest (no DB global setup).
 const config=join(root,'a8n-jest.config.json'),proof=join(root,'src/a8n-di-proof.spec.ts');
 await writeFile(config,JSON.stringify({rootDir:root,testEnvironment:'node',testRegex:'a8n-di-proof\\.spec\\.ts$',moduleFileExtensions:['js','json','ts'],moduleNameMapper:{'@src/(.*)$':'<rootDir>/src/$1','@modules/(.*)$':'<rootDir>/src/modules/$1','@config/(.*)$':'<rootDir>/src/configs/$1','@libs/(.*)$':'<rootDir>/src/libs/$1','@exceptions$':'<rootDir>/src/libs/exceptions','@tests/(.*)$':'<rootDir>/tests/$1'},transform:{'^.+\\.(t|j)s$':'ts-jest'}}));
 await writeFile(proof,DI_PROOF);
 const out=join(root,'a8n-jest-result.json');let stderr='';
 try{execFileSync(process.execPath,[join(root,'node_modules/jest/bin/jest.js'),'--ci','--config',config,'--json','--outputFile='+out],{cwd:root,stdio:'pipe',timeout:10*60*1000,encoding:'utf8'});}catch(e){stderr=String(e.stderr??'').slice(-4000);}
 const r=JSON.parse(await readFile(out,'utf8'));
 t.diagnostic('real Jest: '+r.numPassedTests+' passed, '+r.numFailedTests+' failed, '+r.numTotalTests+' total');
 for(const s of r.testResults)for(const a of s.assertionResults)t.diagnostic(a.fullName+': '+a.status);
 assert.equal(r.numFailedTests,0,stderr);assert.equal(r.numPassedTests,2);
 for(const f of [config,proof,out])await unlink(f);

 const undone=await rollbackNative(root,p.revision);
 assert.deepEqual([undone.restored,undone.removed],[[MODULE],[WORKFLOW]]);
 assert.deepEqual(await tracked(root),original,'every tracked file is byte-identical after rollback');
 assert.deepEqual(untracked(root),[],'no generated files remain');
});
