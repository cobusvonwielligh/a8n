# Research basis for Context Intelligence

A8N uses original implementations informed by published research and established open-source interfaces. No research project code is copied.

| Reference | Design decision | Current implementation boundary |
| --- | --- | --- |
| [RepoCoder, EMNLP 2023](https://aclanthology.org/2023.emnlp-main.151/) | Retrieval and generation should be iterative, not a fixed prompt dump. | Bounded native-plan repair with structured validation feedback; full adaptive retrieval remains a follow-up. |
| [RepoGraph, ICLR 2025](https://proceedings.iclr.cc/paper_files/paper/2025/hash/4a4a3c197deac042461c677219efd36c-Abstract-Conference.html) | Use repository relationships alongside text matches. | Resolved import graph, weighted dependency and caller edges; not yet a complete call graph. |
| [Aider repository map](https://aider.chat/docs/repomap.html) | Rank relevant declarations under a context budget. | Original BM25-style lexical ranking and personalized graph diffusion over indexed metadata. |
| [SWE-agent, NeurIPS 2024](https://papers.nips.cc/paper/2024/hash/5a7c947568c1b1328ccc5230172e1e7c-Abstract-Conference.html) | Design agent interfaces around actionable diagnostics and verification. | Typed declarative integration plans, bounded repair, no arbitrary model-issued shell commands. |
| [TypeScript compiler API](https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API) | Reuse production parser, resolver and typechecker. | Bundled TypeScript; verified native plans use project's tsconfig. |

These are implementation choices, not claims of benchmark parity. Track retrieval recall at k, context bytes, compile success, fixture execution correctness, stale-plan rejection and installed-editor UI tests. Real service delivery requires separate integration tests. Avoid treating successful typechecking as proof of business semantics.

## Native integration (v0.2.2+): sources and adopted ideas

| Reference | Adopted | Not adopted / boundary |
| --- | --- | --- |
| [CodePlan, Bairi et al., arXiv:2309.12499 (FSE 2024)](https://arxiv.org/abs/2309.12499) | Edits are derived from a dependency relation, not free text. The new provider forces exactly one derived edit, the owning `@Module` registration, plus a provider-module import only when the checker proves the service is not already reachable. The typechecker is the oracle after every candidate. | No LLM-driven change propagation. A8N never edits callers or existing method bodies. |
| [Type-Constrained Code Generation with Language Models, Mündler et al., PLDI 2025 (arXiv:2504.09246)](https://arxiv.org/abs/2504.09246) | Type correctness is enforced by construction for the emitted subset: the model chooses only references, paths and literals, and each one is checked with `TypeChecker.isTypeAssignableTo` before any code exists. | We do not control the decoder. Constraint is post-hoc validation plus bounded repair, not constrained decoding. |
| [SWE-agent ACI, Yang et al., NeurIPS 2024 (arXiv:2405.15793)](https://arxiv.org/abs/2405.15793) | Guardrails reject invalid edits before they land, and feedback is concise and typed. Diagnostics are `{code, step, param, expected, actual}` with no source text. | No model-issued shell or editor commands. |
| [TypeScript Compiler API](https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API), [PR #56448](https://github.com/microsoft/TypeScript/pull/56448) | `isTypeAssignableTo` is public (declared in the bundled `typescript.d.ts` of 5.8.3). It is used with `getAwaitedType`, `getSignaturesOfType`, `isOptionalParameter`, a custom `CompilerHost` with in-memory overlays, and `getTrailingCommentRanges` and the scanner for edit positions. | No internal checker APIs. |
| [NestJS providers](https://docs.nestjs.com/providers), [modules](https://docs.nestjs.com/modules), [testing](https://docs.nestjs.com/fundamentals/testing) | `@Injectable()` class with constructor injection. Services are value imports, because type-only imports are erased and break DI metadata. A provider is injectable only if the module provides it or imports a module that exports it, or it is exported by a `@Global()` module. Specs use `Test.createTestingModule` with `{ provide, useValue }`. Vitest is detected as well as Jest. | Dynamic modules (`forRoot()`), `forwardRef` and custom tokens are not modelled for reachability. They can produce a conservative review flag. |
| [recast](https://github.com/benjamn/recast), [ts-morph manipulation](https://ts-morph.com/manipulation/) | Reprint only what changes. A8N goes further and never reprints: it computes insertion offsets from the AST and splices text, so comments, quotes and odd indentation survive byte-for-byte. | No whole-file formatter runs on existing files. Project Prettier is applied only to new files. |

Measured by tests: hand-written expected workflow, module and diff bytes; determinism across runs and checkout paths; stale-file, symlink, read-only, traversal, injection, concurrency and rollback cases. Typecheck plus generated specs prove wiring and data flow against fakes, not business semantics.

## v0.2.1 Semantic Intelligence: index, symbol graph and retrieval

This section was written by the Index & Retrieval workstream. It records what was adopted from each source, what was deliberately left out, and what was measured. All code is original.

| Source | Adopted | Deliberately not adopted |
| --- | --- | --- |
| [TypeScript Compiler API wiki](https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API) | `ts.createProgram` with a custom in-memory `CompilerHost` over the indexed files only. `TypeChecker` for signatures (`getSignatureFromDeclaration`, `typeToString`), exports (`getExportsOfModule`, `getAliasedSymbol` for re-exports), properties (`getPropertiesOfType`) and callees (`getSymbolAtLocation` on `this.dep.method`). | Builder/watch programs and `LanguageService` incremental checking. We cache per-file extraction keyed by a Merkle hash of the import closure instead. There is no reading of `node_modules` declarations, so external types print by name only. |
| [RepoGraph, ICLR 2025](https://arxiv.org/html/2410.14684) | A def/ref graph, plus retrieval around matched symbols (their k-hop ego-graph). Our closure is bounded at depth 2. | Line-level nodes. We use file, symbol and member nodes, because the consumer binds to declarations, not lines. |
| [CodePlan, FSE 2024](https://ar5iv.labs.arxiv.org/html/2309.12499) | Typed relation edges (imports, calls, construct/instantiates, inheritance, type use), and conservative may-impact reasoning: a change re-extracts every file whose import closure contains it. | Fine-grained change classification (body vs signature edits). Invalidation is per file and conservative. |
| [Aider repo map](https://aider.chat/2023/10/22/repomap.html) | Graph ranking of definitions referenced from relevant code, fitted to a byte budget. | Tree-sitter tags. Rendering source lines in the map; items carry declarations only, never bodies. |
| [RepoCoder, EMNLP 2023](https://ar5iv.labs.arxiv.org/html/2303.12570) | Iterative retrieval: a failed candidate's output re-queries the index. Here the "output" is structured feedback (unresolved names, diagnostic codes, excluded files). | Using raw generated code as the query. The paper reports gains mostly at iteration 2 and unstable later iterations, so callers should bound rounds. |
| [A3-CodGen](https://arxiv.org/abs/2312.05772) | Local (same file), global (other repo modules via imports) and library awareness. Library APIs appear only as `architecture` pattern evidence. | Third-party API retrieval. |
| [CodexGraph](https://arxiv.org/html/2408.03910v2), [RepoHyper](https://arxiv.org/pdf/2403.06095), GraphCoder | Graph expansion from lexical seeds (search, then expand). | Graph databases, model-issued graph queries, link prediction and control-flow graphs. |
| [SCIP](https://github.com/sourcegraph/scip), [stack graphs](https://github.blog/open-source/introducing-stack-graphs/) | Human-readable string symbol ids (`path#Class.member`). Name binding by the language's own resolver (here the TypeScript checker) instead of text matching. | File-isolated incremental binding (stack graphs). The checker needs the closure, so we key on it. |

### What exists
- `.a8n/project-index.json` v4: checker-backed declarations, links, re-exports, semantic keys and conventions. The schema is documented at the top of `src/project-index.mjs`.
- `src/symbol-graph.mjs`: a deterministic, bounded graph (40k nodes, 120k edges) and `dependencyClosure`.
- `src/retrieval.mjs`: BM25 over file and symbol documents, personalized PageRank over the symbol graph, per-file aggregation, decayed DI/type closure from the top 5 intent matches, `exclude`/`boost`/`feedback`, and `explain` per item.
- `src/context-conventions.mjs`: counted conventions with confidence, and `suggestPlacement`.

### Measured (test/retrieval-benchmark.test.mjs via `npm test`; numbers are the test diagnostics)
The baseline is a verbatim copy of the 508d554 ranker, run on the same v4 index. The comparison isolates ranking; it does not compare index versions.
- Standard set (20 queries, 4 repos including `fixtures/native-nest`): recall@5 0.903 -> 0.903; MRR 0.975 -> 0.963; symbol recall@5 0.816 -> 0.829. Dev split recall@5 0.880 -> 0.843 (worse); held-out test split 0.921 -> 0.952.
- Hard set (14 queries, labels committed in 9927a53 before measurement): recall@5 0.723 -> 0.757; MRR 0.842 -> 0.838. By category: DI-transitive 0.723 -> 0.920; distractor 1.000 -> 1.000; north-star 0.667 -> 0.667 (bounded at 0.833 with 6 relevant files); paraphrase 0.567 -> 0.467 (worse).
- Simulated feedback round: 3 hard queries had labelled symbols missing from the top 5. Feeding those names back as `feedback.unresolved` raised recall@5 from 0.111 to 0.889. These names are oracle-supplied, so this shows the mechanism works, not end-to-end repair.
- Context recall (all returned items, up to 12) is 1.000 for both rankers on most queries. The fixtures have 14 to 25 files, so this metric is saturated and shows nothing here.
- 1000-file synthetic chain: cold index about 1.2 to 2.2 s, warm about 0.6 s and ranking about 0.2 s on the development machine. This is a sanity bound, not a performance claim.

### Known weaknesses (measured, not fixed)
- Paraphrase: there are no synonyms or embeddings. "charge the customer's card" does not reach `PaymentsService.authorize`, and the new ranker is worse than the baseline on that query (recall@5 0.5 -> 0.0).
- One dev query regresses ("Create an invoice for a customer and email it to them", RR 1.0 -> 0.25). Investigated cause: "email" is a verb in the prompt but a field name in `Customer` types, and type files referenced by many members accumulate PageRank mass (hub effect). We tried log in-degree damping. It helped the hard set but hurt the dev split, so it was rejected; the hard set is not used for tuning.
- The secret-word name filter drops legitimate identifiers such as `CardToken`, and the path filter drops files such as `card-token.ts`. Security is preferred over recall here.
- The benchmark is small (34 queries, 5 small repositories) and was written by the same team as the ranker. Treat these numbers as regression guards, not evidence of general retrieval quality.

### Vocabulary bridging (paraphrase) and production checks

**Evidence beyond identifiers.** Each symbol can now carry a first-sentence JSDoc summary in `doc`. The summary is at most 160 characters; quoted text, code spans, URLs and secret-looking text are removed. Decorator routes are recorded as `route`/`httpMethod` from string literals, path characters only. Enum members are indexed as well. The benchmark fixtures carry almost no JSDoc, so the effect of `doc` is **not measured**.

**Query expansion.** `expandQuery(provider, prompt)` (`src/context-expansion.mjs`) asks a provider for at most 12 identifier-like terms and validates them strictly. Results are cached in memory by prompt hash and provider/model identity. When no provider is passed it falls back to the lexicon, deterministically. Callers pass the terms to retrieval as `rankRepository(..., {expansion})`, at weight 0.5 against 1.0 for literal terms. Only a frozen provider double tests it; **model-driven expansion quality is unmeasured**.

**Lexicon.** The built-in lexicon is 24 small groups of general software and commerce synonyms. It is on by default at weight 0.3 (`lexicon:false` disables it). It was enabled because doc evidence and expansion could not lift the paraphrase dev split. On that split (9 queries, labels committed in c5bed2e before measurement), recall@5 went 0.259 -> 0.852 and the standard set was unchanged. Only after that decision was the held-out hard paraphrase category measured: recall@5 0.567 (baseline) -> 0.867, MRR 0.557 -> 0.800. Hard overall became recall@5 0.723 -> 0.900 and MRR 0.842 -> 0.893; DI-transitive MRR fell 1.000 -> 0.900.

**Contamination disclosure.** The lexicon was written by the same author who wrote both paraphrase query sets, after reading them. Several entries ("authorize", "capture", "hold", "parcel", "text") bridge exactly the vocabulary of those queries. The paraphrase numbers are therefore optimistic and do not show how the lexicon generalises to unseen repositories.

**Cross-framework (Fastify, 6 held-out queries, labels committed in 2e9066d first).** recall@5 0.736 -> 0.736; MRR 0.833 -> 0.750 (worse). "Throttle clients that send too many requests" scores 0 with both rankers.

**1200 generated files** (the `MAX_FILES` limit), measured on the Windows development machine:
- cold index about 2.0 s
- warm (nothing changed) about 1.0 s
- leaf edit about 1.25 s (1 file re-extracted)
- root DTO edit about 1.4 s (1177 files re-extracted)
- ranking about 0.23 s

Any re-extraction rebuilds the whole in-memory program, so a one-file edit costs close to a cold run; only checker extraction is skipped. Two independent cold runs over identical content give byte-identical cache files.

### Independent evaluation, incremental checker work and filter precision

**Headline.** This is measured on 18 held-out queries that the coordinator labelled without seeing the ranker or the lexicon (`fixtures/independent-labels`, evaluation only, never tuned on).

| Ranker | recall@5 | MRR | symbol recall@5 |
| --- | --- | --- | --- |
| 508d554 baseline | 0.644 | 0.665 | 0.667 |
| current, with lexicon | 0.796 | 0.825 | 0.787 |
| current, lexicon off | 0.676 | 0.665 | 0.704 |

The first run (at c9a3d6a) gave recall@5 0.782 and MRR 0.797 for the new ranker. The later general fixes below were validated on dev only. Most of the gain comes from the lexicon. The remaining misses are verb-to-capability gaps: for "Block suspicious transactions…" the risk service is never reached, and for "Chase customers whose bills are late" the overdue job is never reached. Neither shares words with any identifier or lexicon entry. For those, the intended bridge is `retrieveProjectExpanded(index, prompt, {provider})`: with a provider, model terms are primary and the lexicon is off. That path is exercised only with a frozen provider double.

**General fixes (dev-validated, neutral on dev):**
- The stemmer now agrees on base and inflected forms (cached/cache, priced/price).
- Router, hook and plugin evidence for non-decorator frameworks: `x.get('/path')`, `addHook` from a closed hook list, and `register`/`use` identifiers.
- File-level call edges from module-level code, such as router registrations and private helpers.

The first two were found by inspecting Fastify failures, so the Fastify set (now recall@5 1.000) is no longer clean held-out data.

**May-impact incremental indexing.** Each import SCC is keyed on its members' content plus the API closure of its dependencies. The API hash covers indexed declarations and the printed types of exported values. A body-only edit therefore re-extracts only the edited file. Within a process, SourceFiles and the previous `ts.Program` are reused, and a cache this process wrote is not re-parsed. Timings on 1200 generated files (Windows dev machine, test run alone):

| Run | Time | Files re-extracted |
| --- | --- | --- |
| Cold | 1.01 s | all |
| Warm, nothing changed | 0.28 s | 0 |
| Leaf edit | 0.50 s | 1 |
| Leaf edit, fresh process | 0.56 s | 1 |
| Root body-only edit | 0.50–0.53 s | 1 |
| Root API edit | 0.75 s | 1177 |
| Ranking | 0.18 s | – |

A leaf edit costs the warm-run fixed work (listing, reading, hashing: about 0.3 s) plus about 0.2 s, because the checker is rebuilt. That is not well under warm. Per-phase timings are in `stats.timings`.

**Secret filter precision.** PascalCase type-level declaration names may contain "token" or "secret", for example `CardToken`, `TokenBucket` and `SecretRotationPolicy`. Values, CONSTANT_CASE names, camelCase functions, fields and parameters, literals, env access and credential words are still rejected. A test assembles fake secret-shaped values at runtime and proves none of them reaches the index, so no scanner-matching literal exists in the source.
