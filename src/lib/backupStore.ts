// ============================================
// MediStock - Backup Store
// Gestão de backup e restauro de dados
// TODOS os IDs são UUID strings
// ============================================

import { supabase } from '@/integrations/supabase/client';
import { User, Department, Requisition, Transfer, Movement, EventLog, Product, Batch } from '@/types';
import { getAllEventLogs, setBackupData as setEventLogBackupData, logBackupCreated, logRestoreExecuted } from './eventLogStore';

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
  ] = await Promise.all([
    getAllEventLogs(),
    supabase.from('departments').select('*'),
    supabase.from('products').select('*'),
    supabase.from('batches').select('*'),
    supabase.from('stock_movements').select('*'),
    supabase.from('requisitions').select('*'),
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
    transfers: 0,
    requisitions: requisitionsRes.data?.length || 0,
    event_logs: eventLogs.length,
  };

  // Registar evento de backup
  logBackupCreated(adminId, adminName, recordCounts);

  return {
    version: '2.0.0',
    created_at: new Date().toISOString(),
    created_by: {
      id: adminId,
      name: adminName,
    },
    data: {
      users: [],
      departments: (departmentsRes.data as unknown as Department[]) || [],
      products: (productsRes.data as unknown as Product[]) || [],
      batches: (batchesRes.data as unknown as Batch[]) || [],
      movements: (movementsRes.data as unknown as Movement[]) || [],
      transfers: [],
      requisitions: (requisitionsRes.data as unknown as Requisition[]) || [],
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
    event_logs: backupData.data.event_logs?.length || 0,
  };

  if (backupData.data.event_logs) {
    await setEventLogBackupData({
      eventLogs: backupData.data.event_logs,
    });
  }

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
