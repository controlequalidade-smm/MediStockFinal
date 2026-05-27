// ============================================
// MediStock - Transfer Store
// Fase 3.3: public.transfers + transfer_items + RPC dispatch/receive
// stock_movements = ledger apenas (não é entidade Transfer)
// ============================================
import type { DbTransferStatus } from '@/integrations/supabase/domainTypes';
import { supabase } from '@/integrations/supabase/client';
import type { QueryData } from '@supabase/supabase-js';
import type { RpcPayload } from '@/integrations/supabase/domainTypes';
import { Transfer, TransferItem } from '@/types';
import {
  parseTransferStatus,
  normalizeTransferStatus,
  IN_TRANSIT_TRANSFER_STATUSES,
  TRANSFER_RECEIVE_ELIGIBLE_STATUSES,
  type TransferStatus,
} from '@/domain/statusRegistry';
import {
  dispatchTransferItemsSchema,
  receiveTransferItemsSchema,
  transferRpcOptionsSchema,
} from '@/domain/validation/rpcSchemas';
import type { TransferFilters } from '@/types';

export type { TransferFilters };

export interface TransferRpcItemPayload {
  product_id: string;
  quantity_dispatched?: number;
  quantity_received?: number;
}

export interface TransferRpcOptions {
  auditReason?: string;
  payload?: RpcPayload;
}

const TRANSFER_SELECT = `
  id,
  status,
  source_department_id,
  target_department_id,
  requisition_id,
  created_at,
  created_by,
  dispatched_at,
  received_at,
  rejected_at,
  cancelled_at,
  rejection_reason,
  source_department:departments!transfers_source_department_id_fkey(name),
  target_department:departments!transfers_target_department_id_fkey(name),
  transfer_items(
    id,
    product_id,
    batch_id,
    quantity_approved,
    quantity_dispatched,
    quantity_received,
    quantity_rejected,
    rejection_reason,
    products(name, sku),
    batches(batch_number, unit_cost)
  )
`;

const transferListQuery = supabase.from('transfers').select(TRANSFER_SELECT);
type RawTransferRow = QueryData<typeof transferListQuery>[number];

type TransferRow =
  Omit<RawTransferRow, 'status'> & {
    status: DbTransferStatus;
  };

type TransferItemRow = NonNullable<RawTransferRow['transfer_items']>[number];

function mapTransferItem(row: TransferItemRow, transferId: string): TransferItem {
  const unitCost = row.batches?.unit_cost != null ? Number(row.batches.unit_cost) : 0;
  return {
    id: row.id,
    transfer_id: transferId,
    batch_id: row.batch_id,
    batch_number: row.batches?.batch_number,
    product_id: row.product_id,
    product_name: row.products?.name,
    quantity_approved: row.quantity_approved,
    quantity_dispatched: row.quantity_dispatched,
    quantity_received: row.quantity_received,
    quantity_rejected: row.quantity_rejected,
    quantity: row.quantity_approved,
    unit_cost: unitCost,
  };
}

function mapTransferRow(row: RawTransferRow): Transfer {
  const items = (row.transfer_items ?? []).map(i => mapTransferItem(i, row.id));
  return {
    id: row.id,
    from_department_id: row.source_department_id,
    from_department_name: row.source_department?.name,
    to_department_id: row.target_department_id,
    to_department_name: row.target_department?.name,
    status: parseTransferStatus(row.status),
    requisition_id: row.requisition_id,
    notes: null,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.created_at,
    dispatched_at: row.dispatched_at,
    received_at: row.received_at,
    rejected_reason: row.rejection_reason,
    confirmed_by: null,
    confirmed_at: row.dispatched_at,
    items,
  };
}

function transferRpcError(error: { message?: string }): Error {
  return new Error(error.message || 'Operação de transferência falhou');
}

export async function getTransfersAsync(filters?: TransferFilters): Promise<Transfer[]> {
  let query = supabase
    .from('transfers')
    .select(TRANSFER_SELECT)
    .order('created_at', { ascending: false });

  if (filters?.status) {
    query = query.eq('status', filters.status);
  }
  if (filters?.source_department_id) {
    query = query.eq('source_department_id', filters.source_department_id);
  }
  if (filters?.target_department_id) {
    query = query.eq('target_department_id', filters.target_department_id);
  }

  const { data, error } = await query;

  if (error) throw error;
  return (data ?? []).map(mapTransferRow);
}

export async function getTransferByIdAsync(id: string): Promise<Transfer | null> {
  const { data, error } = await supabase
    .from('transfers')
    .select(TRANSFER_SELECT)
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;
  return mapTransferRow(data);
}

/** Transferências logísticas em trânsito (draft, dispatched, partially_received). */
export async function getInTransitTransfersCountAsync(): Promise<number> {
  const { count, error } = await supabase
    .from('transfers')
    .select('id', { count: 'exact', head: true })
    .in('status', [...IN_TRANSIT_TRANSFER_STATUSES]);

  if (error) throw error;
  return count || 0;
}

/** @deprecated Use getInTransitTransfersCountAsync — mantido para compatibilidade de import. */
export const getPendingTransfersCountAsync = getInTransitTransfersCountAsync;

export async function dispatchTransferAsync(
  transferId: string,
  items: TransferRpcItemPayload[],
  options?: TransferRpcOptions,
): Promise<Transfer> {
  dispatchTransferItemsSchema.parse(items);

if (options) {
  transferRpcOptionsSchema.parse(options);
}
  const dispatchItems = items
    .filter(i => i.quantity_dispatched != null && i.quantity_dispatched >= 0)
    .map(i => ({
      product_id: i.product_id,
      quantity_dispatched: String(i.quantity_dispatched),
    }));

  if (dispatchItems.length === 0) {
    throw new Error('Indique pelo menos um item para despachar');
  }

  const { error } = await supabase.rpc('rpc_transfer_dispatch', {
    _transfer_id: transferId,
    _dispatch_items: dispatchItems,
    _audit_reason: options?.auditReason ?? null,
    _payload: options?.payload ?? {},
  });

  if (error) throw transferRpcError(error);

  const refreshed = await getTransferByIdAsync(transferId);
  if (!refreshed) throw new Error('Transferência não encontrada após despacho');
  return refreshed;
}

export async function receiveTransferAsync(
  transferId: string,
  items: TransferRpcItemPayload[],
  options?: TransferRpcOptions,
): Promise<Transfer> {
  receiveTransferItemsSchema.parse(items);

if (options) {
  transferRpcOptionsSchema.parse(options);
}
  const receiveItems = items
    .filter(i => i.quantity_received != null && i.quantity_received >= 0)
    .map(i => ({
      product_id: i.product_id,
      quantity_received: String(i.quantity_received),
    }));

  if (receiveItems.length === 0) {
    throw new Error('Indique pelo menos um item para receber');
  }

  const { error } = await supabase.rpc('rpc_transfer_receive', {
    _transfer_id: transferId,
    _receive_items: receiveItems,
    _audit_reason: options?.auditReason ?? null,
    _payload: options?.payload ?? {},
  });

  if (error) throw transferRpcError(error);

  const refreshed = await getTransferByIdAsync(transferId);
  if (!refreshed) throw new Error('Transferência não encontrada após receção');
  return refreshed;
}

export function canDispatchTransfer(transfer: Transfer): boolean {
  const status = normalizeTransferStatus(transfer.status);
  if (!status || (status !== 'draft' && status !== 'dispatched')) return false;
  return transfer.items.some(
    i => (i.quantity_approved ?? 0) > (i.quantity_dispatched ?? 0),
  );
}

export function canReceiveTransfer(transfer: Transfer): boolean {
  const status = normalizeTransferStatus(transfer.status);
  if (!status || !TRANSFER_RECEIVE_ELIGIBLE_STATUSES.includes(status)) {
    return false;
  }
  return transfer.items.some(
    i => (i.quantity_dispatched ?? 0) > (i.quantity_received ?? 0),
  );
}
