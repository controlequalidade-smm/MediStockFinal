# MediStock Architecture

## Purpose

This document defines the high-level architecture of MediStock and the non-negotiable boundaries between data integrity, business authority, and user interaction.

## System Layers

### 1) Database Layer (PostgreSQL / Supabase)

- Owns structural invariants and canonical data shape.
- Enforces domain constraints (status checks, numeric constraints, FK integrity).
- Protects restricted fields with triggers (requires RPC context flag for protected state writes).
- Persists stock ledger as append-only operational truth.

The database validates and blocks invalid writes, but does not decide business intent.

### 2) RPC Application Layer (Primary Business Authority)

- Owns business transitions and role/department authorization.
- Is the only authorized write path for requisition and transfer lifecycle states.
- Executes stock mutations exclusively through transfer engine flows.
- Ensures multi-entity atomicity (requisition + transfer + items + ledger).

All stateful operations must pass through RPCs.

### 3) UI Layer (Read + Intent)

- Reads projections and status.
- Presents allowed actions and lifecycle context.
- Emits user intent to RPC endpoints.

UI must not mutate protected business state directly.

## Core Components

### Requisition Engine

- Lifecycle orchestration for requisitions from draft to received.
- Approval stage may create transfer draft.
- Requisition fulfillment/receipt states are derived from transfer quantities, not manually authored.

### Transfer Engine

- Dispatch and receive operations over transfer headers/items.
- Drives stock movement (`transfer_out`, `transfer_in`) and updates requisition sync quantities.
- Supports partial operations with cumulative quantity semantics.

### Inventory Ledger

- Stock changes are persisted as immutable movement rows.
- Department stock and batch stock are derived/updated within RPC operations.
- Product current stock remains synchronized from department stock totals.

### Audit and Observability

- RPCs write operational audit events when available.
- Integrity checks and views detect workflow and ledger inconsistencies.
- Transition traces are expected for troubleshooting and compliance.

## Trust Boundaries

### Boundary A: UI -> RPC

- User actions are requests, not authoritative transitions.
- RPC validates auth, role, department scope, and transition preconditions.

### Boundary B: RPC -> DB

- RPC operates under guarded DB policies/triggers.
- Protected writes require RPC context (`app.state_machine_rpc = on`).

### Boundary C: DB Internal Integrity

- DB enforces final write validity even if caller is buggy.
- Invalid direct transitions and protected field writes must fail.

## Security Model Summary

- RLS controls data visibility and baseline write permissions.
- EXECUTE grants on RPC functions define allowed business operations.
- Legacy/unsafe RPC paths must be blocked or revoked from production roles.

## Design Principles

1. DB validates, RPC decides, UI observes.
2. State transitions are explicit and auditable.
3. Stock only changes through transfer engine ledger paths.
4. Derived state is preferred over manual lifecycle stamping.
5. Operational safety beats convenience shortcuts.

## Deployment and Evolution Rules

- Introduce lifecycle changes via additive migrations and explicit RPC changes.
- Keep status domains synchronized across DB checks, TypeScript domain contracts, and UI badges.
- Any new state must include:
  - transition authority definition,
  - role constraints,
  - audit behavior,
  - test coverage for positive and negative paths.
