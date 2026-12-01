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

**Current source version:** v0.5.2 · Check Releases for published packages. See [supported capabilities](docs/STATUS.md), [release scope](docs/RELEASE-0.5.0-SCOPE.md) and [Releases](https://github.com/cobusvonwielligh/a8n/releases).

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
