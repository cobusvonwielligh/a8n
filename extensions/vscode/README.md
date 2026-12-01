<p align="center"><img src="marketplace-icon.png" width="128" alt="A8N green ribbon logo"></p>

# A8N | Contextual JS/TS Workflow Studio

**Context-aware workflow studio.**

A8N is a local-first workflow studio. The extension bundles its compiler and starter workflow. You do not need a separate CLI install, AI key, Docker or n8n server to try it.

## Get started

1. Install [Node.js 22+](https://nodejs.org/en/download) and restart VS Code if required.
2. Open a trusted local project folder and select the A8N activity-bar icon.
3. Click **Create starter workflow**, then **Open workflow canvas**.
4. Edit a node, run with sample input, and choose **Generate code** in the canvas.

## Workspace tools

- Configure an optional AI provider and compose workflow prompts.
- Edit node parameters, positions and connections with revision checks and backups.
- Compare changes, undo the last canvas edit and compile supported nodes.
- Connect a dedicated n8n sandbox when full editor integration is needed.

A8N protects API keys in VS Code SecretStorage. AI requests may include prompt history and workflow data; review before sending. The extension targets trusted single-folder desktop workspaces. Native compilation is limited to the documented node subset.

[Installation guide](https://github.com/cobusvonwielligh/a8n/blob/main/docs/INSTALL.md) · [Source and documentation](https://github.com/cobusvonwielligh/a8n) · [Report an issue](https://github.com/cobusvonwielligh/a8n/issues)

## Extension identifier

`a8nexus-dev.a8nexus-workflow-studio` ([Marketplace listing](https://marketplace.visualstudio.com/items?itemName=a8nexus-dev.a8nexus-workflow-studio)).

## Project context and AI setup

Detect known technologies from repository metadata, or choose the stack manually. Select a generated adapter (Express, Fastify, Next.js, Hono, React, Vue or Svelte), or core library output. Explicit output requirements in a successful prompt (for example, `in the context of React using TypeScript`) override defaults for that workflow. React hooks, Vue composables and Svelte controllers accept an existing API transport; they do not bundle the server workflow or invent an endpoint. JSX/TSX component generation is not supported. Other detected technologies influence design guidance only. Save optional system instructions before sending. The compiler's deterministic constraints remain in force. Use AI provider setup and Test before your first request. Local Ollama needs no API key; hosted APIs normally require their own credentials. Review generated handlers and mount them in your application; authentication and request limits remain the host's responsibility.

## Prompt workflow

Use Test to exercise a bundled workflow without sending your project. Single role is recommended for the first prompt; team review adds independent generated fixtures and can fail even when connectivity succeeds. The sidebar Send action uses an inline data-sharing disclosure rather than a repeated modal. Review the actual activity events and errors in the composer. Local Prettier is used when available in a trusted project. Advanced tools and project context remain expandable.

## Advanced showcases

[Commerce operations control plane · Typed checkout and fulfillment · Browser application upgrade](https://github.com/cobusvonwielligh/a8n#advanced-showcases). Follow the examples from visual execution through native contract review, missing-binding warnings and reviewed browser persistence. Incomplete integrations remain read-only; resolve the indicated contracts and regenerate before applying.

## v0.5.4 workbench refinements

Middle-drag either graph to pan without moving nodes. Reset restores the viewport. The prompt and compact Review & Apply card stay in the sidebar; generated text uses a separate editor group where available. New contextual companion modules use a repository-aware `.a8n.ts` / `.a8n.js` / `.a8n.mjs` suffix. Existing source files, explicit plan paths and standalone artifact names remain unchanged.

## v0.5.3 studio and execution replay

Theme-aware prompt, section and node accents; grouped inspector parameters; replay of compiler-observed local execution paths. The verified legacy React BMI application can also receive a reviewed browser-local five-minute BMI check and main-page alert. No background server scheduler or general component editing is implied.

## v0.5.2 model output recovery

Native integration retries truncated model output automatically with a compact plan and increased output budget. If the provider rejects the budget, A8N retries with its defaults. Existing project evidence and explicit review are preserved.

## v0.5.1 recovery

The composer automatically retries a standalone E2931 refusal as a reviewed native integration, using existing project contracts. Missing contracts are reported without replacing the workflow or inventing services. Review and apply remain explicit.

## v0.5.0 capabilities

Version 0.5.0 adds reviewed native JavaScript integration, inline file-level code review, resizable node inspection with bounded recorded remote output, and explicit local IndexedDB scaffolds for React, Vue and Svelte. Existing typed service contracts are still required for external side effects. Browser-local persistence is not a hosted database. Automatic call-site wiring, popup-free setup, local intermediate traces and full three-pane editing are not yet proven complete. Arbitrary component generation is unsupported. See the [v0.5.0 release scope](https://github.com/cobusvonwielligh/a8n/blob/main/docs/RELEASE-0.5.0-SCOPE.md).

## Execution console

Run supported workflows locally or trigger a linked, published n8n webhook in a dedicated sandbox. Inspect recorded execution details and request remote cancellation where supported. See [brand identity](https://github.com/cobusvonwielligh/a8n/blob/main/docs/BRAND.md).

The extension keeps recommended/custom setup, provider/model and API-key entry, n8n sandbox connection and model-test consent inside the A8N sidebar. Keys remain in VS Code SecretStorage, not webview persistence. The complete popup-free workflow is still subject to installed-extension acceptance.

The extension also provides a bounded workspace-relative JSON browser for selecting workflows and acceptance fixtures, with explicit local destination selection for n8n adoption. Sidebar push, merge and conflict approval remain explicit and inline. Canvas build-output recovery and remote execution-stop consent also use inline confirmation. Full popup-free operation still requires installed-extension proof.
