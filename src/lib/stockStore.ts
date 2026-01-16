// ============================================
// MediStock - Stock Store (Supabase Integration)
// FONTE ÚNICA DE VERDADE: Supabase
// TODOS os IDs são UUID strings
// ============================================

import { supabase } from '@/integrations/supabase/client';
import { Movement, MovementType, Batch, Department, StockAlertType } from '@/types';

// ========== TYPES ==========

export interface DashboardStats {
  totalProducts: number;
  totalBatches: number;
  lowStockAlerts: number;
  expiringSoon: number;
  expired: number;
  movementsToday: number;
  totalStockValue: number;
  entriesTotal: number;
  purchasesTotal: number;
  transfersIn: number;
  exitsTotal: number;
  consumptionTotal: number;
  transfersOut: number;
}

export interface StockAlert {
  id: string;
  product_id: string;
  product_name: string;
  type: StockAlertType;
  severity: 'warning' | 'error';
  current_quantity: number;
  threshold: number;
  department_id?: string;
  department_name?: string;
  batch_id?: string;
  batch_number?: string;
  days_until_expiry?: number;
}

export interface StockItem {
  product_id: string;
  product_code: string;
  product_name: string;
  category_name: string;
  department_id: string | null;
  department_name: string;
  total_quantity: number;
  total_value: number;
  stock_minimum: number;
  stock_maximum: number;
  alert_type: StockAlertType | null;
}

// ========== DASHBOARD STATS (SUPABASE) ==========

export async function getDashboardStatsAsync(departmentId?: string): Promise<DashboardStats> {
  const today = new Date().toISOString().split('T')[0];
  
  const [productsRes, batchesRes, movementsTodayRes, allMovementsRes] = await Promise.all([
    supabase.from('products').select('id, current_stock, unit_price, min_stock', { count: 'exact' }),
    supabase.from('batches').select('id, expiry_date, quantity', { count: 'exact' }),
    supabase.from('stock_movements').select('id', { count: 'exact' })
      .gte('created_at', `${today}T00:00:00`),
    supabase.from('stock_movements').select('movement_type, quantity')
  ]);

  if (productsRes.error) throw productsRes.error;
  if (batchesRes.error) throw batchesRes.error;

  const products = productsRes.data || [];
  const batches = batchesRes.data || [];
  const allMovements = allMovementsRes.data || [];
  
  const now = new Date();
  const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  
  let expired = 0;
  let expiringSoon = 0;
  
  batches.forEach(batch => {
    if (batch.expiry_date) {
      const expiryDate = new Date(batch.expiry_date);
      if (expiryDate < now) {
        expired++;
      } else if (expiryDate <= thirtyDaysFromNow) {
        expiringSoon++;
      }
    }
  });

  const lowStockAlerts = products.filter(p => {
    const stock = p.current_stock ?? 0;
    const minStock = p.min_stock ?? 10;
    return stock < minStock;
  }).length;

  const totalStockValue = products.reduce((acc, p) => {
    const stock = p.current_stock || 0;
    const price = p.unit_price || 0;
    return acc + (stock * Number(price));
  }, 0);

  // Count movement types
  let purchasesTotal = 0;
  let transfersIn = 0;
  let consumptionTotal = 0;
  let transfersOut = 0;

  allMovements.forEach(m => {
    const qty = m.quantity || 0;
    switch (m.movement_type) {
      case 'purchase':
        purchasesTotal += qty;
        break;
      case 'transfer_in':
        transfersIn += qty;
        break;
      case 'consumption':
        consumptionTotal += qty;
        break;
      case 'transfer_out':
        transfersOut += qty;
        break;
    }
  });

  return {
    totalProducts: products.length,
    totalBatches: batches.length,
    lowStockAlerts,
    expiringSoon,
    expired,
    movementsToday: movementsTodayRes.count || 0,
    totalStockValue,
    entriesTotal: purchasesTotal + transfersIn,
    purchasesTotal,
    transfersIn,
    exitsTotal: consumptionTotal + transfersOut,
    consumptionTotal,
    transfersOut,
  };
}

// ========== STOCK ALERTS (SUPABASE) ==========

export async function getStockAlertsAsync(departmentId?: string): Promise<StockAlert[]> {
  const alerts: StockAlert[] = [];
  
  const { data: products, error: productsError } = await supabase
    .from('products')
    .select('id, name, current_stock, min_stock, max_stock');

  if (productsError) throw productsError;

  products?.forEach(product => {
    const stock = product.current_stock ?? 0;
    const minStock = product.min_stock ?? 0;
    const maxStock = product.max_stock;

    if (minStock > 0 && stock < minStock) {
      alerts.push({
        id: `low-${product.id}`,
        product_id: product.id,
        product_name: product.name,
        type: 'below_minimum',
        severity: stock === 0 ? 'error' : 'warning',
        current_quantity: stock,
        threshold: minStock,
      });
    }
    if (maxStock && stock > maxStock) {
      alerts.push({
        id: `high-${product.id}`,
        product_id: product.id,
        product_name: product.name,
        type: 'above_maximum',
        severity: 'warning',
        current_quantity: stock,
        threshold: maxStock,
      });
    }
  });

  const { data: batches, error: batchesError } = await supabase
    .from('batches')
    .select('id, batch_number, product_id, expiry_date, quantity, products(name)')
    .not('expiry_date', 'is', null)
    .gt('quantity', 0);

  if (batchesError) throw batchesError;

  const now = new Date();
  const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  batches?.forEach(batch => {
    if (batch.expiry_date) {
      const expiryDate = new Date(batch.expiry_date);
      const daysUntil = Math.ceil((expiryDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      const productName = (batch.products as { name: string } | null)?.name || 'Produto';
      
      if (expiryDate < now) {
        alerts.push({
          id: `expired-${batch.id}`,
          product_id: batch.product_id,
          product_name: productName,
          type: 'expired',
          severity: 'error',
          current_quantity: batch.quantity,
          threshold: 0,
          batch_id: batch.id,
          batch_number: batch.batch_number,
          days_until_expiry: daysUntil,
        });
      } else if (expiryDate <= thirtyDaysFromNow) {
        alerts.push({
          id: `expiring-${batch.id}`,
          product_id: batch.product_id,
          product_name: productName,
          type: 'expiring',
          severity: 'warning',
          current_quantity: batch.quantity,
          threshold: 0,
          batch_id: batch.id,
          batch_number: batch.batch_number,
          days_until_expiry: daysUntil,
        });
      }
    }
  });

  return alerts;
}

// ========== CONSUMPTION BY DEPARTMENT (SUPABASE) ==========

export async function getConsumptionByDepartmentAsync(departmentId: string, days: number): Promise<number> {
  const fromDate = new Date();
  fromDate.setDate(fromDate.getDate() - days);
  
  const { data, error } = await supabase
    .from('stock_movements')
    .select('quantity')
    .eq('department_id', departmentId)
    .eq('movement_type', 'consumption')
    .gte('created_at', fromDate.toISOString());

  if (error) throw error;

  return (data || []).reduce((sum, m) => sum + (m.quantity || 0), 0);
}

// ========== STOCK ITEMS (SUPABASE) ==========

export async function getStockItemsAsync(departmentId?: string): Promise<StockItem[]> {
  const { data: products, error } = await supabase
    .from('products')
    .select(`
      id, name, sku, current_stock, min_stock, max_stock, unit_price,
      categories(name)
    `)
    .order('name');

  if (error) throw error;

  return (products || []).map(p => {
    const stock = p.current_stock ?? 0;
    const minStock = p.min_stock ?? 0;
    let alertType: StockAlertType | null = null;
    
    if (minStock > 0 && stock < minStock) {
      alertType = 'below_minimum';
    }

    return {
      product_id: p.id,
      product_code: p.sku || '',
      product_name: p.name,
      category_name: (p.categories as { name: string } | null)?.name || 'Geral',
      department_id: null,
      department_name: 'Armazém Central',
      total_quantity: stock,
      total_value: stock * Number(p.unit_price || 0),
      stock_minimum: minStock,
      stock_maximum: p.max_stock ?? 0,
      alert_type: alertType,
    };
  });
}

// ========== MOVEMENTS (SUPABASE) ==========

export async function getMovementsAsync(filters?: {
  type?: MovementType;
  department_id?: string;
  from_date?: string;
  to_date?: string;
}): Promise<Movement[]> {
  let query = supabase
    .from('stock_movements')
    .select(`
      *,
      products(name, sku),
      batches(batch_number),
      departments(name)
    `)
    .order('created_at', { ascending: false })
    .limit(500);

  if (filters?.type) {
    query = query.eq('movement_type', filters.type);
  }
  if (filters?.department_id) {
    query = query.eq('department_id', filters.department_id);
  }
  if (filters?.from_date) {
    query = query.gte('created_at', `${filters.from_date}T00:00:00`);
  }
  if (filters?.to_date) {
    query = query.lte('created_at', `${filters.to_date}T23:59:59`);
  }

  const { data, error } = await query;

  if (error) throw error;

  return (data || []).map(m => ({
    id: m.id,
    type: m.movement_type as MovementType,
    batch_id: m.batch_id,
    batch_number: (m.batches as { batch_number: string } | null)?.batch_number,
    product_id: m.product_id,
    product_name: (m.products as { name: string; sku: string } | null)?.name,
    product_code: (m.products as { name: string; sku: string } | null)?.sku,
    quantity: m.quantity,
    unit_cost: m.unit_price ? Number(m.unit_price) : 0,
    department_id: m.department_id,
    department_name: (m.departments as { name: string } | null)?.name,
    supplier_id: null,
    user_id: m.created_by,
    notes: m.notes,
    reference_id: null,
    reference_type: null,
    source: 'manual' as const,
    created_at: m.created_at,
  }));
}

// ========== DEPARTMENTS (SUPABASE) ==========

export async function getDepartmentsAsync(): Promise<Department[]> {
  const { data, error } = await supabase
    .from('departments')
    .select('*')
    .order('name');

  if (error) throw error;

  return (data || []).map(d => ({
    id: d.id,
    name: d.name,
    code: d.name.substring(0, 3).toUpperCase(),
    description: d.description,
    manager_id: d.manager_id,
    is_central_warehouse: false,
    is_active: true,
    created_at: d.created_at,
    updated_at: d.updated_at,
  }));
}

// ========== PRODUCTS (SUPABASE) ==========

export async function getProductsAsync(): Promise<Array<{
  id: string;
  name: string;
  code: string;
  category_id: string | null;
  category_name: string;
  unit_of_measure: string;
  current_stock: number;
  min_stock: number | null;
  max_stock: number | null;
  unit_price: number | null;
}>> {
  const { data, error } = await supabase
    .from('products')
    .select(`
      id, name, sku, description, unit, current_stock, min_stock, max_stock, unit_price,
      category_id, categories(name)
    `)
    .order('name');

  if (error) throw error;

  return (data || []).map(p => ({
    id: p.id,
    name: p.name,
    code: p.sku || '',
    category_id: p.category_id,
    category_name: (p.categories as { name: string } | null)?.name || 'Geral',
    unit_of_measure: p.unit || 'un',
    current_stock: p.current_stock ?? 0,
    min_stock: p.min_stock,
    max_stock: p.max_stock,
    unit_price: p.unit_price ? Number(p.unit_price) : null,
  }));
}

// ========== BATCHES (SUPABASE) ==========

export async function getBatchesAsync(productId?: string): Promise<Batch[]> {
  let query = supabase
    .from('batches')
    .select(`
      *,
      products(name, sku)
    `)
    .gt('quantity', 0)
    .order('expiry_date', { ascending: true });

  if (productId) {
    query = query.eq('product_id', productId);
  }

  const { data, error } = await query;

  if (error) throw error;

  const now = new Date();
  const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  return (data || []).map(b => {
    let status: 'valid' | 'expiring_soon' | 'expired' = 'valid';
    if (b.expiry_date) {
      const expiryDate = new Date(b.expiry_date);
      if (expiryDate < now) {
        status = 'expired';
      } else if (expiryDate <= thirtyDaysFromNow) {
        status = 'expiring_soon';
      }
    }

    return {
      id: b.id,
      product_id: b.product_id,
      product_name: (b.products as { name: string; sku: string } | null)?.name,
      product_code: (b.products as { name: string; sku: string } | null)?.sku,
      brand_id: null,
      brand_name: undefined,
      batch_number: b.batch_number,
      expiry_date: b.expiry_date || '',
      manufacture_date: b.manufacture_date,
      unit_cost: 0,
      current_quantity: b.quantity,
      quantity: b.quantity,
      department_id: null,
      department_name: 'Armazém Central',
      status,
      is_active: true,
      created_at: b.created_at,
    };
  });
}

export async function getAllBatchesAsync(): Promise<Batch[]> {
  return getBatchesAsync();
}

// ========== MOVEMENT OPERATIONS (SUPABASE) ==========

export interface CreateMovementData {
  type: MovementType;
  batch_id: string;
  product_id: string;
  quantity: number;
  unit_cost: number;
  department_id: string | null;
  user_id: string;
  notes?: string;
}

export async function createMovementAsync(data: CreateMovementData): Promise<Movement> {
  const { data: movement, error } = await supabase
    .from('stock_movements')
    .insert({
      movement_type: data.type,
      batch_id: data.batch_id,
      product_id: data.product_id,
      quantity: data.quantity,
      unit_price: data.unit_cost,
      department_id: data.department_id,
      created_by: data.user_id,
      notes: data.notes,
    })
    .select()
    .single();

  if (error) throw error;

  // Update batch quantity
  const isEntry = ['purchase', 'return', 'adjustment_positive', 'transfer_in'].includes(data.type);
  const quantityChange = isEntry ? data.quantity : -data.quantity;

  // Update batch quantity
  const { data: batch } = await supabase
    .from('batches')
    .select('quantity')
    .eq('id', data.batch_id)
    .single();

  if (batch) {
    await supabase
      .from('batches')
      .update({ quantity: batch.quantity + quantityChange })
      .eq('id', data.batch_id);
  }

  // Update product stock
  const { data: batchData } = await supabase
    .from('batches')
    .select('product_id')
    .eq('id', data.batch_id)
    .single();

  if (batchData) {
    const { data: totalStock } = await supabase
      .from('batches')
      .select('quantity')
      .eq('product_id', batchData.product_id);

    const newStock = (totalStock || []).reduce((sum, b) => sum + b.quantity, 0);

    await supabase
      .from('products')
      .update({ current_stock: newStock })
      .eq('id', batchData.product_id);
  }

  return {
    id: movement.id,
    type: movement.movement_type as MovementType,
    batch_id: movement.batch_id,
    product_id: movement.product_id,
    quantity: movement.quantity,
    unit_cost: movement.unit_price ? Number(movement.unit_price) : 0,
    department_id: movement.department_id,
    supplier_id: null,
    user_id: movement.created_by,
    notes: movement.notes,
    reference_id: null,
    reference_type: null,
    source: 'manual',
    created_at: movement.created_at,
  };
}

// ========== PURCHASE REGISTRATION ==========

export interface RegisterPurchaseData {
  product_id: string;
  batch_id?: string;
  new_batch?: {
    batch_number: string;
    expiry_date?: string;
    manufacture_date?: string;
  };
  quantity: number;
  unit_cost: number;
  supplier_id?: string;
  department_id: string;
  user_id: string;
  notes?: string;
}

export async function registerPurchaseAsync(data: RegisterPurchaseData): Promise<{ movement: Movement; batch: Batch }> {
  let batchId = data.batch_id;

  // Create new batch if needed
  if (!batchId && data.new_batch) {
    const { data: newBatch, error: batchError } = await supabase
      .from('batches')
      .insert({
        product_id: data.product_id,
        batch_number: data.new_batch.batch_number,
        expiry_date: data.new_batch.expiry_date || null,
        manufacture_date: data.new_batch.manufacture_date || null,
        quantity: 0, // Will be updated by movement
      })
      .select()
      .single();

    if (batchError) throw batchError;
    batchId = newBatch.id;
  }

  if (!batchId) {
    throw new Error('Batch ID is required');
  }

  // Create movement
  const movement = await createMovementAsync({
    type: 'purchase',
    batch_id: batchId,
    product_id: data.product_id,
    quantity: data.quantity,
    unit_cost: data.unit_cost,
    department_id: data.department_id,
    user_id: data.user_id,
    notes: data.notes,
  });

  // Fetch updated batch
  const { data: batch, error: batchFetchError } = await supabase
    .from('batches')
    .select('*, products(name, sku)')
    .eq('id', batchId)
    .single();

  if (batchFetchError) throw batchFetchError;

  return {
    movement,
    batch: {
      id: batch.id,
      product_id: batch.product_id,
      product_name: (batch.products as { name: string; sku: string } | null)?.name,
      product_code: (batch.products as { name: string; sku: string } | null)?.sku,
      brand_id: null,
      batch_number: batch.batch_number,
      expiry_date: batch.expiry_date || '',
      manufacture_date: batch.manufacture_date,
      unit_cost: data.unit_cost,
      quantity: batch.quantity,
      status: 'valid' as const,
      is_active: true,
      created_at: batch.created_at,
    },
  };
}

// ========== SUPPLIERS (SUPABASE) ==========

export async function getSuppliersAsync(): Promise<Array<{
  id: string;
  name: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
}>> {
  const { data, error } = await supabase
    .from('suppliers')
    .select('id, name, contact_name, phone, email')
    .order('name');

  if (error) throw error;

  return data || [];
}
