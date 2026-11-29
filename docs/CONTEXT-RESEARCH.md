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
