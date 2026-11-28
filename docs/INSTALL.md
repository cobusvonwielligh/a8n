# Install A8N

## VS Code

Install directly from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=a8nexus-dev.a8nexus-workflow-studio), or use `code --install-extension a8nexus-dev.a8nexus-workflow-studio`. The VSIX steps below are an alternative for local or offline installation.

1. Install [Node.js 22+](https://nodejs.org/en/download) and [VS Code 1.95+](https://code.visualstudio.com/download).
2. Download `a8n.vsix` from [GitHub Releases](https://github.com/cobusvonwielligh/a8n/releases) when a release is available. Alternatively, download the `a8n-build-node-22` artifact from a successful [CI run](https://github.com/cobusvonwielligh/a8n/actions/workflows/ci.yml) and extract it.
3. In VS Code, open Extensions, select the menu and choose **Install from VSIX**. Or run `code --install-extension ./a8n.vsix`.
4. Open a trusted local project folder, click the A8N icon, and create the starter workflow.

The extension bundles its own engine; no npm install is required. Node.js is still required on the extension host's PATH.

## CLI

Download the versioned `a8nexus-*.tgz` from Releases or the CI artifact's `proof/` folder, then run `npm install -g ./a8nexus-0.1.7.tgz`. Check `a8n --version` and run `a8n start` in your project.

## Optional connections

Use **AI provider setup** to select a provider, model ID and API key. Existing environment keys or VS Code SecretStorage can be reused or replaced. Hosted API usage is separate from chat subscriptions. For a key-free local option, install Ollama, pull a model and keep the local service running. Click **Test** before generating; this sends a minimal request without project data and may incur a small charge. Configure the per-request deadline in **A8N: Model Timeout Seconds** (default 180). Use **Connect sandbox** for an existing dedicated n8n instance. Neither connection is required for local compilation.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| Node.js unavailable | Install Node.js 22+; restart VS Code so the extension host receives the updated PATH. |
| Starter file exists | Select the existing workflow or open a different folder. A8N does not overwrite it. |
| Workflow changed | Refresh the canvas and review the current revision before editing. |
| API authentication or quota | Check the configured provider, key and account limits. |
| Unsupported node | Keep the editable draft and review the compiler diagnostic. |

## Publisher setup

The intended Marketplace identifier is `a8nexus-dev.a8nexus-workflow-studio`, pending registration and availability. A maintainer must register or verify ownership of the publisher at [Marketplace publisher management](https://marketplace.visualstudio.com/manage), and configure an authorized publishing credential. Never place credentials in the repository or chat.

After merging a version bump to `main`, successful push CI automatically triggers **Release A8N**. To run it manually, provide a successful CI run ID for that same commit. It publishes the tested VSIX, npm archive, checksums and actual UI screenshots to GitHub Releases. Optional Marketplace publishing requires the `marketplace` GitHub environment with a `VSCE_PAT` secret, scoped to the authorized publisher. Alternatively upload the tested VSIX manually in publisher management. Marketplace publication is not enabled by default.

See the [official publishing guide](https://code.visualstudio.com/api/working-with-extensions/publishing-extension).
