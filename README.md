<p align="center">
  <img src="extensions/vscode/marketplace-icon.png" width="128" alt="A8N icon">
</p>

# A8Nexus

**Intelligence, compiled.**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![CI](https://github.com/cobusvonwielligh/a8n/actions/workflows/ci.yml/badge.svg)](https://github.com/cobusvonwielligh/a8n/actions/workflows/ci.yml)

A8N turns supported editable n8n workflows into deterministic native code and can plan typed orchestration against existing project services. Start locally, inspect repository context, add AI when needed, and review generated code before shipping.

Context-aware native workflow studio, editable native orchestration and bidirectional tracked-source synchronization. See [Releases](https://github.com/cobusvonwielligh/a8n/releases) for published, verified packages.

## Install

**Requirements:** VS Code 1.95+ for the extension and [Node.js 22+](https://nodejs.org/en/download). No Docker, n8n server or AI key is needed for the starter.

| Interface | Installation |
| --- | --- |
| VS Code | Install [A8N from the Marketplace](https://marketplace.visualstudio.com/items?itemName=a8nexus-dev.a8nexus-workflow-studio). Alternatively:  Get `a8n.vsix` from [Releases](https://github.com/cobusvonwielligh/a8n/releases) when available, or download a successful [CI build](https://github.com/cobusvonwielligh/a8n/actions/workflows/ci.yml). In VS Code choose **Extensions > Install from VSIX**. |
| CLI | Get the versioned `a8nexus-*.tgz` from the same release or CI build. Run `npm install -g ./a8nexus-<version>.tgz`, replacing `<version>` with the downloaded version. |

CI downloads require a GitHub account. Extract the `a8n-build-node-22` ZIP first; the CLI archive is inside `proof/`.

## Quick start

### VS Code

1. Open a trusted local project folder and select **A8N** in the activity bar.
2. Click **Create starter workflow**, or select your own workflow JSON.
3. Open the workflow canvas, edit a node and click **Compile**.

Choose detected or manual project context, a framework adapter and an optional custom system prompt. Explicit prompt requirements such as `in the context of React using TypeScript` take precedence for that workflow. The standalone compiler supports Express, Fastify, Next.js, Hono, React, Vue and Svelte adapters in JS/TS; frontend adapters use caller-provided transport and do not generate full UI components. Native repository integration still requires verified TypeScript declarations. Configure an AI provider and use Test before sending your first prompt. Connect a dedicated n8n sandbox when needed. Secrets are stored in VS Code SecretStorage.

### Terminal

```sh
a8n start
a8n check workflow.json
a8n build workflow.json
```

The starter never replaces an existing workflow. To use an existing file, run `a8n workspace select workflow.json`.

## How it works

```mermaid
flowchart LR
    A[Prompt or local workflow] --> B[Editable n8n graph]
    B --> C[Deterministic compiler]
    C --> D[Native TypeScript]
    D --> E[Acceptance tests]
    B <--> F[Optional n8n sandbox]
```

The [CI pipeline](https://github.com/cobusvonwielligh/a8n/actions/workflows/ci.yml) captures real onboarding, sidebar and canvas screenshots in its `installed-canvas-evidence` artifact.

## Documentation

- [Installation and troubleshooting](docs/INSTALL.md)
- [CLI, AI models and n8n integration](docs/USAGE.md)
- [Supported workflows and limitations](docs/STATUS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Brand identity and artwork](docs/BRAND.md)
- [Verification](docs/PROOF.md)
- [v0.3.0 release scope and gates](docs/RELEASE-0.3.0.md)
- [Changelog](CHANGELOG.md)

A8N is experimental. Native compilation supports the documented node subset only. Review workflow data before sending it to an AI provider; use dedicated n8n sandboxes. MIT license; n8n is separately licensed.
