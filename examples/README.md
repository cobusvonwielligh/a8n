# Workflow gallery

Real, editable workflows for the bounded A8N compiler. Each advanced recipe has eight independent acceptance fixtures and generates JavaScript and strict TypeScript.

| Workflow | Nodes | Decision paths |
| --- | ---: | ---: |
| [Inventory allocation](inventory-allocation/workflow.json) | 15 | 4 |
| [Incident triage](incident-triage/workflow.json) | 16 | 5 |
| [Purchase approval](purchase-approval/workflow.json) | 17 | 5 |

Open any workflow JSON in the A8N canvas, or build and verify locally:

```sh
a8n check examples/inventory-allocation/workflow.json
a8n build examples/inventory-allocation/workflow.json
a8n verify examples/inventory-allocation/workflow.json --fixtures examples/inventory-allocation/fixtures.json
```

## Inventory allocation

Compute available units after reservations. Reject invalid counts, recommend backorder when stock is insufficient, and flag replenishment when the projected balance reaches the reorder threshold.

```mermaid
flowchart LR
    A[Order request] --> B{Valid counts?}
    B -->|No| C[400 Invalid]
    B -->|Yes| D[Available = on hand minus reserved]
    D --> E{Enough stock?}
    E -->|No| F[409 Backorder]
    E -->|Yes| G[Compute remaining stock]
    G --> H{Reorder threshold?}
    H -->|Yes| I[Allocate and reorder]
    H -->|No| J[Allocate]
```

[Workflow](inventory-allocation/workflow.json) · [Fixtures](inventory-allocation/fixtures.json)

## Incident triage

Evaluate outage and security signals before impact, age and enterprise escalation. Return the recommended priority, queue and remaining SLA time. A negative time budget means overdue.

```mermaid
flowchart LR
    A[Incident] --> B{Valid metrics?}
    B -->|No| C[400 Invalid]
    B -->|Yes| D{Outage or security?}
    D -->|Yes| E[P1 Incident response]
    D -->|No| F{Major impact or age?}
    F -->|Yes| G[P2 Engineering]
    F -->|No| H{Enterprise and age?}
    H -->|Yes| I[P3 Priority support]
    H -->|No| J[P4 Standard support]
```

[Workflow](incident-triage/workflow.json) · [Fixtures](incident-triage/fixtures.json)

## Purchase approval

Calculate cost in bounded integer cents, prevent self-approval, reject budget overruns, and route high-value or unverified-vendor requests to manual review.

```mermaid
flowchart LR
    A[Purchase request] --> B{Valid amounts?}
    B -->|No| C[400 Invalid]
    B -->|Yes| D[Calculate total cents]
    D --> E{Self approval?}
    E -->|Yes| F[403 Blocked]
    E -->|No| G{Within budget?}
    G -->|No| H[409 Over budget]
    G -->|Yes| I{High value or unverified vendor?}
    I -->|Yes| J[Manual review]
    I -->|No| K[Recommend approval]
```

[Workflow](purchase-approval/workflow.json) · [Fixtures](purchase-approval/fixtures.json)

These are illustrative policy engines, not transactional integrations. They return recommendations and never reserve stock, dispatch incidents, approve real purchases or authenticate caller assertions. Integrate with trusted application services for those effects. Policies and SLA thresholds are examples, not production defaults. The diagrams summarize decision paths rather than every canvas node.

## More examples

[Discount](discount/workflow.json) · [Boolean branching](control-flow/workflow.json) · [Composite conditions](composite-flow/workflow.json) · [Typed contracts](contextual/contract.json)

Run `node --test test/example-workflows.test.mjs` from a development checkout with dependencies installed. This verifies both generated languages, determinism and missing/wrong-type inputs; it does not establish live n8n equivalence.
