import ts from 'typescript';
import { posix } from 'node:path';
// Patterns are evidence rules, not claims of compiler capability.
const groups={
 state:{pinia:'defineStore storeToRefs acceptHMRUpdate',vuex:'createStore mapState mapGetters mapActions mapMutations useStore','@reduxjs/toolkit':'configureStore createSlice createReducer createAction createAsyncThunk createEntityAdapter combineReducers','@reduxjs/toolkit/query':'createApi fetchBaseQuery','@reduxjs/toolkit/query/react':'createApi fetchBaseQuery',redux:'createStore combineReducers applyMiddleware bindActionCreators','react-redux':'useSelector useDispatch connect Provider',zustand:'create createStore useStore',jotai:'atom useAtom useAtomValue useSetAtom',mobx:'observable action computed makeObservable makeAutoObservable reaction autorun',recoil:'atom selector useRecoilState useRecoilValue',valtio:'proxy useSnapshot',xstate:'createMachine setup createActor assign fromPromise'},
 frontend:{vue:'ref reactive computed watch watchEffect onMounted onUnmounted provide inject defineComponent defineAsyncComponent toRef toRefs shallowRef',react:'useState useReducer useContext useEffect useMemo useCallback useRef useSyncExternalStore createContext memo forwardRef lazy useTransition useActionState','vue-router':'createRouter createWebHistory useRoute useRouter onBeforeRouteLeave','react-router-dom':'createBrowserRouter createHashRouter useNavigate useLoaderData useParams useSearchParams','@angular/core':'Component Directive Pipe Injectable NgModule inject signal computed effect Input Output','@angular/forms':'FormGroup FormControl FormBuilder Validators','@tanstack/react-query':'useQuery useMutation useInfiniteQuery QueryClient QueryClientProvider','@tanstack/vue-query':'useQuery useMutation useInfiniteQuery QueryClient VueQueryPlugin','@tanstack/react-table':'useReactTable createColumnHelper',svelte:'onMount onDestroy getContext setContext','svelte/store':'writable readable derived get',rxjs:'Observable Subject BehaviorSubject ReplaySubject combineLatest switchMap mergeMap concatMap map filter catchError retry debounceTime shareReplay'},
 backend:{'@nestjs/common':'Injectable Controller Module Inject Get Post Put Patch Delete UseGuards UseInterceptors UsePipes Catch MiddlewareConsumer Global SetMetadata','@nestjs/core':'NestFactory Reflector ModuleRef','@nestjs/schedule':'Cron Interval Timeout ScheduleModule','@nestjs/bullmq':'Processor InjectQueue BullModule',express:'Router json urlencoded static',fastify:'fastify Fastify',hono:'Hono',koa:'Koa','@trpc/server':'initTRPC TRPCError',graphql:'GraphQLSchema GraphQLObjectType GraphQLString','@apollo/server':'ApolloServer','socket.io':'Server',ws:'WebSocketServer',passport:'initialize authenticate',jsonwebtoken:'sign verify decode',jose:'SignJWT jwtVerify createRemoteJWKSet'},
 persistence:{'@prisma/client':'PrismaClient',typeorm:'DataSource Entity Column PrimaryGeneratedColumn Repository ManyToOne OneToMany JoinColumn Index', 'drizzle-orm':'eq and or sql relations asc desc','drizzle-orm/pg-core':'pgTable serial integer text timestamp uuid index uniqueIndex','drizzle-orm/sqlite-core':'sqliteTable integer text real',mongoose:'Schema model connect Types',sequelize:'Sequelize Model DataTypes',knex:'knex',pg:'Pool Client',mysql2:'createConnection createPool','mysql2/promise':'createConnection createPool',mongodb:'MongoClient ObjectId',redis:'createClient',ioredis:'Redis Cluster','@elastic/elasticsearch':'Client'},
 validation:{zod:'z object string number boolean array union discriminatedUnion enum literal coerce preprocess',valibot:'object string number boolean array union pipe safeParse parse',yup:'object string number boolean array mixed',joi:'object string number boolean array alternatives','class-validator':'IsString IsNumber IsEmail IsNotEmpty IsOptional IsUUID IsBoolean ValidateNested Min Max IsArray','class-transformer':'Type Transform plainToInstance instanceToPlain','@sinclair/typebox':'Type',ajv:'Ajv'},
 integration:{axios:'create get post put patch delete request',undici:'fetch request Agent Pool',nodemailer:'createTransport',twilio:'Twilio',stripe:'Stripe','@aws-sdk/client-s3':'S3Client PutObjectCommand GetObjectCommand DeleteObjectCommand','@aws-sdk/client-sqs':'SQSClient SendMessageCommand ReceiveMessageCommand','@aws-sdk/client-ses':'SESClient SendEmailCommand',bullmq:'Queue Worker QueueEvents FlowProducer',amqplib:'connect',kafkajs:'Kafka',openai:'OpenAI','@anthropic-ai/sdk':'Anthropic',pino:'pino transport',winston:'createLogger format transports',bottleneck:'Bottleneck','@opentelemetry/api':'trace metrics context propagation'},
 testing:{vitest:'describe it test expect vi beforeEach afterEach beforeAll afterAll','@jest/globals':'describe it test expect jest beforeEach afterEach','@playwright/test':'test expect defineConfig','@testing-library/react':'render screen fireEvent waitFor renderHook','@testing-library/vue':'render screen fireEvent waitFor',supertest:'request','node:test':'test describe it mock beforeEach afterEach',msw:'http HttpResponse graphql','msw/node':'setupServer'}
};
const rules=new Map();for(const [family,packages] of Object.entries(groups))for(const [module,names] of Object.entries(packages))for(const name of names.split(' '))rules.set(module+':'+name,{family,pattern:module+':'+name});
const paths={store:'stores? state slices',service:'services? usecases? use-cases',repository:'repositories persistence dal',controller:'controllers? handlers?',composable:'composables hooks',dto:'dtos? contracts types',route:'routes? router api',middleware:'middleware guards interceptors filters pipes',module:'modules? features?',adapter:'adapters? gateways? clients? integrations?',validation:'schemas? validators?',component:'components? views? pages?',model:'models? entities',testing:'tests? __tests__ specs?',factory:'factories',strategy:'strategies',observer:'observers listeners subscribers',command:'commands',query:'queries',event:'events',mapper:'mappers transformers',configuration:'configuration',utility:'utils helpers',domain:'domain',application:'application',infrastructure:'infrastructure'};
const pathRules=Object.entries(paths).map(([kind,words])=>[kind,new RegExp('(?:^|[/._-])(?:'+words.split(' ').join('|')+')(?:[/. _-]|$)','i')]);
const safeName=n=>typeof n==='string'&&/^[A-Za-z_$][A-Za-z0-9_$]{0,100}$/.test(n)&&!/(password|credentials?|secrets?|tokens?|privatekey|apikey)/i.test(n);
const safeModule=s=>typeof s==='string'&&s.length<=180&&!/(secret|credential|password|token|privatekey|apikey)/i.test(s)&&(/^[.]{1,2}\//.test(s)||/^[@~]\//.test(s))&&/^[A-Za-z0-9_@~./-]+$/.test(s);
const HTTP=new Set(['get','post','put','patch','delete','all','head','options','route']);
const HOOKS=new Set(['onRequest','preParsing','preValidation','preHandler','preSerialization','onSend','onResponse','onError','onTimeout','onReady','onClose','onRoute','onRegister']);
const safeRoute=r=>typeof r==='string'&&/^\/[A-Za-z0-9_\/:.*-]{0,80}$/.test(r)&&!r.includes('..')&&!/(secret|credential|password|token|privatekey|apikey)/i.test(r);
export const patternRuleCount=rules.size+pathRules.length;
// aliases: tsconfig path keys (e.g. '@app/*'); matching specifiers are in-repo imports.
export function architectureOf(ts,ast,file,{aliases:pathKeys=[]}={}){
 const local=s=>safeModule(s)||typeof s==='string'&&s.length<=180&&/^[A-Za-z0-9_@~./-]+$/.test(s)&&!/(secret|credential|password|token|privatekey|apikey)/i.test(s)&&pathKeys.some(a=>a.endsWith('*')?s.startsWith(a.slice(0,-1)):s===a);
 const roles=pathRules.filter(([,rx])=>rx.test(file)).map(([kind])=>({family:'architecture',pattern:kind,evidence:'path',confidence:'candidate'}));
 const imports=[],aliases=new Map(),stores=[],routes=[],hooks=[],plugins=[];
 const name=n=>n&&ts.isIdentifier(n)&&safeName(n.text)?n.text:null;
 const add=(rule,symbol)=>{if(roles.length<60&&!roles.some(r=>r.pattern===rule.pattern&&r.symbol===symbol))roles.push({...rule,...(symbol?{symbol}:{}),evidence:'imported-api',confidence:'syntax'});};
 for(const n of ast.statements){
  // Re-exports are dependencies too; they carry no local bindings.
  if(ts.isExportDeclaration(n)&&n.moduleSpecifier&&ts.isStringLiteral(n.moduleSpecifier)){if(local(n.moduleSpecifier.text)&&imports.length<80)imports.push({module:n.moduleSpecifier.text,names:[],reexport:true});continue;}
  if(!ts.isImportDeclaration(n)||!ts.isStringLiteral(n.moduleSpecifier))continue;
  const module=n.moduleSpecifier.text,c=n.importClause;const ids=[];
  if(name(c?.name)){const local=name(c.name);aliases.set(local,{module,imported:'default'});ids.push(local);}
  if(c?.namedBindings&&ts.isNamespaceImport(c.namedBindings)&&name(c.namedBindings.name)){const local=name(c.namedBindings.name);aliases.set(local,{module,imported:'*'});ids.push(local);}
  if(c?.namedBindings&&ts.isNamedImports(c.namedBindings))for(const e of c.namedBindings.elements){const local=name(e.name),imported=name(e.propertyName??e.name);if(local&&imported){aliases.set(local,{module,imported});ids.push(local);}}
  if(local(module)&&imports.length<80)imports.push({module,names:ids.slice(0,20)});
 }
 function resolveCall(expr){
  if(ts.isIdentifier(expr)){const b=aliases.get(expr.text);if(!b)return null;return rules.get(b.module+':'+b.imported)??(b.imported==='default'?rules.get(b.module+':'+expr.text):null);}
  if(ts.isPropertyAccessExpression(expr)&&ts.isIdentifier(expr.expression)){const b=aliases.get(expr.expression.text);if(b)return rules.get(b.module+':'+expr.name.text);}
  return null;
 }
 // Router-style evidence (Express, Fastify, Hono, Koa): `x.get('/path')`,
 // `x.addHook('onRequest')` from a closed hook vocabulary, and
 // `x.register(plugin)` / `x.use(middleware)` identifiers. Only path
 // characters and identifiers are kept; other literals never are.
 function router(n){
  if(!ts.isCallExpression(n)||!ts.isPropertyAccessExpression(n.expression))return;
  const method=n.expression.name.text,a=n.arguments[0];
  if(HTTP.has(method)&&a&&ts.isStringLiteral(a)&&routes.length<40&&safeRoute(a.text)&&!routes.some(r=>r.method===method&&r.path===a.text))routes.push({method:method.toUpperCase(),path:a.text});
  else if(method==='addHook'&&a&&ts.isStringLiteral(a)&&HOOKS.has(a.text)&&!hooks.includes(a.text)&&hooks.length<20)hooks.push(a.text);
  else if((method==='register'||method==='use')&&a&&plugins.length<20){const id=ts.isIdentifier(a)?a.text:ts.isCallExpression(a)&&ts.isIdentifier(a.expression)?a.expression.text:null;if(id&&id!=='require'&&name(ts.factory.createIdentifier(id))&&!plugins.includes(id))plugins.push(id);}
 }
 function visit(n){
  router(n);
  if(ts.isCallExpression(n)||ts.isNewExpression(n)){
   const rule=resolveCall(n.expression);
   if(rule){const parent=n.parent,symbol=ts.isVariableDeclaration(parent)?name(parent.name):undefined;add(rule,symbol);
    if(rule.family==='state'&&symbol&&stores.length<20){
      const fields=[];
      for(const arg of n.arguments??[]){if(!ts.isObjectLiteralExpression(arg))continue;for(const p of arg.properties){const k=name(p.name);if(!['actions','getters','reducers','state','selectors'].includes(k))continue;if(ts.isPropertyAssignment(p)&&ts.isObjectLiteralExpression(p.initializer))for(const member of p.initializer.properties){const m=name(member.name);if(m&&fields.length<40)fields.push({group:k,name:m});}}}
      if(fields.length)stores.push({name:symbol,pattern:rule.pattern,fields});
    }
   }
  }
  ts.forEachChild(n,visit);
 }
 visit(ast);return {roles,imports,stores,...(routes.length?{routes}:{}),...(hooks.length?{hooks:hooks.sort()}:{}),...(plugins.length?{plugins:plugins.sort()}:{})};
}
export function resolveImports(files,options={}){
 const paths=new Set(files.map(f=>f.path)),prefix='/workspace/',dirs=new Set(['/','/workspace']);
 for(const p of paths){let d=posix.dirname(prefix+p);while(!dirs.has(d)){dirs.add(d);d=posix.dirname(d);}}
 const host={fileExists:p=>p.startsWith(prefix)&&paths.has(p.slice(prefix.length)),directoryExists:p=>dirs.has(p),readFile:()=>undefined,getCurrentDirectory:()=>'/workspace',getDirectories:()=>[],realpath:p=>p,useCaseSensitiveFileNames:true};
 return files.map(f=>({...f,dependencies:[...new Set((f.architecture?.imports??[]).map(i=>{
 const hit=ts.resolveModuleName(i.module,prefix+f.path,{moduleResolution:ts.ModuleResolutionKind.Bundler,module:ts.ModuleKind.ESNext,allowJs:true,...options,baseUrl:prefix+(options.baseUrl??'')},host).resolvedModule?.resolvedFileName;
 return hit?.startsWith(prefix)&&paths.has(hit.slice(prefix.length))?hit.slice(prefix.length):null;
 }).filter(Boolean))]}));
}
