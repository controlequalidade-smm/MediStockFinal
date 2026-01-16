// ============================================
// MediStock - Backup Store
// Gestão de backup e restauro de dados
// TODOS os IDs são UUID strings
// ============================================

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
export function createBackup(adminId: string, adminName: string): BackupData {
  const eventLogs = getAllEventLogs();

  const recordCounts = {
    users: 0,
    departments: 0,
    products: 0,
    batches: 0,
    movements: 0,
    transfers: 0,
    requisitions: 0,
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
      departments: [],
      products: [],
      batches: [],
      movements: [],
      transfers: [],
      requisitions: [],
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
export function restoreBackup(
  backupData: BackupData,
  adminId: string,
  adminName: string
): { success: boolean; recordCounts: Record<string, number> } {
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
    setEventLogBackupData({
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
