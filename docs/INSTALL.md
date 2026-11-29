# Install A8N

## VS Code

Install directly from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=a8nexus-dev.a8nexus-workflow-studio), or use `code --install-extension a8nexus-dev.a8nexus-workflow-studio`. The VSIX steps below are an alternative for local or offline installation.

1. Install [Node.js 22+](https://nodejs.org/en/download) and [VS Code 1.95+](https://code.visualstudio.com/download).
2. Download `a8n.vsix` from [GitHub Releases](https://github.com/cobusvonwielligh/a8n/releases) when a release is available. Alternatively, download the `a8n-build-node-22` artifact from a successful [CI run](https://github.com/cobusvonwielligh/a8n/actions/workflows/ci.yml) and extract it.
3. In VS Code, open Extensions, select the menu and choose **Install from VSIX**. Or run `code --install-extension ./a8n.vsix`.
4. Open a trusted local project folder, click the A8N icon, and create the starter workflow.

The extension bundles its own engine; no npm install is required. Node.js is still required on the extension host's PATH.

## CLI

Download the versioned `a8nexus-*.tgz` from Releases or the CI artifact's `proof/` folder, then run `npm install -g ./a8nexus-<version>.tgz`, replacing `<version>` with the downloaded version. Check `a8n --version` and run `a8n start` in your project.

## Optional connections

Use **AI provider setup** to select a provider, model ID and API key. Existing environment keys or VS Code SecretStorage can be reused or replaced. Hosted API usage is separate from chat subscriptions. For a key-free local option, install Ollama, pull a model and keep the local service running. Click **Test** before generating; this asks the selected model to revise a bundled example and verifies its compiled behavior. No project data is sent; API charges may apply. Use the recommended single role first. Send from the sidebar directly, after reviewing the inline data-sharing disclosure. Configure the per-request deadline in **A8N: Model Timeout Seconds** (default 180). Use **Connect sandbox** for an existing dedicated n8n instance. Neither connection is required for local compilation.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| Node.js unavailable | Install Node.js 22+; restart VS Code so the extension host receives the updated PATH. |
| Starter file exists | Select the existing workflow or open a different folder. A8N does not overwrite it. |
| Workflow changed | Refresh the canvas and review the current revision before editing. |
| API authentication or quota | Check the configured provider, key and account limits. |
| Unsupported node | Keep the editable draft and review the compiler diagnostic. |

## Publisher setup

The published extension identifier is `a8nexus-dev.a8nexus-workflow-studio`. Keep it unchanged for updates.

GitHub Releases are created automatically after successful CI on main. Marketplace publication can use Microsoft Trusted Publishing with GitHub Actions OIDC. No PAT or stored publishing secret is needed.

1. In [Marketplace publisher management](https://marketplace.visualstudio.com/manage), open publisher `a8nexus-dev` and select **Trusted Publishing**.
2. Create a policy named `A8N release` for repository owner `cobusvonwielligh`, repository `a8n`, workflow `release.yml`, environment `marketplace`.
3. In GitHub repository settings, configure the `marketplace` environment to allow main only and optionally require a reviewer.
4. Run **Release A8N** from main with its successful CI run ID and select publish_marketplace. This publishes the tested VSIX, not a rebuilt package.
5. After verifying the first trusted publish, optionally set the repository Actions variable `A8N_AUTO_PUBLISH_MARKETPLACE` to `true`. Future successful main CI runs can then publish to the Marketplace automatically. Do not enable automatic publishing until the policy is ready.

See the [official publishing guide](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#publish-with-github-actions-and-trusted-publishing). Manual VSIX upload remains available.

## Project-local formatting

In a trusted VS Code workspace A8N uses the installed project-local Prettier (if present) before writing generated JS/TS and calculating artifact hashes. It honours project configuration and EditorConfig, does not download a formatter, and preserves source-map line references. Project formatter configuration/plugins can execute local code; disable **A8N: Format With Project Prettier** if not desired. CLI formatting is explicit: `a8n build workflow.json --format auto` or `--format prettier` (requires installation). A formatting error stops the build before replacing existing files.

## Execution console

Open Execute in the workflow canvas. Local native code evaluates the current compiler-compatible graph against JSON input with no model or n8n connection. Linked n8n mode triggers a reviewed, published, static unauthenticated POST webhook in a dedicated sandbox; no automatic deployment or publication. Enable Live monitoring to refresh recent execution metadata every four seconds. Select an execution ID and Inspect to view available node states and output. Stop requests the public cancellation endpoint only for running/waiting executions owned by the linked workflow; a compatible server version and permissions are required. Refresh to confirm cancellation; completed side effects are not undone. No destructive deletion fallback. Local deterministic runs are synchronous and normally complete immediately.

## Context intelligence

Open A8N in a trusted Git workspace. The project index records exported declarations and architecture evidence. The composer can inspect relevant files locally before submission. Use Native project integration to generate a typed service orchestration preview. Review code, Apply or Discard. The v1 engine creates a single file; v2 supports multi-file previews, revision-checked apply/update, rollback and typed graph editing. Open applied native graph imports representable tracked TypeScript edits. No source is replaced without review. Actual delivery, payment or persistence depends on real project service implementations, not on a payload or a successful typecheck. See [Context research](CONTEXT-RESEARCH.md).

### Native integration lifecycle

`a8n integration status` lists tracked v2 integrations. `a8n integration update --stdin` accepts `{plan}` and previews changes; with `--yes`, supply `{plan,revision}` from that preview. `a8n integration rollback --stdin --yes` accepts `{revision}` and refuses files changed since apply. `a8n integration discard --stdin` accepts an unapplied revision. In VS Code, Integration status opens the tracked state and the last successful v2 application exposes an explicit rollback button for that session. Native planning is cancellable; no model request is necessary to inspect status or roll back. Pending combined verification.
