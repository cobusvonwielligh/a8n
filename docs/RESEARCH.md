# A8N — Research and implementation decisions

Research informed architecture, not copied code. Publicly accessible repositories may have license terms that differ from MIT; independently implement the required functionality and review dependencies before distribution.

| Reference | Adopted design idea | Decision |
|---|---|---|
| [n8n-to-code](https://github.com/TheDistanceHQ/n8n-to-code) | Inline simple nodes and separate compiler concerns from integrations | Strict native subset; do not import GPL-licensed compiler or original n8n node runtime |
| [n8n-as-code](https://github.com/EtienneLescot/n8n-as-code) and [CLI](https://github.com/EtienneLescot/n8n-as-code/blob/main/packages/cli/README.md) | Explicit Git-like push/pull, schema-aware authoring, conflict detection | Independently implemented local/remote hashes, diff and explicit resolution |
| [n8n-transpiler](https://github.com/c4snipes/n8n-transpiler) | Intermediate representation, round-trip property tests | Structured tree IR and round-trip fixtures; reverse compilation deferred |
| [n8n Workflow SDK](https://github.com/n8n-io/n8n/tree/master/packages/%40n8n/workflow-sdk) | Typed workflow construction/validation | Planned optional SDK frontend; no SDK dependency yet |
| [n8n API](https://docs.n8n.io/api/) and [authentication](https://docs.n8n.io/api/authentication/) | Official control plane | Public REST only, separate editor login |
| [n8n MCP](https://docs.n8n.io/advanced-ai/mcp/accessing-n8n-mcp-server/) | Agent-driven creation and execution on supported versions | Planned protocol integration; negotiate tools dynamically instead of assuming names |
| [VS Code workspace trust](https://code.visualstudio.com/api/extension-guides/workspace-trust), [webviews](https://code.visualstudio.com/api/extension-guides/webview), [common capabilities](https://code.visualstudio.com/api/extension-capabilities/common-capabilities) | Trust gates, scoped webview CSP and SecretStorage | Trusted local desktop extension with minimal sidebar and external real editor |
| [n8n Sustainable Use License](https://docs.n8n.io/sustainable-use-license/) | Separate runtime license | User-managed n8n instance; no redistribution or hosted multi-tenant service in this prototype |

Research is not a compatibility certification. The actual n8n instance version and node contracts must be tested against a pinned image before publishing a stable release. The project name has not been cleared for npm, trademarks or extension marketplace use.
