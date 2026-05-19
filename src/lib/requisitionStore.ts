// ===========================================
// MediStock - Requisition Store (Supabase Integration)
// FONTE ÚNICA DE VERDADE: Supabase
// Fase 3.2: transições via RPC (authority no backend)
// ===========================================

import { supabase } from '@/integrations/supabase/client';
import { Requisition, RequisitionItem, RequisitionStatus } from '@/types';
import {
  normalizeRequisitionStatus,
  OPEN_REQUISITION_STATUSES,
} from '@/lib/domainStatusPresentation';

// ========== TYPES ==========

export interface RequisitionStats {
  total: number;
  open: number;
  draft: number;
  submitted: number;
  approved: number;
  rejected: number;
  partially_fulfilled: number;
  fulfilled: number;
  partially_received: number;
  received: number;
  cancelled: number;
  proactive_total: number;
  proactive_open: number;
}

export interface CreateRequisitionData {
  department_id: string;
  requester_id: string;
  items: Array<{
    product_id: string;
    quantity: number;
  }>;
  notes?: string;
}

export interface RequisitionRpcOptions {
  reason?: string;
  payload?: Record<string, unknown>;
}

export interface RejectRequisitionOptions extends RequisitionRpcOptions {
  rejectedComment?: string;
  auditReason?: string;
}

export interface CloseRequisitionRemainingOptions extends RequisitionRpcOptions {
  closureComment?: string;
  auditReason?: string;
}

type RequisitionItemRow = {
  id: string;
  product_id: string;
  quantity_requested: number;
  quantity_approved: number | null;
  quantity_dispatched?: number | null;
  quantity_received?: number | null;
  products: {
    name: string;
    sku: string;
    current_stock: number | null;
    min_stock: number | null;
    max_stock: number | null;
  } | null;
};

type RequisitionRow = {
  id: string;
  department_id: string;
  status: string | null;
  requester_id: string;
  notes: string | null;
  approved_by?: string | null;
  rejected_reason?: string | null;
  rejection_reason?: string | null;
  closure_reason?: string | null;
  closed_reason?: string | null;
  is_proactive?: boolean | null;
  created_at: string;
  updated_at: string;
  departments: { name: string } | null;
  transfers?: { id: string }[] | { id: string } | null;
  requisition_items: RequisitionItemRow[] | null;
};

function mapRequisitionRow(r: RequisitionRow): Requisition {
  const transferRel = r.transfers;
  const transferId = Array.isArray(transferRel)
    ? transferRel[0]?.id ?? null
    : transferRel?.id ?? null;

  return {
    id: r.id,
    department_id: r.department_id,
    department_name: r.departments?.name,
    status: normalizeRequisitionStatus(r.status),
    requested_by: r.requester_id,
    requested_by_name: undefined,
    approved_by: r.approved_by ?? null,
    approved_by_name: undefined,
    justification_text: r.notes,
    rejection_reason: r.rejected_reason ?? r.rejection_reason ?? null,
    closure_reason: r.closure_reason ?? r.closed_reason ?? null,
    transfer_id: transferId,
    is_proactive: r.is_proactive ?? false,
    created_at: r.created_at,
    updated_at: r.updated_at,
    items: (r.requisition_items ?? []).map(item => ({
      id: item.id,
      requisition_id: r.id,
      product_id: item.product_id,
      product_name: item.products?.name,
      product_code: item.products?.sku,
      current_stock: item.products?.current_stock ?? 0,
      min_stock: item.products?.min_stock ?? 0,
      max_stock: item.products?.max_stock ?? 0,
      consumption_30d: 0,
      consumption_60d: 0,
      consumption_90d: 0,
      avg_monthly_consumption: 0,
      suggested_quantity: item.quantity_requested,
      requested_quantity: item.quantity_requested,
      quantity_adjustment_reason: null,
      approved_quantity: item.quantity_approved,
      delivered_quantity: item.quantity_received ?? 0,
      central_stock_at_approval: null,
      justification_per_item: null,
    })),
  };
}

const REQUISITION_SELECT = `
  *,
  departments(name),
  transfers(id),
  requisition_items(
    id,
    product_id,
    quantity_requested,
    quantity_approved,
    quantity_dispatched,
    quantity_received,
    products(name, sku, current_stock, min_stock, max_stock)
  )
`;

function requisitionRpcError(error: { message?: string; details?: string; hint?: string }): Error {
  return new Error(error.message || error.details || 'Operação de requisição falhou');
}

// ========== QUERY FUNCTIONS (SUPABASE) ==========

export async function getRequisitionsAsync(filters?: {
  status?: RequisitionStatus;
  department_id?: string;
}): Promise<Requisition[]> {
  let query = supabase
    .from('requisitions')
    .select(REQUISITION_SELECT)
    .order('created_at', { ascending: false });

  if (filters?.status) {
    query = query.eq('status', filters.status);
  }
  if (filters?.department_id) {
    query = query.eq('department_id', filters.department_id);
  }

  const { data, error } = await query;

  if (error) throw error;

  return (data as RequisitionRow[]).map(mapRequisitionRow);
}

export async function getRequisitionByIdAsync(id: string): Promise<Requisition | null> {
  const { data, error } = await supabase
    .from('requisitions')
    .select(REQUISITION_SELECT)
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return mapRequisitionRow(data as RequisitionRow);
}

// ========== STATS (SUPABASE) ==========

export async function getRequisitionStatsAsync(): Promise<RequisitionStats> {
  const { data, error } = await supabase
    .from('requisitions')
    .select('status');

  if (error) throw error;

  const all = data || [];

  const norm = (s: string | null) => normalizeRequisitionStatus(s);

  return {
    total: all.length,
    open: all.filter(r => OPEN_REQUISITION_STATUSES.includes(norm(r.status))).length,
    draft: all.filter(r => norm(r.status) === 'draft').length,
    submitted: all.filter(r => norm(r.status) === 'submitted').length,
    approved: all.filter(r => norm(r.status) === 'approved').length,
    rejected: all.filter(r => norm(r.status) === 'rejected').length,
    partially_fulfilled: all.filter(r => norm(r.status) === 'partially_fulfilled').length,
    fulfilled: all.filter(r => norm(r.status) === 'fulfilled').length,
    partially_received: all.filter(r => norm(r.status) === 'partially_received').length,
    received: all.filter(r => norm(r.status) === 'received').length,
    cancelled: all.filter(r => norm(r.status) === 'cancelled').length,
    proactive_total: 0,
    proactive_open: 0,
  };
}

// ========== CREATE (blocked — sem RPC de criação na BD) ==========

/**
 * Criação de requisições em draft: RLS bloqueia INSERT directo; não existe ainda
 * `rpc_requisition_create` no backend. Débito técnico documentado para fase posterior.
 */
export async function createRequisitionAsync(_data: CreateRequisitionData): Promise<Requisition> {
  throw new Error(
    'Criação de requisições requer RPC de draft no backend (ainda não disponível). ' +
      'Contacte o administrador ou aguarde migração rpc_requisition_create.',
  );
}

// ========== RPC TRANSITIONS (authority: backend) ==========

export async function submitRequisitionAsync(
  requisitionId: string,
  options?: RequisitionRpcOptions,
): Promise<Requisition> {
  const { error } = await supabase.rpc('rpc_requisition_submit', {
    _requisition_id: requisitionId,
    _reason: options?.reason ?? null,
    _payload: options?.payload ?? {},
  });

  if (error) throw requisitionRpcError(error);

  const refreshed = await getRequisitionByIdAsync(requisitionId);
  if (!refreshed) throw new Error('Requisição não encontrada após submissão');
  return refreshed;
}

/**
 * Aprova requisição submetida. O RPC define quantity_approved = pedido e cria transfer draft.
 * Ajustes parciais por item exigiriam extensão futura do RPC (não UPDATE directo na UI).
 */
export async function approveRequisitionAsync(
  requisitionId: string,
  options?: RequisitionRpcOptions,
): Promise<Requisition> {
  const { error } = await supabase.rpc('rpc_requisition_approve', {
    _requisition_id: requisitionId,
    _reason: options?.reason ?? null,
    _payload: options?.payload ?? {},
  });

  if (error) throw requisitionRpcError(error);

  const refreshed = await getRequisitionByIdAsync(requisitionId);
  if (!refreshed) throw new Error('Requisição não encontrada após aprovação');
  return refreshed;
}

export async function rejectRequisitionAsync(
  requisitionId: string,
  rejectedReason: string,
  options?: RejectRequisitionOptions,
): Promise<Requisition> {
  const { error } = await supabase.rpc('rpc_requisition_reject', {
    _requisition_id: requisitionId,
    _rejected_reason: rejectedReason,
    _rejected_comment: options?.rejectedComment ?? null,
    _audit_reason: options?.auditReason ?? options?.reason ?? null,
    _payload: options?.payload ?? {},
  });

  if (error) throw requisitionRpcError(error);

  const refreshed = await getRequisitionByIdAsync(requisitionId);
  if (!refreshed) throw new Error('Requisição não encontrada após rejeição');
  return refreshed;
}

export async function closeRequisitionRemainingAsync(
  requisitionId: string,
  closureReason: string,
  options?: CloseRequisitionRemainingOptions,
): Promise<Requisition> {
  const { error } = await supabase.rpc('rpc_requisition_close_remaining', {
    _requisition_id: requisitionId,
    _closure_reason: closureReason,
    _closure_comment: options?.closureComment ?? null,
    _audit_reason: options?.auditReason ?? options?.reason ?? null,
    _payload: options?.payload ?? {},
  });

  if (error) throw requisitionRpcError(error);

  const refreshed = await getRequisitionByIdAsync(requisitionId);
  if (!refreshed) throw new Error('Requisição não encontrada após encerramento');
  return refreshed;
}

// ========== PRODUCTS FOR REQUISITION ==========

export async function getProductsForRequisitionAsync(): Promise<Array<{
  id: string;
  name: string;
  code: string;
  current_stock: number;
  min_stock: number;
  max_stock: number;
}>> {
  const { data, error } = await supabase
    .from('products')
    .select('id, name, sku, current_stock, min_stock, max_stock')
    .order('name');

  if (error) throw error;

  return (data || []).map(p => ({
    id: p.id,
    name: p.name,
    code: p.sku || '',
    current_stock: p.current_stock ?? 0,
    min_stock: p.min_stock ?? 0,
    max_stock: p.max_stock ?? 0,
  }));
}

// ========== STOCK DEFICITS ==========

export async function getStockDeficitsAsync(): Promise<Array<{
  product_id: string;
  product_name: string;
  current_stock: number;
  min_stock: number;
  deficit: number;
}>> {
  const { data, error } = await supabase
    .from('products')
    .select('id, name, current_stock, min_stock')
    .gt('min_stock', 0);

  if (error) throw error;

  return (data || [])
    .filter(p => (p.current_stock ?? 0) < (p.min_stock ?? 0))
    .map(p => ({
      product_id: p.id,
      product_name: p.name,
      current_stock: p.current_stock ?? 0,
      min_stock: p.min_stock ?? 0,
      deficit: (p.min_stock ?? 0) - (p.current_stock ?? 0),
    }));
}
