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
