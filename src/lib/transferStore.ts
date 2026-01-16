// ============================================
// MediStock - Transfer Store (Supabase Integration)
// FONTE ÚNICA DE VERDADE: Supabase
// TODOS os IDs são UUID strings
// ============================================

import { supabase } from '@/integrations/supabase/client';
import { Transfer, TransferStatus, TransferItem } from '@/types';

// ========== QUERY FUNCTIONS (SUPABASE) ==========

export async function getTransfersAsync(filters?: {
  status?: TransferStatus;
  department_id?: string;
}): Promise<Transfer[]> {
  let query = supabase
    .from('stock_movements')
    .select(`
      id,
      movement_type,
      quantity,
      department_id,
      departments(name),
      product_id,
      products(name, sku),
      batch_id,
      batches(batch_number),
      unit_price,
      created_at,
      notes,
      created_by
    `)
    .in('movement_type', ['transfer_in', 'transfer_out'])
    .order('created_at', { ascending: false })
    .limit(100);

  if (filters?.department_id) {
    query = query.eq('department_id', filters.department_id);
  }

  const { data, error } = await query;

  if (error) throw error;

  // Group by reference to create transfer objects
  // For now, return as individual movements converted to transfer format
  return (data || []).map(m => ({
    id: m.id,
    from_department_id: m.movement_type === 'transfer_out' ? m.department_id || '' : '',
    from_department_name: m.movement_type === 'transfer_out' ? (m.departments as { name: string } | null)?.name : 'Armazém Central',
    to_department_id: m.movement_type === 'transfer_in' ? m.department_id || '' : '',
    to_department_name: m.movement_type === 'transfer_in' ? (m.departments as { name: string } | null)?.name : undefined,
    status: 'confirmed' as TransferStatus,
    notes: m.notes,
    created_by: m.created_by || '',
    created_by_name: undefined,
    created_at: m.created_at,
    updated_at: m.created_at,
    confirmed_by: null,
    confirmed_at: null,
    rejected_reason: null,
    items: [{
      id: m.id,
      transfer_id: m.id,
      batch_id: m.batch_id || '',
      batch_number: (m.batches as { batch_number: string } | null)?.batch_number,
      product_id: m.product_id,
      product_name: (m.products as { name: string; sku: string } | null)?.name,
      quantity: m.quantity,
      unit_cost: m.unit_price ? Number(m.unit_price) : 0,
    }],
  }));
}

export async function getPendingTransfersCountAsync(): Promise<number> {
  // Since we use movements directly, pending transfers = pending requisitions
  const { count, error } = await supabase
    .from('requisitions')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'pending');

  if (error) throw error;
  return count || 0;
}

export async function getTransferByIdAsync(id: string): Promise<Transfer | null> {
  const { data, error } = await supabase
    .from('stock_movements')
    .select(`
      *,
      departments(name),
      products(name, sku),
      batches(batch_number)
    `)
    .eq('id', id)
    .maybeSingle();

  if (error || !data) return null;

  return {
    id: data.id,
    from_department_id: data.movement_type === 'transfer_out' ? data.department_id || '' : '',
    from_department_name: data.movement_type === 'transfer_out' ? (data.departments as { name: string } | null)?.name : 'Armazém Central',
    to_department_id: data.movement_type === 'transfer_in' ? data.department_id || '' : '',
    to_department_name: data.movement_type === 'transfer_in' ? (data.departments as { name: string } | null)?.name : undefined,
    status: 'confirmed' as TransferStatus,
    notes: data.notes,
    created_by: data.created_by || '',
    created_by_name: undefined,
    created_at: data.created_at,
    updated_at: data.created_at,
    confirmed_by: null,
    confirmed_at: null,
    rejected_reason: null,
    items: [{
      id: data.id,
      transfer_id: data.id,
      batch_id: data.batch_id || '',
      batch_number: (data.batches as { batch_number: string } | null)?.batch_number,
      product_id: data.product_id,
      product_name: (data.products as { name: string; sku: string } | null)?.name,
      quantity: data.quantity,
      unit_cost: data.unit_price ? Number(data.unit_price) : 0,
    }],
  };
}

// ========== CREATE TRANSFER ==========

export interface CreateTransferData {
  from_department_id: string;
  to_department_id: string;
  items: Array<{
    batch_id: string;
    product_id: string;
    quantity: number;
    unit_cost: number;
  }>;
  notes?: string;
  user_id: string;
}

export async function createTransferAsync(data: CreateTransferData): Promise<Transfer> {
  const transferItems: TransferItem[] = [];
  
  // Create transfer_out movements from source
  for (const item of data.items) {
    const { data: movement, error } = await supabase
      .from('stock_movements')
      .insert({
        movement_type: 'transfer_out',
        batch_id: item.batch_id,
        product_id: item.product_id,
        quantity: item.quantity,
        unit_price: item.unit_cost,
        department_id: data.from_department_id,
        created_by: data.user_id,
        notes: data.notes,
      })
      .select()
      .single();

    if (error) throw error;

    // Update batch quantity
    const { data: batch } = await supabase
      .from('batches')
      .select('quantity')
      .eq('id', item.batch_id)
      .single();

    if (batch) {
      await supabase
        .from('batches')
        .update({ quantity: batch.quantity - item.quantity })
        .eq('id', item.batch_id);
    }

    transferItems.push({
      id: movement.id,
      transfer_id: movement.id,
      batch_id: item.batch_id,
      product_id: item.product_id,
      quantity: item.quantity,
      unit_cost: item.unit_cost,
    });
  }

  // Create transfer_in movements to destination
  for (const item of data.items) {
    const { error } = await supabase
      .from('stock_movements')
      .insert({
        movement_type: 'transfer_in',
        batch_id: item.batch_id,
        product_id: item.product_id,
        quantity: item.quantity,
        unit_price: item.unit_cost,
        department_id: data.to_department_id,
        created_by: data.user_id,
        notes: data.notes,
      });

    if (error) throw error;
  }

  return {
    id: transferItems[0]?.id || '',
    from_department_id: data.from_department_id,
    to_department_id: data.to_department_id,
    status: 'confirmed',
    notes: data.notes,
    created_by: data.user_id,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    confirmed_by: null,
    confirmed_at: null,
    rejected_reason: null,
    items: transferItems,
  };
}
