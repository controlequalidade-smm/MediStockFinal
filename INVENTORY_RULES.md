# MediStock Inventory Rules

## Objective

Define strict rules for stock mutation, valuation lineage, and operational consistency.

## Source of Truth

- `stock_movements` is the immutable ledger of stock mutations.
- Department and batch stock tables are operational projections updated within authorized RPC operations.

## Allowed Mutation Paths

### Rule I1 - Ledger Authority

Stock may change only through transfer engine RPC operations that emit ledger events.

### Rule I2 - Transfer-Coupled Mutations

Dispatch and receive are the only operational paths for inter-department stock movement:

- Dispatch creates `transfer_out` effects at source.
- Receive creates `transfer_in` effects at target.

### Rule I3 - Delta Posting

RPCs must post only quantity deltas between previous and new cumulative values to prevent double counting.

### Rule I4 - Quantity Guardrails

- Dispatch requires positive dispatch quantity.
- Receive requires existing dispatched quantity.
- Received per line cannot exceed dispatched per line.

### Rule I5 - Batch Consistency

- Batch-product identity must remain consistent.
- Source batch stock must be sufficient for transfer out operations.
- Receive respects batch lineage created at dispatch.

## Derived Stock Projections

### Department Stock

- Updated atomically with ledger writes.
- Cannot become negative due to guard checks.

### Department Batch Stock

- Maintained per department and batch.
- Must stay synchronized with transfer batch deltas.

### Product Current Stock

- Recomputed/synchronized from department stock totals inside RPC transaction boundaries.

## Prohibited Paths

1. Direct writes to inventory totals that bypass ledger generation.
2. Any stock mutation from UI logic or client-side inference.
3. Legacy shortcuts that alter requisition status and stock simultaneously outside transfer engine flow.

## Operational Integrity Checks

The system should continuously verify:

- stock movement totals reconcile with department stock,
- transfer dispatch/receive quantities remain coherent,
- requisition item quantities align with linked transfer execution.

## Exception Handling Rules

- If stock is insufficient, dispatch must fail atomically.
- If transfer lineage is incomplete (e.g., missing batch on receive), receive must fail.
- Partial success is not allowed within a single lifecycle RPC call.
