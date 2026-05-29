# MediStock Authority Model

## Fundamental Rule

No business lifecycle state may be mutated directly by UI or manual SQL updates.

Every protected transition is authorized only by:

1. RPC execution (primary authority), or
2. DB trigger validations under explicit RPC context (`app.state_machine_rpc = on`).

## Authority Layers

## 1) Database Authority (Structural)

Database responsibilities:

- define valid state domains,
- enforce integrity constraints,
- reject protected direct writes outside RPC context,
- protect stock consistency at ledger level.

Database does not decide business intent or actor permissions.

## 2) RPC Authority (Business)

RPC responsibilities:

- validate transition legality,
- validate actor role and department scope,
- mutate lifecycle state atomically,
- keep requisition and transfer states synchronized,
- execute stock mutation only through transfer engine.

## 3) UI Authority (None for Writes)

UI responsibilities:

- read and display domain state,
- show eligible user actions,
- emit intent to RPC endpoints.

UI must not author state transitions.

## Requisition Authority Matrix

Canonical lifecycle:

`draft -> submitted -> approved -> partially_fulfilled/fulfilled -> partially_received/received`

Operational transitions:

- `draft -> submitted`: `rpc_requisition_submit`
- `submitted -> approved`: `rpc_requisition_approve`
- `submitted -> rejected`: `rpc_requisition_reject`
- `approved -> partially_fulfilled/fulfilled`: `rpc_transfer_dispatch` side effects
- `fulfilled -> partially_received/received`: `rpc_transfer_receive` side effects
- `partially_received/fulfilled -> received`: `rpc_requisition_close_remaining`

Cancellation is reserved/hardened separately.

## Transfer Authority Matrix

Canonical lifecycle:

`draft -> dispatched -> partially_received -> received`

Operational transitions:

- `draft -> dispatched` (or remain effectively draft on partial dispatch): `rpc_transfer_dispatch`
- `dispatched -> partially_received/received`: `rpc_transfer_receive`

Rejected/cancelled transitions are reserved unless explicitly implemented by RPC.

## Enforcement Rules

### A1 - Protected State Rule

Only RPC-owned paths may mutate protected requisition/transfer lifecycle fields.

### A2 - Stock Mutation Rule

Only dispatch/receive transfer RPC paths may mutate stock ledger.

### A3 - Sync Rule

Requisition progression is synchronized from transfer quantities; no manual independent progression.

### A4 - Terminal Rule

`received` is the operational terminal state for normal completion flow.

### A5 - Legacy Bypass Rule

Legacy shortcut RPCs that bypass transfer engine must be blocked in production.

## Security Controls

- Use EXECUTE grants to allow only intended roles to call lifecycle RPCs.
- Keep RLS as data-access boundary, not business transition authority.
- Perform role checks inside RPC functions, not only at UI level.

## Hardening Checklist

1. `rpc_requisition_create` exists and is used for draft creation.
2. No direct update paths for requisition/transfer protected status fields.
3. Legacy bypass RPCs are revoked or actively blocked.
4. Transfer RLS and RPC role checks are validated.
5. Observability captures lifecycle transitions via audit logs/events.
