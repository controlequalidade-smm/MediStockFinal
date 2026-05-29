# MediStock Domain Model

## Scope

This document defines the core business entities and their relationships for requisition, transfer, and stock operations.

## Primary Entities

### Department

- Organizational unit that requests, dispatches, or receives stock.
- Participates in ownership and authorization boundaries.

### Product

- Inventory item with canonical stock aggregates.
- Linked to category/supplier metadata.

### Batch

- Product lot with traceability and cost basis.
- Used for transfer lineage and stock movement costing.

### Requisition

- Business demand request from a target department.
- Header status reflects lifecycle progression.
- Status is business-controlled by RPC.

### Requisition Item

- Product line within a requisition.
- Holds quantity dimensions:
  - requested
  - approved
  - dispatched
  - received
  - rejected

### Transfer

- Logistics document connecting source and target departments.
- Optional link to a requisition.
- Own status and timeline (`dispatched_at`, `received_at`, etc.).

### Transfer Item

- Product line in transfer execution.
- Holds quantity_approved / quantity_dispatched / quantity_received.
- Dispatch and receive progress drives lifecycle states.

### Stock Movement (Ledger)

- Immutable event row for inventory delta.
- Transfer operations emit:
  - `transfer_out` at source
  - `transfer_in` at target
- Serves as canonical stock mutation history.

## Relationship Map

- `requisitions.department_id -> departments.id`
- `requisitions.requester_id -> auth.users.id`
- `requisition_items.requisition_id -> requisitions.id`
- `requisition_items.product_id -> products.id`
- `transfers.requisition_id -> requisitions.id (nullable)`
- `transfers.source_department_id -> departments.id`
- `transfers.target_department_id -> departments.id`
- `transfer_items.transfer_id -> transfers.id`
- `transfer_items.product_id -> products.id`
- `transfer_items.batch_id -> batches.id (nullable during early draft)`
- `stock_movements.product_id -> products.id`
- `stock_movements.batch_id -> batches.id`
- `stock_movements.department_id -> departments.id`

## Lifecycle-Coupled Aggregates

### Requisition Aggregate

- Header status plus item quantity rollups.
- Header state is derived from transfer execution totals in operational flow.

### Transfer Aggregate

- Header status plus transfer item totals.
- Transfer status changes based on cumulative dispatched/received quantities.

### Inventory Aggregate

- Ledger as write history.
- Department stock and batch stock as operational projections.
- Product current stock as global aggregate projection.

## Invariants

1. Requisition and transfer statuses must belong to canonical DB domains.
2. Protected status fields cannot be updated directly outside RPC context.
3. Received quantity cannot exceed dispatched quantity per transfer item.
4. Stock changes must be represented by ledger events.
5. Requisition fulfillment/receipt progression is synchronized with transfer quantities.

## Domain Anti-Patterns (Forbidden)

- Direct UI update of requisition/transfer protected lifecycle fields.
- Manual stock mutation bypassing transfer dispatch/receive ledger logic.
- Independent manual requisition status progression detached from transfer quantities.
