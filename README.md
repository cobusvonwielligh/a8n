<p align="center">
  <img src="extensions/vscode/marketplace-icon.png" width="128" alt="A8N icon">
</p>

<h1 align="center">A8Nexus</h1>

<p align="center"><strong>Context-aware workflow studio.</strong></p>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=a8nexus-dev.a8nexus-workflow-studio"><img alt="Install in VS Code" src="https://img.shields.io/badge/Install%20in%20VS%20Code-00A877?style=for-the-badge&logo=visualstudiocode&logoColor=white"></a>
</p>

<p align="center">
  <a href="https://github.com/cobusvonwielligh/a8n/releases"><img alt="Latest GitHub release" src="https://img.shields.io/github/v/release/cobusvonwielligh/a8n"></a>
  <a href="https://github.com/cobusvonwielligh/a8n/actions/workflows/ci.yml"><img alt="Main CI" src="https://github.com/cobusvonwielligh/a8n/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#advanced-showcases">Showcases</a> ·
  <a href="#examples">Examples</a> ·
  <a href="#documentation">Docs</a> ·
  <a href="https://github.com/cobusvonwielligh/a8n/issues">Issues</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/workflow-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/workflow-light.svg">
    <img src="docs/assets/workflow-dark.svg" width="840" alt="Prompt, visual graph, native JavaScript or TypeScript">
  </picture>
</p>

Design visual workflows in VS Code, compile them to standalone JavaScript or TypeScript, or plan typed orchestration around existing repository contracts. No n8n server is needed for standalone execution.

**Current source version:** v0.5.4 · Check Releases for published packages. See [supported capabilities](docs/STATUS.md), [release scope](docs/RELEASE-0.5.0-SCOPE.md) and [Releases](https://github.com/cobusvonwielligh/a8n/releases).

## Install

**Requirements:** VS Code 1.95+ for the extension and [Node.js 22+](https://nodejs.org/en/download). No Docker, n8n server or AI key is needed for the starter.

Install [A8N from the VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=a8nexus-dev.a8nexus-workflow-studio), or run:

```sh
code --install-extension a8nexus-dev.a8nexus-workflow-studio
```

<details>
<summary>Manual VSIX and CLI installation</summary>

Download `a8n.vsix` or the versioned `a8nexus-*.tgz` from [Releases](https://github.com/cobusvonwielligh/a8n/releases) when available, or a successful [CI build](https://github.com/cobusvonwielligh/a8n/actions/workflows/ci.yml).

- VS Code: **Extensions > Install from VSIX**.
- CLI: `npm install -g ./a8nexus-<version>.tgz` (substitute the downloaded version).

CI downloads require a GitHub account. Extract the `a8n-build-node-22` ZIP first; the CLI archive is inside `proof/`.

</details>

## Quick start

### VS Code

1. Open a trusted local project folder and select **A8N** in the activity bar.
2. Click **Create starter workflow**, or select your own workflow JSON.
3. Open **Canvas**, edit a node, and click **Run workflow** to test with sample data. Use **Generate code** in the canvas to inspect compiled output.

<details>
<summary>Project context, frameworks and AI setup</summary>

Choose detected or manual project context, a framework adapter and optional system instructions. Explicit prompt requirements such as `in the context of React using TypeScript` override workflow defaults.

- **Standalone:** Express, Fastify, Next.js, Hono, React, Vue and Svelte in JS/TS. Frontend adapters use caller-provided transport, not full UI components.
- **Native:** verified typed project contracts. Supports TypeScript and checked JS/JSDoc within documented contracts. Detection does not imply a dedicated generation target.
- **Optional AI:** configure a provider and use Test before your first prompt. Keys stay in VS Code SecretStorage.
- **Optional n8n:** connect a dedicated sandbox for reference execution and editing.

</details>

### Terminal

```sh
a8n start
a8n check workflow.json
a8n build workflow.json
```

The starter never replaces an existing workflow. To use an existing file, run `a8n workspace select workflow.json`.

## How it works

Compile a supported visual graph to standalone JS/TS, or plan typed orchestration against existing repository contracts and review changes before applying them. Bounded automatic source wiring supports the documented BMI application path; general automatic wiring is not claimed.

```mermaid
flowchart LR
    A[Prompt or local workflow] --> B[Editable n8n graph]
    B --> C[Deterministic compiler]
    C --> D[Native JS or TS]
    D --> E[Acceptance tests]
    B <--> F[Optional n8n sandbox]
    A --> G[Indexed repository contracts]
    G --> H[Typed native plan]
    H --> I[Review and approve]
```


## Examples

| Workflow | Policy |
| --- | --- |
| [Inventory allocation](examples/README.md#inventory-allocation) | Reservations, stock availability, replenishment |
| [Incident triage](examples/README.md#incident-triage) | Severity, escalation, SLA deadlines |
| [Purchase approval](examples/README.md#purchase-approval) | Budget, vendor checks, separation of duties |

Select a workflow JSON in A8N, then open the canvas. Each example has eight acceptance fixtures. The workflows return decisions; application services own the actual stock, incident and purchase operations.

[Browse examples, diagrams and test commands](examples/README.md).

## Documentation

| Start here | Reference |
| --- | --- |
| [Install & troubleshoot](docs/INSTALL.md) | [CLI, AI & n8n](docs/USAGE.md) |
| [Capabilities & limits](docs/STATUS.md) | [Architecture](docs/ARCHITECTURE.md) |
| [Extension UX](docs/EXTENSION-UX.md) | [Local persistence](docs/LOCAL-PERSISTENCE.md) |
| [Integration roadmap](docs/WORKFLOW-INTEGRATION.md) | [Verification](docs/PROOF.md) |

<details>
<summary>Project and release information</summary>

- [Brand identity](docs/BRAND.md)
- [Contributing](CONTRIBUTING.md)
- [v0.3.0 release scope](docs/RELEASE-0.3.0.md)
- [v0.5.0 release scope](docs/RELEASE-0.5.0-SCOPE.md)
- [Changelog](CHANGELOG.md)

</details>

A8N is experimental. Native compilation supports the documented node subset only. Review workflow data before sending it to an AI provider; use dedicated n8n sandboxes. MIT license; n8n is separately licensed.

---

## Advanced showcases

Three end-to-end journeys, from visual decision engines to existing application contracts and reviewed source integration. Open the linked fixtures in a disposable workspace; no production services are required.

### 01 · Commerce operations control plane

`VISUAL GRAPH` · `DETERMINISTIC JS/TS` · `LOCAL + n8n`

<p align="center"><img src="docs/assets/examples/commerce-control-plane.svg" width="840" alt="Three independent decision workflows for inventory, incidents and procurement, 48 nodes and 24 fixtures."></p>

Validate stock, calculate reservations and replenishment, triage operational incidents, and enforce purchasing policy. The three decision modules contain **48 nodes, 14 response paths and 24 acceptance fixtures**. Each is independently executable, not an automatically connected production system.

| Module | Responsibilities |
| --- | --- |
| [Inventory](examples/inventory-allocation/workflow.json) | Available stock, reservation checks, backorder, reorder |
| [Incident response](examples/incident-triage/workflow.json) | Compound boolean conditions, priority and SLA arithmetic |
| [Procurement](examples/purchase-approval/workflow.json) | Integer-cent costing, budget, segregation of duties |

```sh
a8n workspace select examples/inventory-allocation/workflow.json
a8n check examples/inventory-allocation/workflow.json
a8n build examples/inventory-allocation/workflow.json --out generated/inventory
a8n verify examples/inventory-allocation/workflow.json --fixtures examples/inventory-allocation/fixtures.json
```

<details>
<summary>Explore the complete visual, AI and execution journey</summary>

- In VS Code, edit typed fields and expressions, inspect node parameters, connect ports, reposition nodes, review the diff and undo changes. Middle-drag to pan without editing node coordinates; Reset restores the viewport. Run with the fixture body; follow the recorded execution arrows and replay the path. Untaken branches remain neutral.
- Change the output target to a supported JS/TS adapter; see the [framework matrix and host responsibilities](docs/STATUS.md). Use explicit input contracts ([example](examples/contextual/contract.json)), source maps, protected output directories and optional project formatting.
- With a configured provider, use Build a workflow or five-/ten-role review. Inspect relevant repository evidence and system instructions first; generated fixtures and review are additional checks, not proof of correctness. Generation supports cancellation and bounded repair.
- For a dedicated n8n sandbox, push or adopt an inactive draft, open the full editor, pull, inspect differences and reconcile conflicts. Explicitly publish the reviewed static webhook before triggering; inspect recorded runs and request stop when supported. No n8n dependency for local compilation.

```sh
node --test test/example-workflows.test.mjs test/execution.test.mjs
```

Reference parity is established separately for the [discount and control-flow fixtures](docs/PROOF.md), not claimed for these three policies. Decisions do not reserve real stock, dispatch incidents or authorize payments.

</details>

### 02 · Typed checkout and fulfillment

`REPOSITORY CONTEXT` · `NATIVE ORCHESTRATION` · `REVIEW + RECOVERY`

```mermaid
flowchart LR
    A[Typed order input] --> B[Existing pricing.quote]
    B --> C[Existing orders.save]
    C --> D[Typed order receipt]
    B -. missing contract .-> E[! Connection required]
    C -. missing contract .-> E
    E --> F[Review and reconnect]
    F -. regenerate .-> A
    classDef warning fill:#4b3921,stroke:#d5b477,color:#fff
    class E,F warning
```

Reuse the application's real price and repository contracts instead of creating parallel business logic. A8N retrieves declarations, verifies arguments and return types, emits the native handler and produces a reviewed patch. A missing repository now yields a read-only incomplete graph with warning nodes and, where independently verified, a typechecked prefix preview.

**Prompt:** Use my existing order contracts to quote the requested amount and coupon, save the order through the repository, and return the saved order.

<p align="center"><img src="docs/assets/examples/typed-checkout.svg" width="840" alt="Typed quote and order repository flow with an incomplete integration recovery path."></p>

[Open the complete native plan](examples/showcases/checkout.hono.plan.json) · [Hono fixture](fixtures/native-hono-real) · [Next.js fixture](fixtures/native-next-real)

<details>
<summary>Try the native integration lifecycle</summary>

```sh
node --test test/native-integration.test.mjs test/native-frontend.test.mjs test/native-bmi-project.test.mjs
```

These isolated tests build temporary Git projects, verify existing bindings, check call ordering and failure behavior, exercise source-to-graph recovery and roll back reviewed changes. The new partial-mode tests retain missing contracts without applying files.

To try the linked Hono plan manually, copy the fixture into a disposable directory, initialize Git, install its pinned dependencies, and pipe the linked JSON plan to `a8n integration preview --stdin` from that directory. Review the complete files, typecheck and revision before explicit Apply. Use `a8n integrate --stdin --yes --partial --tag-generated` for AI planning with a configured provider. The extension automatically tags new contextual companion modules before the language extension, e.g. `order.workflow.a8n.ts`; existing files and explicit plans retain their paths.

For the full pinned Hono and Next.js HTTP proofs (network dependency installation required):

```sh
A8N_REAL_RUNTIME=1 node --test test/native-web-real-runtime.test.mjs
```

Use the graph editor for verified native calls, guards and data ports. Native integrations support reviewed updates, source recovery, conflict checks and rollback. Express, Fastify, Hono, Next.js, NestJS, React, Vue, Svelte and framework-neutral functions have target-specific constraints; checked JavaScript/JSDoc is supported where documented. The application supplies service instances and actual HTTP registration. Fixture repository effects are simulated.

The incomplete graph cannot be executed or applied. Connect the indicated typed contract and regenerate from the retained prompt; a checked prefix is a review artifact, not a successful fulfillment.

</details>

### 03 · Browser application upgrade

`LOCAL DATABASE` · `FRONTEND STATE` · `REVIEWED SOURCE WIRING`

```mermaid
flowchart LR
    A[Existing BMI form] --> B[Validate existing record]
    B --> C[Calculate BMI]
    C --> D[IndexedDB snapshot]
    D --> E[Observable state and chart]
    E --> F[Delete and undo]
    G[Latest entered measurements] --> H[Five-minute page timer]
    H --> I[Main-page screening alert]
    classDef local fill:#163b31,stroke:#00a877,color:#fff
    class D,E,H local
```

The verified legacy React BMI application demonstrates two separate reviewed changes: replace legacy browser storage with atomic IndexedDB snapshots and state bindings, **or** add a five-minute monitor and main-page alert while preserving the current storage. Each targets the original pinned source revision; do not apply both independently generated patches to the same modified source.

<p align="center"><img src="docs/assets/examples/browser-upgrade.svg" width="840" alt="Two separate reviewed browser upgrades: local persistence or mounted-page monitor."></p>

[Original application and revision](docs/BMI-SOURCE-WIRING.md) · [Persistence architecture](docs/LOCAL-PERSISTENCE.md)

<details>
<summary>Try reviewed persistence, migration and scheduling</summary>

From the exact original app checkout with its pinned dependencies installed, preview one of these complete plans:

```sh
echo '{"version":1,"kind":"bmi-react-local"}' | a8n integration bmi-source-preview --stdin
echo '{"version":1,"kind":"bmi-react-monitor"}' | a8n integration bmi-source-preview --stdin
```

Review before applying. The first proposal connects the form, persistent ordered records, chart and undo. Migration runs only when the app opens against an uninitialized database; legacy bytes are retained. Transactions publish committed snapshots, reject conflicts and allow reload. The second proposal recalculates the latest entered measurements immediately and every five minutes while the page is mounted, cleans up its timer and shows an adult BMI screening alert at 30 or above. It is not a diagnosis or a background server scheduler.

For other projects, use a reviewed create-only IndexedDB scaffold with an existing indexed anchor. Select React, Vue or Svelte bindings in TS or JS as supported; supply a domain decoder and connect existing call sites. No remote database or cross-tab synchronization is invented.

```sh
node --test test/bmi-source-wiring.test.mjs test/native-bmi-project.test.mjs
```

The original-app [proof script](scripts/proof-bmi-source-wiring.mjs) separately checks the pinned compiler, production build, browser journey and source rollback. It requires an isolated original checkout, installed dependencies and Playwright Chromium. Rollback restores reviewed source bytes; it does not erase browser records.

</details>

<details>
<summary>Capability coverage across all three showcases</summary>

| Capability family | 01 | 02 | 03 |
| --- | :---: | :---: | :---: |
| Visual node editing, expressions, local run, path replay | ✓ | | |
| Standalone compiler, typed adapters, output protection | ✓ | | |
| Context detection, provider setup, prompt history, AI review | ✓ | ✓ | |
| n8n synchronization, reference verification, remote run inspection | ✓ | | |
| Typed service orchestration, native graph, partial contract recovery | | ✓ | ✓ |
| Reviewed patches, source synchronization, rollback | | ✓ | ✓ |
| Browser persistence, observable state, migration and conflict handling | | | ✓ |
| Bounded automatic application wiring and page lifecycle | | | ✓ |

The table maps capability families to the journey that demonstrates them; it is not a claim that every combination of provider, framework or n8n node is supported or tested. See [capabilities](docs/STATUS.md) and [verification](docs/PROOF.md) for exact boundaries.

</details>
