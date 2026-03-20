// ============================================
// MediStock - Sales Store (Supabase Integration)
// ============================================

import { supabase } from '@/integrations/supabase/client';

export interface SaleItemInput {
  product_id: string;
  batch_id: string;
  quantity: number;
  unit_price: number;
}

export interface SaleSummary {
  id: string;
  department_id: string;
  department_name?: string;
  total: number;
  discount: number;
  tax: number;
  created_at: string;
}

export async function getSalesAsync(filters?: {
  department_id?: string;
  from_date?: string;
  to_date?: string;
}): Promise<SaleSummary[]> {
  let query = supabase
    .from('sales')
    .select('id, department_id, total, discount, tax, created_at, departments(name)')
    .order('created_at', { ascending: false })
    .limit(200);

  if (filters?.department_id) query = query.eq('department_id', filters.department_id);
  if (filters?.from_date) query = query.gte('created_at', `${filters.from_date}T00:00:00`);
  if (filters?.to_date) query = query.lte('created_at', `${filters.to_date}T23:59:59`);

  const { data, error } = await query;
  if (error) throw error;

  return (data || []).map((row) => ({
    id: row.id,
    department_id: row.department_id,
    department_name: (row.departments as { name: string } | null)?.name,
    total: Number(row.total || 0),
    discount: Number(row.discount || 0),
    tax: Number(row.tax || 0),
    created_at: row.created_at,
  }));
}

export async function getSaleByIdAsync(id: string): Promise<SaleSummary | null> {
  const { data, error } = await supabase
    .from('sales')
    .select('id, department_id, total, discount, tax, created_at, departments(name)')
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return {
    id: data.id,
    department_id: data.department_id,
    department_name: (data.departments as { name: string } | null)?.name,
    total: Number(data.total || 0),
    discount: Number(data.discount || 0),
    tax: Number(data.tax || 0),
    created_at: data.created_at,
  };
}

export async function getSaleItemsAsync(saleId: string): Promise<Array<{
  product: string;
  batch: string;
  quantity: number;
  unit_price: number;
  unit_cost: number;
  line_total: number;
  margin: number;
}>> {
  const { data, error } = await supabase
    .from('sale_items')
    .select('quantity, unit_price, unit_cost, line_total, margin, products(name, sku), batches(batch_number)')
    .eq('sale_id', saleId);

  if (error) throw error;

  return (data || []).map((row) => ({
    product: `${(row.products as { name: string; sku: string } | null)?.name || 'Produto'} (${(row.products as { name: string; sku: string } | null)?.sku || '-'})`,
    batch: (row.batches as { batch_number: string } | null)?.batch_number || '-',
    quantity: row.quantity || 0,
    unit_price: Number(row.unit_price || 0),
    unit_cost: Number(row.unit_cost || 0),
    line_total: Number(row.line_total || 0),
    margin: Number(row.margin || 0),
  }));
}

export async function createSaleAsync(params: {
  department_id: string;
  items: SaleItemInput[];
  discount?: number;
  vat_rate?: number;
  notes?: string;
}): Promise<SaleSummary> {
  const { data, error } = await supabase.rpc('create_sale', {
    _department_id: params.department_id,
    _items: params.items,
    _discount: params.discount ?? 0,
    _tax: 0,
    _vat_rate: params.vat_rate ?? 0,
    _notes: params.notes ?? null,
  });

  if (error) throw error;

  return {
    id: data.id,
    department_id: data.department_id,
    total: Number(data.total || 0),
    discount: Number(data.discount || 0),
    tax: Number(data.tax || 0),
    created_at: data.created_at,
  };
}
