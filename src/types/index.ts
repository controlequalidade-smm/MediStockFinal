// ============================================
// MediStock - Tipos TypeScript
// Sistema de Stock Clínico - Modelo Refatorado
// TODOS os IDs são UUID strings
// ============================================

// ========== ENUMS ==========

export type UserRole = 
  | 'super_admin' 
  | 'director'
  | 'admin' 
  | 'manager' 
  | 'pharmacy_manager'
  | 'pharmacy_technician' 
  | 'department_technician';

/**
 * Tipos de movimento de stock (public.stock_movements.movement_type).
 * Registo append-only do ledger de inventário; não é o ciclo de vida de Transfer.
 */
export type MovementType = 
  | 'purchase' 
  | 'return' 
  | 'adjustment_positive' 
  | 'consumption' 
  | 'breakage' 
  | 'adjustment_negative'
  | 'transfer_out'
  | 'transfer_in'
  | 'transfer_reversal'
  | 'sale';

/**
 * Estado canónico de public.transfers.status (CHECK constraint na BD).
 * Ciclo de vida logístico; mutações via RPC (ex.: rpc_transfer_dispatch / rpc_transfer_receive).
 */
export type TransferStatus =
  | 'draft'
  | 'dispatched'
  | 'partially_received'
  | 'received'
  | 'rejected'
  | 'cancelled';

/**
 * Estado canónico de public.requisitions.status (CHECK constraint na BD).
 * Ciclo de vida de negócio; mutações via RPC (ex.: rpc_requisition_submit / approve / reject).
 */
export type RequisitionStatus =
  | 'draft'
  | 'submitted'
  | 'approved'
  | 'rejected'
  | 'partially_fulfilled'
  | 'fulfilled'
  | 'partially_received'
  | 'received'
  | 'cancelled';

export type BatchStatus = 
  | 'valid' 
  | 'expiring_soon' 
  | 'expired';

export type StockAlertType = 
  | 'below_minimum' 
  | 'above_maximum' 
  | 'expiring' 
  | 'expired';

export type MovementSource = 
  | 'manual'
  | 'transfer'
  | 'purchase'
  | 'adjustment'
  | 'system';

export type EventType =
  | 'TRANSFER_CREATED'
  | 'TRANSFER_CONFIRMED'
  | 'TRANSFER_REJECTED'
  | 'PURCHASE_RECORDED'
  | 'CONSUMPTION_RECORDED'
  | 'BREAKAGE_RECORDED'
  | 'ADJUSTMENT_RECORDED'
  | 'STOCK_BELOW_MIN_ALERT'
  | 'STOCK_ABOVE_MAX_ALERT'
  | 'BATCH_EXPIRING_ALERT'
  | 'BATCH_EXPIRED_ALERT'
  | 'THRESHOLD_UPDATED'
  | 'REQUISITION_CREATED'
  | 'REQUISITION_PROACTIVE_CREATED'
  | 'REQUISITION_SUBMITTED'
  | 'REQUISITION_APPROVED'
  | 'REQUISITION_REJECTED'
  | 'REQUISITION_FULFILLED'
  | 'REQUISITION_PARTIAL_FULFILLMENT'
  | 'REQUISITION_DELETED'
  | 'SECURITY_VIOLATION_ATTEMPT'
  | 'PASSWORD_RESET_BY_ADMIN'
  | 'USER_DISABLED'
  | 'USER_ENABLED'
  | 'ROLE_CHANGED'
  | 'BACKUP_CREATED'
  | 'RESTORE_EXECUTED';

export type EventEntity = 
  | 'transfer'
  | 'movement'
  | 'stock'
  | 'batch'
  | 'department'
  | 'product'
  | 'settings'
  | 'requisition'
  | 'user';

// ========== BASE ENTITIES - TODOS COM UUID STRING ==========

export interface EventLog {
  id: string;
  event_type: EventType;
  entity: EventEntity;
  entity_id: string | null;
  description: string;
  metadata?: Record<string, unknown>;
  user_id: string | null;
  user_name?: string;
  created_at: string;
}

export interface User {
  id: string; // UUID
  username: string;
  name: string;
  email: string;
  role: UserRole;
  department_ids: string[]; // UUIDs dos departamentos associados
  primary_department_id: string | null; // UUID do departamento primário
  primary_department_name?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Department {
  id: string; // UUID
  name: string;
  code: string;
  description: string | null;
  manager_id: string | null; // UUID
  is_central_warehouse: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserDepartment {
  id: string;
  user_id: string;
  department_id: string;
  department_name?: string;
  is_primary: boolean;
  created_at: string;
}

export interface Category {
  id: string; // UUID
  name: string;
  description: string | null;
  parent_id: string | null; // UUID
  is_active: boolean;
  created_at: string;
  updated_at: string;
  subcategories?: Category[];
}

export interface Supplier {
  id: string; // UUID
  name: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  nuit: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string; // UUID
  code: string;
  name: string;
  description: string | null;
  category_id: string | null; // UUID
  category_name?: string;
  supplier_id: string | null; // UUID
  unit_of_measure: string;
  unit_price: number | null;
  min_stock: number | null;
  max_stock: number | null;
  current_stock: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  brands?: Brand[];
}

export interface Brand {
  id: string; // UUID
  product_id: string; // UUID
  name: string;
  is_active: boolean;
  created_at: string;
}

export interface DepartmentProductSettings {
  id: string; // UUID
  department_id: string; // UUID
  department_name?: string;
  product_id: string; // UUID
  product_name?: string;
  stock_minimum: number;
  stock_maximum: number;
  created_at: string;
  updated_at: string;
}

export interface Batch {
  id: string; // UUID
  product_id: string; // UUID
  product_name?: string;
  product_code?: string;
  brand_id: string | null; // UUID
  brand_name?: string;
  batch_number: string;
  expiry_date: string | null;
  manufacture_date: string | null;
  unit_cost: number;
  quantity: number;
  current_quantity?: number; // Quantidade actual (alias para UI)
  department_id?: string | null; // UUID do departamento
  department_name?: string; // Nome do departamento
  status: BatchStatus;
  is_active: boolean;
  created_at: string;
  updated_at?: string;
}

export interface StockItem {
  product_id: string; // UUID
  product_code: string;
  product_name: string;
  category_name: string;
  unit_of_measure: string;
  department_id: string; // UUID
  department_name: string;
  total_quantity: number;
  total_value: number;
  stock_minimum: number;
  stock_maximum: number;
  alert_type: StockAlertType | null;
  batches: Batch[];
}

/**
 * Vista de domínio para uma linha de public.stock_movements (ledger de inventário).
 * transfer_in / transfer_out são tipos de movimento no ledger, não entidades Transfer.
 */
export interface Movement {
  id: string; // UUID
  type: MovementType;
  batch_id: string | null; // UUID
  batch_number?: string;
  product_id: string; // UUID
  product_name?: string;
  product_code?: string;
  brand_name?: string;
  quantity: number;
  unit_cost: number;
  department_id: string | null; // UUID
  department_name?: string;
  supplier_id: string | null; // UUID
  supplier_name?: string;
  user_id: string | null; // UUID (created_by)
  user_name?: string;
  notes: string | null;
  reference_id: string | null; // UUID
  reference_type: 'transfer' | 'movement' | null;
  source: MovementSource;
  created_at: string;
}

/**
 * Cabeçalho de transferência logística (public.transfers).
 * Entidade de execução ligada a requisitions; não é um agregado sintético de stock_movements.
 * Campos from_/to_/confirmed_* mantêm nomes legados na camada app até migração dos stores (Fase 3.1B+).
 * BD: source_department_id, target_department_id, requisition_id, dispatched_at, received_at, …
 */
export interface Transfer {
  id: string; // UUID
  from_department_id: string; // UUID — BD: source_department_id
  from_department_name?: string;
  to_department_id: string; // UUID — BD: target_department_id
  to_department_name?: string;
  status: TransferStatus;
  requisition_id?: string | null; // UUID — public.transfers.requisition_id
  notes: string | null;
  created_by: string; // UUID
  created_by_name?: string;
  dispatched_at?: string | null;
  received_at?: string | null;
  /** @deprecated Usar dispatched_at — mantido para leitura legacy */
  confirmed_by: string | null;
  confirmed_by_name?: string;
  /** @deprecated Usar dispatched_at */
  confirmed_at: string | null;
  rejected_reason: string | null;
  created_at: string;
  updated_at: string;
  items: TransferItem[];
}

/**
 * Linha de transferência (public.transfer_items).
 * Quantidades canónicas na BD: quantity_approved, quantity_dispatched, quantity_received, quantity_rejected.
 */
export interface TransferItem {
  id: string; // UUID
  transfer_id: string; // UUID
  batch_id: string | null; // UUID — opcional na BD
  batch_number?: string;
  product_id: string; // UUID
  product_name?: string;
  brand_name?: string;
  quantity_approved?: number;
  quantity_dispatched?: number;
  quantity_received?: number;
  quantity_rejected?: number;
  /** Legado store/UI — não confundir com quantity_* canónicas */
  quantity: number;
  unit_cost: number;
}

// ========== REQUISIÇÕES DE STOCK ==========

/**
 * Cabeçalho de requisição (public.requisitions).
 * status segue RequisitionStatus; transições via RPC, não UPDATE directo na UI.
 */
export interface Requisition {
  id: string; // UUID
  department_id: string; // UUID
  department_name?: string;
  status: RequisitionStatus;
  requested_by: string; // UUID
  requested_by_name?: string;
  approved_by: string | null; // UUID
  approved_by_name?: string;
  justification_text: string | null;
  rejection_reason: string | null;
  closure_reason?: string | null;
  transfer_id: string | null; // UUID
  is_proactive: boolean;
  created_at: string;
  updated_at: string;
  items: RequisitionItem[];
}

export interface RequisitionItem {
  id: string; // UUID
  requisition_id: string; // UUID
  product_id: string; // UUID
  product_name?: string;
  product_code?: string;
  current_stock: number;
  min_stock: number;
  max_stock: number;
  consumption_30d: number;
  consumption_60d: number;
  consumption_90d: number;
  avg_monthly_consumption: number;
  suggested_quantity: number;
  requested_quantity: number;
  quantity_adjustment_reason?: string | null;
  approved_quantity: number | null;
  delivered_quantity: number;
  central_stock_at_approval?: number | null;
  justification_per_item: string | null;
}

export interface DepartmentProductPolicy {
  id: string; // UUID
  department_id: string; // UUID
  department_name?: string;
  product_id: string; // UUID
  product_name?: string;
  product_code?: string;
  min_quantity: number;
  max_quantity: number | null;
  created_at: string;
  updated_at: string;
}

// ========== API PAYLOADS ==========

export interface LoginPayload {
  username: string;
  password: string;
}

export interface CreateDepartmentPayload {
  name: string;
  code: string;
  description?: string;
  is_central_warehouse?: boolean;
}

export interface UpdateDepartmentPayload {
  name?: string;
  code?: string;
  description?: string;
  is_central_warehouse?: boolean;
  is_active?: boolean;
}

export interface CreateSupplierPayload {
  name: string;
  contact_name?: string;
  phone?: string;
  email?: string;
  address?: string;
  nuit?: string;
  notes?: string;
}

export interface UpdateSupplierPayload {
  name?: string;
  contact_name?: string;
  phone?: string;
  email?: string;
  address?: string;
  nuit?: string;
  notes?: string;
  is_active?: boolean;
}

export interface CreateCategoryPayload {
  name: string;
  description?: string;
  parent_id?: string;
}

export interface UpdateCategoryPayload {
  name?: string;
  description?: string;
  parent_id?: string;
  is_active?: boolean;
}

export interface CreateProductPayload {
  code: string;
  name: string;
  description?: string;
  category_id?: string;
  supplier_id?: string;
  unit_of_measure: string;
  unit_price?: number;
  min_stock?: number;
  max_stock?: number;
}

export interface UpdateProductPayload {
  code?: string;
  name?: string;
  description?: string;
  category_id?: string;
  supplier_id?: string;
  unit_of_measure?: string;
  unit_price?: number;
  min_stock?: number;
  max_stock?: number;
  is_active?: boolean;
}

export interface CreateBrandPayload {
  name: string;
}

export interface CreateBatchPayload {
  product_id: string;
  brand_id?: string;
  batch_number: string;
  expiry_date?: string;
  manufacture_date?: string;
  unit_cost: number;
  quantity: number;
}

export interface CreateDepartmentProductSettingsPayload {
  department_id: string;
  product_id: string;
  stock_minimum: number;
  stock_maximum: number;
}

export interface UpdateDepartmentProductSettingsPayload {
  stock_minimum?: number;
  stock_maximum?: number;
}

export interface CreatePurchaseMovementPayload {
  product_id: string;
  brand_id?: string;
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
  notes?: string;
}

export interface CreateMovementPayload {
  batch_id: string;
  product_id: string;
  quantity: number;
  type: MovementType;
  department_id: string;
  notes?: string;
}

export interface CreateTransferPayload {
  from_department_id: string;
  to_department_id: string;
  items: {
    batch_id: string;
    quantity: number;
  }[];
  notes?: string;
}

export interface CreateUserPayload {
  username: string;
  password: string;
  name: string;
  email: string;
  role: UserRole;
  department_ids?: string[];
  primary_department_id?: string;
}

export interface UpdateUserPayload {
  name?: string;
  email?: string;
  role?: UserRole;
  department_ids?: string[];
  primary_department_id?: string;
  is_active?: boolean;
}

// ========== API RESPONSES ==========

export interface ApiResponse<T> {
  data: T;
  message?: string;
}

export interface ApiError {
  error: string;
  message: string;
  details?: Record<string, string>;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
}

export interface StockAlert {
  product_id: string;
  product_name: string;
  product_code: string;
  department_id: string;
  department_name: string;
  alert_type: StockAlertType;
  current_quantity: number;
  threshold: number;
  batch_id?: string;
  batch_number?: string;
  expiry_date?: string;
  days_until_expiry?: number;
}

export interface DashboardStats {
  total_products: number;
  total_batches: number;
  total_stock_value: number;
  low_stock_alerts: number;
  expiring_soon: number;
  expired: number;
  pending_transfers: number;
  movements_today: number;
  entries_today: number;
  exits_today: number;
}

// ========== FILTER TYPES ==========

export interface MovementFilters {
  type?: MovementType;
  source?: MovementSource;
  department_id?: string;
  product_id?: string;
  supplier_id?: string;
  from_date?: string;
  to_date?: string;
  page?: number;
  per_page?: number;
}

/** Filtros para listagem de public.transfers (ciclo logístico), não para stock_movements. */
export interface TransferFilters {
  status?: TransferStatus;
  from_department_id?: string;
  to_department_id?: string;
  from_date?: string;
  to_date?: string;
  page?: number;
  per_page?: number;
}

export interface StockFilters {
  department_id?: string;
  category_id?: string;
  search?: string;
  alert_only?: boolean;
}

export interface BatchFilters {
  product_id?: string;
  brand_id?: string;
  department_id?: string;
  status?: BatchStatus;
  expiring_days?: number;
}

export interface SupplierFilters {
  search?: string;
  is_active?: boolean;
  page?: number;
  per_page?: number;
}

// ========== REPORT TYPES ==========

export interface ReportExportOptions {
  format: 'xlsx' | 'csv' | 'pdf';
  title?: string;
  from_date?: string;
  to_date?: string;
  department_id?: string;
  supplier_id?: string;
}

export interface StockReport {
  generated_at: string;
  generated_by: string;
  department?: string;
  items: StockItem[];
  summary: {
    total_products: number;
    total_quantity: number;
    total_value: number;
    alerts_count: number;
  };
}

export interface MovementReport {
  generated_at: string;
  generated_by: string;
  period: {
    from: string;
    to: string;
  };
  department?: string;
  movements: Movement[];
  summary: {
    total_entries: number;
    total_exits: number;
    total_value_in: number;
    total_value_out: number;
    by_type: Record<MovementType, { count: number; total_quantity: number; total_value: number }>;
  };
}

export interface ConsumptionReport {
  generated_at: string;
  generated_by: string;
  period: {
    from: string;
    to: string;
  };
  department_id: string;
  department_name: string;
  items: {
    product_id: string;
    product_name: string;
    product_code: string;
    category_name: string;
    quantity_consumed: number;
    total_cost: number;
  }[];
  summary: {
    total_items: number;
    total_quantity: number;
    total_cost: number;
  };
}

export interface SupplierPurchaseReport {
  generated_at: string;
  generated_by: string;
  period: {
    from: string;
    to: string;
  };
  supplier_id: string;
  supplier_name: string;
  purchases: {
    movement_id: string;
    date: string;
    product_name: string;
    batch_number: string;
    quantity: number;
    unit_cost: number;
    total_cost: number;
  }[];
  summary: {
    total_purchases: number;
    total_quantity: number;
    total_value: number;
  };
}

export interface MonthlyExpenseReport {
  generated_at: string;
  generated_by: string;
  period: {
    from: string;
    to: string;
  };
  expenses_by_department: {
    department_id: string;
    department_name: string;
    total_consumed: number;
    by_category: {
      category_name: string;
      total: number;
    }[];
  }[];
  summary: {
    total_expenses: number;
  };
}
