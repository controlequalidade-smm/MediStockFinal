// ===========================================
// MediStock - Requisition Store (Supabase Integration)
// FONTE ÚNICA DE VERDADE: Supabase
// TODOS os IDs são UUID strings
// ===========================================

import { supabase } from '@/integrations/supabase/client';
import { Requisition, RequisitionItem, RequisitionStatus } from '@/types';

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
  proactive_total: number;
  proactive_open: number;
}

// ========== QUERY FUNCTIONS (SUPABASE) ==========

export async function getRequisitionsAsync(filters?: {
  status?: RequisitionStatus;
  department_id?: string;
}): Promise<Requisition[]> {
  let query = supabase
    .from('requisitions')
    .select(`
      *,
      departments(name),
      requisition_items(
        id,
        product_id,
        quantity_requested,
        quantity_approved,
        products(name, sku, current_stock, min_stock, max_stock)
      )
    `)
    .order('created_at', { ascending: false });

  if (filters?.status) {
    query = query.eq('status', filters.status);
  }
  if (filters?.department_id) {
    query = query.eq('department_id', filters.department_id);
  }

  const { data, error } = await query;

  if (error) throw error;

  return (data || []).map(r => ({
    id: r.id,
    department_id: r.department_id,
    department_name: (r.departments as { name: string } | null)?.name,
    status: (r.status as RequisitionStatus) || 'draft',
    requested_by: r.requester_id,
    requested_by_name: undefined,
    approved_by: null,
    approved_by_name: undefined,
    justification_text: r.notes,
    rejection_reason: null,
    transfer_id: null,
    is_proactive: false,
    created_at: r.created_at,
    updated_at: r.updated_at,
    items: (r.requisition_items as Array<{
      id: string;
      product_id: string;
      quantity_requested: number;
      quantity_approved: number | null;
      products: { name: string; sku: string; current_stock: number | null; min_stock: number | null; max_stock: number | null } | null;
    }> || []).map(item => ({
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
      delivered_quantity: 0,
      central_stock_at_approval: null,
      justification_per_item: null,
    })),
  }));
}

export async function getRequisitionByIdAsync(id: string): Promise<Requisition | null> {
  const { data, error } = await supabase
    .from('requisitions')
    .select(`
      *,
      departments(name),
      requisition_items(
        id,
        product_id,
        quantity_requested,
        quantity_approved,
        products(name, sku, current_stock, min_stock, max_stock)
      )
    `)
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return {
    id: data.id,
    department_id: data.department_id,
    department_name: (data.departments as { name: string } | null)?.name,
    status: (data.status as RequisitionStatus) || 'draft',
    requested_by: data.requester_id,
    requested_by_name: undefined,
    approved_by: null,
    approved_by_name: undefined,
    justification_text: data.notes,
    rejection_reason: null,
    transfer_id: null,
    is_proactive: false,
    created_at: data.created_at,
    updated_at: data.updated_at,
    items: (data.requisition_items as Array<{
      id: string;
      product_id: string;
      quantity_requested: number;
      quantity_approved: number | null;
      products: { name: string; sku: string; current_stock: number | null; min_stock: number | null; max_stock: number | null } | null;
    }> || []).map(item => ({
      id: item.id,
      requisition_id: data.id,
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
      delivered_quantity: 0,
      central_stock_at_approval: null,
      justification_per_item: null,
    })),
  };
}

// ========== STATS (SUPABASE) ==========

export async function getRequisitionStatsAsync(): Promise<RequisitionStats> {
  const { data, error } = await supabase
    .from('requisitions')
    .select('status');

  if (error) throw error;

  const all = data || [];
  
  return {
    total: all.length,
    open: all.filter(r => ['pending', 'submitted', 'approved'].includes(r.status || '')).length,
    draft: all.filter(r => r.status === 'draft').length,
    submitted: all.filter(r => r.status === 'submitted' || r.status === 'pending').length,
    approved: all.filter(r => r.status === 'approved').length,
    rejected: all.filter(r => r.status === 'rejected').length,
    partially_fulfilled: all.filter(r => r.status === 'partially_fulfilled').length,
    fulfilled: all.filter(r => r.status === 'fulfilled').length,
    proactive_total: 0,
    proactive_open: 0,
  };
}

// ========== CREATE REQUISITION ==========

export interface CreateRequisitionData {
  department_id: string;
  requester_id: string;
  items: Array<{
    product_id: string;
    quantity: number;
  }>;
  notes?: string;
}

export async function createRequisitionAsync(data: CreateRequisitionData): Promise<Requisition> {
  // Create requisition
  const { data: requisition, error: reqError } = await supabase
    .from('requisitions')
    .insert({
      department_id: data.department_id,
      requester_id: data.requester_id,
      status: 'pending',
      notes: data.notes,
    })
    .select()
    .single();

  if (reqError) throw reqError;

  // Create requisition items
  const itemsToInsert = data.items.map(item => ({
    requisition_id: requisition.id,
    product_id: item.product_id,
    quantity_requested: item.quantity,
  }));

  const { error: itemsError } = await supabase
    .from('requisition_items')
    .insert(itemsToInsert);

  if (itemsError) throw itemsError;

  // Fetch complete requisition
  const result = await getRequisitionByIdAsync(requisition.id);
  if (!result) throw new Error('Failed to fetch created requisition');

  return result;
}

// ========== UPDATE REQUISITION STATUS ==========

export async function updateRequisitionStatusAsync(
  id: string,
  status: RequisitionStatus,
  notes?: string
): Promise<void> {
  const updateData: { status: string; notes?: string } = { status };
  if (notes !== undefined) {
    updateData.notes = notes;
  }
  
  const { error } = await supabase
    .from('requisitions')
    .update(updateData)
    .eq('id', id);

  if (error) throw error;
}

export async function approveRequisitionItemsAsync(
  requisitionId: string,
  approvals: Array<{ item_id: string; approved_quantity: number }>
): Promise<void> {
  for (const approval of approvals) {
    const { error } = await supabase
      .from('requisition_items')
      .update({ quantity_approved: approval.approved_quantity })
      .eq('id', approval.item_id);

    if (error) throw error;
  }

  // Update requisition status to approved
  await updateRequisitionStatusAsync(requisitionId, 'approved');
}

export async function rejectRequisitionAsync(
  requisitionId: string,
  reason: string
): Promise<void> {
  await updateRequisitionStatusAsync(requisitionId, 'rejected', reason);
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
