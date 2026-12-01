# Workflow gallery

For the three end-to-end visual, native and browser application journeys, see the [advanced showcases](../README.md#advanced-showcases). This gallery contains the executable standalone policy modules used by showcase 01.

Open the workflow JSON in A8N. These examples use typed field mappings, arithmetic, compound conditions and multiple response paths. Each includes eight acceptance fixtures.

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

<p align="center"><img src="../docs/assets/examples/inventory-allocation.svg" width="840" alt="Inventory allocation: 15 nodes, 4 decision paths, eight fixtures."></p>

Subtract reserved units from on-hand stock before allocation. Return a backorder recommendation when stock is insufficient and recommend replenishment at or below the reorder point.

Request:

```json
{"quantity":13,"onHand":20,"reserved":3,"reorderPoint":4}
```

Response (200):

```json
{"decision":"allocate-and-reorder","allocated":13,"remaining":4,"reorderPoint":4}
```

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

[Open workflow JSON](inventory-allocation/workflow.json) · [Acceptance fixtures](inventory-allocation/fixtures.json)

## Incident triage

<p align="center"><img src="../docs/assets/examples/incident-triage.svg" width="840" alt="Incident triage: 16 nodes, 5 decision paths, eight fixtures."></p>

Route outages or security signals to P1 before evaluating impact, elapsed time and enterprise escalation. A negative SLA balance means overdue.

Request:

```json
{"affectedUsers":500,"elapsedMinutes":20,"outage":false,"securitySignal":true,"enterprise":false}
```

Response (200):

```json
{"priority":"P1","queue":"incident-response","targetMinutes":15,"elapsedMinutes":20,"slaRemainingMinutes":-5,"affectedUsers":500}
```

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

[Open workflow JSON](incident-triage/workflow.json) · [Acceptance fixtures](incident-triage/fixtures.json)

## Purchase approval

<p align="center"><img src="../docs/assets/examples/purchase-approval.svg" width="840" alt="Purchase approval: 17 nodes, 5 decision paths, eight fixtures."></p>

Calculate cost in bounded integer cents. Reject self-approval and budget overruns before applying the manual-review threshold of 1,000,000 cents or an unverified vendor.

Request:

```json
{"quantity":100,"unitCostCents":10000,"budgetCents":2000000,"vendorVerified":true,"selfApproval":false}
```

Response (200):

```json
{"decision":"manual-review","totalCents":1000000,"projectedRemainingCents":1000000}
```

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

[Open workflow JSON](purchase-approval/workflow.json) · [Acceptance fixtures](purchase-approval/fixtures.json)

The SVG cards summarize policy stages and outputs; the flowcharts show decision order. Neither reproduces every canvas node. These policies are examples, not production defaults. They return decisions without changing inventory, dispatching incidents or approving purchases. Derive caller identity, stock, budget and vendor status from trusted services before using the rules in an application.

## More examples

[Discount](discount/workflow.json) · [Boolean branching](control-flow/workflow.json) · [Composite conditions](composite-flow/workflow.json) · [Typed contracts](contextual/contract.json)

<p align="center"><img src="../docs/assets/discount-replay.svg" width="840" alt="Recorded discount workflow: input 1200 returns 1200; input 1500 returns 1350 after discount."></p>

Discount results recorded from candidate `217b0be4` with threshold 1500. See the [matching fixtures](discount/fixtures-threshold-1500.json).

## Tests

From a development checkout with dependencies installed:

```sh
node --test test/example-workflows.test.mjs
```

The three advanced examples test both emitted languages, deterministic generation, and missing or incorrectly typed numeric inputs. Well-typed values outside the policy bounds return an explicit response; missing or incorrectly typed fields are rejected by the native runtime. Live n8n parity for these examples has not been established.
