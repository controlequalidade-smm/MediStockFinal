// ============================================
// MediStock - Backup Store
// Gestão de backup e restauro de dados
// TODOS os IDs são UUID strings
// ============================================

import { supabase } from '@/integrations/supabase/client';
import { User, Department, Requisition, Transfer, Movement, EventLog, Product, Batch } from '@/types';
import type { Tables } from '@/integrations/supabase/types';
import type {
  DbRequisitionRow,
} from '@/integrations/supabase/domainTypes';
import { getAllEventLogs, logBackupCreated, logRestoreExecuted } from './eventLogStore';
import { resolveRequisitionStatus } from '@/domain/statusRegistry';
import { getTransfersAsync } from './transferStore';

// ========== BACKUP DATA STRUCTURE ==========

export interface BackupData {
  version: string;
  created_at: string;
  created_by: {
    id: string;
    name: string;
  };
  data: {
    users: User[];
    departments: Department[];
    products: Product[];
    batches: Batch[];
    movements: Movement[];
    transfers: Transfer[];
    requisitions: Requisition[];
    event_logs: EventLog[];
  };
  record_counts: Record<string, number>;
}

// ========== BACKUP OPERATIONS ==========

/**
 * Cria um backup completo de todos os dados do sistema
 * NOTA: Em produção, isto buscaria dados do Supabase
 */
export async function createBackup(adminId: string, adminName: string): Promise<BackupData> {
  const [
    eventLogs,
    departmentsRes,
    productsRes,
    batchesRes,
    movementsRes,
    requisitionsRes,
    transfersData,
  ] = await Promise.all([
    getAllEventLogs(),
    supabase.from('departments').select('*'),
    supabase.from('products').select('*'),
    supabase.from('batches').select('*'),
    supabase.from('stock_movements').select('*'),
    supabase.from('requisitions').select('*'),
    getTransfersAsync(),
  ]);

  if (departmentsRes.error) throw departmentsRes.error;
  if (productsRes.error) throw productsRes.error;
  if (batchesRes.error) throw batchesRes.error;
  if (movementsRes.error) throw movementsRes.error;
  if (requisitionsRes.error) throw requisitionsRes.error;

  const recordCounts = {
    users: 0,
    departments: departmentsRes.data?.length || 0,
    products: productsRes.data?.length || 0,
    batches: batchesRes.data?.length || 0,
    movements: movementsRes.data?.length || 0,
    transfers: transfersData.length,
    requisitions: requisitionsRes.data?.length || 0,
    event_logs: eventLogs.length,
  };

  // Registar evento de backup
  logBackupCreated(adminId, adminName, recordCounts);

  const departments: Department[] = (departmentsRes.data ?? []).map((d: Tables<'departments'>) => ({
    id: d.id,
    name: d.name,
    code: d.name.substring(0, 3).toUpperCase(),
    description: d.description,
    manager_id: d.manager_id,
    is_central_warehouse: d.is_central_warehouse ?? false,
    is_active: true,
    created_at: d.created_at,
    updated_at: d.updated_at,
  }));

  const products: Product[] = (productsRes.data ?? []).map((p: Tables<'products'>) => ({
    id: p.id,
    code: p.sku ?? '',
    name: p.name,
    description: p.description,
    category_id: p.category_id,
    supplier_id: p.supplier_id,
    unit_of_measure: p.unit ?? 'un',
    unit_price: p.unit_price,
    min_stock: p.min_stock,
    max_stock: p.max_stock,
    current_stock: p.current_stock,
    is_active: true,
    created_at: p.created_at,
    updated_at: p.updated_at,
  }));

  const batches: Batch[] = (batchesRes.data ?? []).map((b: Tables<'batches'>) => ({
    id: b.id,
    product_id: b.product_id,
    batch_number: b.batch_number,
    expiry_date: b.expiry_date,
    manufacture_date: b.manufacture_date,
    brand_id: null,
    unit_cost: b.unit_cost,
    quantity: b.quantity,
    status: 'valid',
    is_active: true,
    created_at: b.created_at,
  }));

  const movements: Movement[] = (movementsRes.data ?? []).map((m: Tables<'stock_movements'>) => ({
    id: m.id,
    type: m.movement_type as Movement['type'],
    batch_id: m.batch_id,
    product_id: m.product_id,
    quantity: m.quantity,
    unit_cost: m.unit_price ?? m.unit_cost,
    department_id: m.department_id,
    supplier_id: null,
    user_id: m.created_by,
    notes: m.notes,
    reference_id: null,
    reference_type: null,
    source: 'manual',
    created_at: m.created_at,
  }));

  const requisitions: Requisition[] = (requisitionsRes.data ?? []).map((r: DbRequisitionRow) => ({
    id: r.id,
    department_id: r.department_id,
    status: resolveRequisitionStatus(r.status),
    requested_by: r.requester_id,
    approved_by: r.approved_by,
    justification_text: r.notes,
    rejection_reason: r.rejected_reason ?? r.rejection_reason,
    closure_reason: r.closure_reason ?? r.closed_reason,
    transfer_id: null,
    is_proactive: r.is_proactive,
    created_at: r.created_at,
    updated_at: r.updated_at,
    items: [],
  }));

  return {
    version: '2.0.0',
    created_at: new Date().toISOString(),
    created_by: {
      id: adminId,
      name: adminName,
    },
    data: {
      users: [],
      departments,
      products,
      batches,
      movements,
      transfers: transfersData,
      requisitions,
      event_logs: eventLogs,
    },
    record_counts: recordCounts,
  };
}

/**
 * Valida a estrutura de um ficheiro de backup
 */
export function validateBackupFile(data: unknown): { valid: boolean; error?: string } {
  if (!data || typeof data !== 'object') {
    return { valid: false, error: 'Ficheiro inválido: não é um objecto JSON' };
  }

  const backup = data as Partial<BackupData>;

  if (!backup.version) {
    return { valid: false, error: 'Ficheiro inválido: versão não encontrada' };
  }

  if (!backup.created_at) {
    return { valid: false, error: 'Ficheiro inválido: data de criação não encontrada' };
  }

  if (!backup.data) {
    return { valid: false, error: 'Ficheiro inválido: dados não encontrados' };
  }

  return { valid: true };
}

/**
 * Restaura dados a partir de um backup
 * NOTA: Em produção, isto escreveria para o Supabase
 */
export async function restoreBackup(
  backupData: BackupData,
  adminId: string,
  adminName: string
): Promise<{ success: boolean; recordCounts: Record<string, number> }> {
  const recordCounts = {
    users: backupData.data.users?.length || 0,
    departments: backupData.data.departments?.length || 0,
    products: backupData.data.products?.length || 0,
    batches: backupData.data.batches?.length || 0,
    movements: backupData.data.movements?.length || 0,
    transfers: backupData.data.transfers?.length || 0,
    requisitions: backupData.data.requisitions?.length || 0,
    event_logs: 0,
  };

  // Registar evento de restauro
  logRestoreExecuted(adminId, adminName, recordCounts);

  return { success: true, recordCounts };
}

/**
 * Gera um nome de ficheiro para o backup
 */
export function generateBackupFilename(): string {
  const now = new Date();
  const date = now.toISOString().split('T')[0];
  const time = now.toTimeString().split(' ')[0].replace(/:/g, '-');
  return `medistock-backup-${date}-${time}.json`;
}
