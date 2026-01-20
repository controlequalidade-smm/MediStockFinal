// ============================================
// MediStock - Event Log Store
// Auditoria de eventos de negócio
// TODOS os IDs são UUID strings
// ============================================

import { supabase } from '@/integrations/supabase/client';
import { EventLog, EventType, EventEntity } from '@/types';

// ========== EVENT LOG CREATION ==========

export interface CreateEventLogData {
  event_type: EventType;
  entity: EventEntity;
  entity_id: string | null;
  description: string;
  metadata?: Record<string, unknown>;
  user_id: string | null;
  user_name?: string;
}

/**
 * Cria um novo evento de auditoria
 * Eventos NÃO afectam stock - são apenas rasto de decisões
 */
export function createEventLog(data: CreateEventLogData): EventLog {
  const eventLog: EventLog = {
    id: crypto.randomUUID(),
    event_type: data.event_type,
    entity: data.entity,
    entity_id: data.entity_id,
    description: data.description,
    metadata: data.metadata,
    user_id: data.user_id,
    user_name: data.user_name,
    created_at: new Date().toISOString(),
  };

  void supabase.from('event_logs').insert({
    id: eventLog.id,
    event_type: eventLog.event_type,
    entity: eventLog.entity,
    entity_id: eventLog.entity_id,
    description: eventLog.description,
    metadata: eventLog.metadata ?? null,
    user_id: eventLog.user_id,
    user_name: eventLog.user_name ?? null,
    created_at: eventLog.created_at,
  });

  console.log(`📋 Event logged: ${eventLog.event_type} | ${eventLog.description}`);

  return eventLog;
}

// ========== QUERY FUNCTIONS ==========

/**
 * Obtém todos os eventos ordenados por data (mais recente primeiro)
 */
export async function getAllEventLogs(): Promise<EventLog[]> {
  const { data, error } = await supabase
    .from('event_logs')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data || [];
}

/**
 * Obtém eventos filtrados
 */
export async function getEventLogs(filters?: {
  event_type?: EventType;
  entity?: EventEntity;
  entity_id?: string;
  user_id?: string;
  from_date?: string;
  to_date?: string;
}): Promise<EventLog[]> {
  let query = supabase
    .from('event_logs')
    .select('*')
    .order('created_at', { ascending: false });

  if (filters?.event_type) query = query.eq('event_type', filters.event_type);
  if (filters?.entity) query = query.eq('entity', filters.entity);
  if (filters?.entity_id) query = query.eq('entity_id', filters.entity_id);
  if (filters?.user_id) query = query.eq('user_id', filters.user_id);
  if (filters?.from_date) query = query.gte('created_at', filters.from_date);
  if (filters?.to_date) query = query.lte('created_at', filters.to_date);

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

/**
 * Obtém eventos relacionados a uma entidade específica
 */
export async function getEventsByEntity(entity: EventEntity, entityId: string): Promise<EventLog[]> {
  const { data, error } = await supabase
    .from('event_logs')
    .select('*')
    .eq('entity', entity)
    .eq('entity_id', entityId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data || [];
}

/**
 * Obtém evento por ID
 */
export async function getEventLogById(id: string): Promise<EventLog | null> {
  const { data, error } = await supabase
    .from('event_logs')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  return data || null;
}

/**
 * Obtém contagem de eventos por tipo
 */
export async function getEventCountByType(): Promise<Record<EventType, number>> {
  const logs = await getAllEventLogs();
  const counts: Partial<Record<EventType, number>> = {};

  for (const event of logs) {
    counts[event.event_type] = (counts[event.event_type] || 0) + 1;
  }

  return counts as Record<EventType, number>;
}

/**
 * Obtém eventos recentes (últimas 24 horas)
 */
export async function getRecentEvents(hoursAgo: number = 24): Promise<EventLog[]> {
  const cutoff = new Date();
  cutoff.setHours(cutoff.getHours() - hoursAgo);

  const { data, error } = await supabase
    .from('event_logs')
    .select('*')
    .gte('created_at', cutoff.toISOString())
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data || [];
}

// ========== HELPER FUNCTIONS FOR COMMON EVENTS ==========

export function logTransferCreated(
  transferId: string,
  fromDept: string,
  toDept: string,
  itemCount: number,
  userId: string,
  userName: string
): EventLog {
  return createEventLog({
    event_type: 'TRANSFER_CREATED',
    entity: 'transfer',
    entity_id: transferId,
    description: `Transferência criada: ${fromDept} → ${toDept} (${itemCount} itens)`,
    metadata: { fromDept, toDept, itemCount },
    user_id: userId,
    user_name: userName,
  });
}

export function logTransferConfirmed(
  transferId: string,
  fromDept: string,
  toDept: string,
  userId: string,
  userName: string
): EventLog {
  return createEventLog({
    event_type: 'TRANSFER_CONFIRMED',
    entity: 'transfer',
    entity_id: transferId,
    description: `Transferência confirmada: ${fromDept} → ${toDept}`,
    metadata: { fromDept, toDept },
    user_id: userId,
    user_name: userName,
  });
}

export function logTransferRejected(
  transferId: string,
  reason: string,
  userId: string,
  userName: string
): EventLog {
  return createEventLog({
    event_type: 'TRANSFER_REJECTED',
    entity: 'transfer',
    entity_id: transferId,
    description: `Transferência rejeitada: ${reason}`,
    metadata: { reason },
    user_id: userId,
    user_name: userName,
  });
}

export function logPurchaseRecorded(
  movementId: string,
  productName: string,
  quantity: number,
  supplierName: string,
  userId: string,
  userName: string
): EventLog {
  return createEventLog({
    event_type: 'PURCHASE_RECORDED',
    entity: 'movement',
    entity_id: movementId,
    description: `Compra registada: ${quantity}× ${productName} de ${supplierName}`,
    metadata: { productName, quantity, supplierName },
    user_id: userId,
    user_name: userName,
  });
}

export function logConsumptionRecorded(
  movementId: string,
  productName: string,
  quantity: number,
  departmentName: string,
  userId: string,
  userName: string
): EventLog {
  return createEventLog({
    event_type: 'CONSUMPTION_RECORDED',
    entity: 'movement',
    entity_id: movementId,
    description: `Consumo registado: ${quantity}× ${productName} em ${departmentName}`,
    metadata: { productName, quantity, departmentName },
    user_id: userId,
    user_name: userName,
  });
}

export function logBreakageRecorded(
  movementId: string,
  productName: string,
  quantity: number,
  departmentName: string,
  userId: string,
  userName: string
): EventLog {
  return createEventLog({
    event_type: 'BREAKAGE_RECORDED',
    entity: 'movement',
    entity_id: movementId,
    description: `Quebra registada: ${quantity}× ${productName} em ${departmentName}`,
    metadata: { productName, quantity, departmentName },
    user_id: userId,
    user_name: userName,
  });
}

export function logAdjustmentRecorded(
  movementId: string,
  productName: string,
  quantity: number,
  isPositive: boolean,
  departmentName: string,
  userId: string,
  userName: string
): EventLog {
  return createEventLog({
    event_type: 'ADJUSTMENT_RECORDED',
    entity: 'movement',
    entity_id: movementId,
    description: `Ajuste ${isPositive ? 'positivo' : 'negativo'}: ${isPositive ? '+' : '-'}${quantity}× ${productName} em ${departmentName}`,
    metadata: { productName, quantity, isPositive, departmentName },
    user_id: userId,
    user_name: userName,
  });
}

export function logStockBelowMinAlert(
  productId: string,
  productName: string,
  currentQty: number,
  minQty: number,
  departmentName: string
): EventLog {
  return createEventLog({
    event_type: 'STOCK_BELOW_MIN_ALERT',
    entity: 'stock',
    entity_id: productId,
    description: `Alerta: ${productName} abaixo do mínimo em ${departmentName} (${currentQty}/${minQty})`,
    metadata: { productName, currentQty, minQty, departmentName },
    user_id: null,
  });
}

export function logStockAboveMaxAlert(
  productId: string,
  productName: string,
  currentQty: number,
  maxQty: number,
  departmentName: string
): EventLog {
  return createEventLog({
    event_type: 'STOCK_ABOVE_MAX_ALERT',
    entity: 'stock',
    entity_id: productId,
    description: `Alerta: ${productName} acima do máximo em ${departmentName} (${currentQty}/${maxQty})`,
    metadata: { productName, currentQty, maxQty, departmentName },
    user_id: null,
  });
}

export function logBatchExpiringAlert(
  batchId: string,
  batchNumber: string,
  productName: string,
  daysUntilExpiry: number
): EventLog {
  return createEventLog({
    event_type: 'BATCH_EXPIRING_ALERT',
    entity: 'batch',
    entity_id: batchId,
    description: `Alerta: Lote ${batchNumber} (${productName}) expira em ${daysUntilExpiry} dias`,
    metadata: { batchNumber, productName, daysUntilExpiry },
    user_id: null,
  });
}

export function logBatchExpiredAlert(
  batchId: string,
  batchNumber: string,
  productName: string
): EventLog {
  return createEventLog({
    event_type: 'BATCH_EXPIRED_ALERT',
    entity: 'batch',
    entity_id: batchId,
    description: `Alerta: Lote ${batchNumber} (${productName}) expirou`,
    metadata: { batchNumber, productName },
    user_id: null,
  });
}

// ========== REQUISITION EVENTS ==========

export function logRequisitionCreated(
  requisitionId: string,
  departmentName: string,
  itemCount: number,
  userId: string,
  userName: string
): EventLog {
  return createEventLog({
    event_type: 'REQUISITION_CREATED',
    entity: 'requisition',
    entity_id: requisitionId,
    description: `Requisição criada por ${departmentName} (${itemCount} itens)`,
    metadata: { departmentName, itemCount },
    user_id: userId,
    user_name: userName,
  });
}

export function logRequisitionProactiveCreated(
  requisitionId: string,
  departmentName: string,
  itemCount: number,
  userId: string,
  userName: string
): EventLog {
  return createEventLog({
    event_type: 'REQUISITION_PROACTIVE_CREATED',
    entity: 'requisition',
    entity_id: requisitionId,
    description: `Requisição proactiva criada por ${departmentName} (${itemCount} itens)`,
    metadata: { departmentName, itemCount, isProactive: true },
    user_id: userId,
    user_name: userName,
  });
}

export function logRequisitionSubmitted(
  requisitionId: string,
  departmentName: string,
  itemCount: number,
  userId: string,
  userName: string
): EventLog {
  return createEventLog({
    event_type: 'REQUISITION_SUBMITTED',
    entity: 'requisition',
    entity_id: requisitionId,
    description: `Requisição submetida para aprovação (${itemCount} itens)`,
    metadata: { departmentName, itemCount },
    user_id: userId,
    user_name: userName,
  });
}

export function logRequisitionApproved(
  requisitionId: string,
  departmentName: string,
  userId: string,
  userName: string
): EventLog {
  return createEventLog({
    event_type: 'REQUISITION_APPROVED',
    entity: 'requisition',
    entity_id: requisitionId,
    description: `Requisição aprovada para ${departmentName}`,
    metadata: { departmentName },
    user_id: userId,
    user_name: userName,
  });
}

export function logRequisitionRejected(
  requisitionId: string,
  reason: string,
  userId: string,
  userName: string
): EventLog {
  return createEventLog({
    event_type: 'REQUISITION_REJECTED',
    entity: 'requisition',
    entity_id: requisitionId,
    description: `Requisição rejeitada: ${reason}`,
    metadata: { reason },
    user_id: userId,
    user_name: userName,
  });
}

export function logRequisitionFulfilled(
  requisitionId: string,
  transferId: string,
  userId: string,
  userName: string
): EventLog {
  return createEventLog({
    event_type: 'REQUISITION_FULFILLED',
    entity: 'requisition',
    entity_id: requisitionId,
    description: `Requisição cumprida → Transferência criada`,
    metadata: { transferId },
    user_id: userId,
    user_name: userName,
  });
}

export function logRequisitionPartialFulfillment(
  requisitionId: string,
  transferId: string,
  userId: string,
  userName: string
): EventLog {
  return createEventLog({
    event_type: 'REQUISITION_PARTIAL_FULFILLMENT',
    entity: 'requisition',
    entity_id: requisitionId,
    description: `Requisição parcialmente cumprida → Transferência criada`,
    metadata: { transferId },
    user_id: userId,
    user_name: userName,
  });
}

export function logRequisitionDeleted(
  requisitionId: string,
  departmentName: string,
  userId: string,
  userName: string
): EventLog {
  return createEventLog({
    event_type: 'REQUISITION_DELETED',
    entity: 'requisition',
    entity_id: requisitionId,
    description: `Requisição de ${departmentName} apagada`,
    metadata: { departmentName },
    user_id: userId,
    user_name: userName,
  });
}

// ========== USER EVENTS ==========

export function logPasswordResetByAdmin(
  targetUserId: string,
  targetUserName: string,
  adminId: string,
  adminName: string
): EventLog {
  return createEventLog({
    event_type: 'PASSWORD_RESET_BY_ADMIN',
    entity: 'user',
    entity_id: targetUserId,
    description: `Password de ${targetUserName} redefinida por admin`,
    metadata: { targetUserName },
    user_id: adminId,
    user_name: adminName,
  });
}

export function logUserDisabled(
  targetUserId: string,
  targetUserName: string,
  adminId: string,
  adminName: string
): EventLog {
  return createEventLog({
    event_type: 'USER_DISABLED',
    entity: 'user',
    entity_id: targetUserId,
    description: `Utilizador ${targetUserName} desactivado`,
    metadata: { targetUserName },
    user_id: adminId,
    user_name: adminName,
  });
}

export function logUserEnabled(
  targetUserId: string,
  targetUserName: string,
  adminId: string,
  adminName: string
): EventLog {
  return createEventLog({
    event_type: 'USER_ENABLED',
    entity: 'user',
    entity_id: targetUserId,
    description: `Utilizador ${targetUserName} reactivado`,
    metadata: { targetUserName },
    user_id: adminId,
    user_name: adminName,
  });
}

export function logRoleChanged(
  targetUserId: string,
  targetUserName: string,
  oldRole: string,
  newRole: string,
  adminId: string,
  adminName: string
): EventLog {
  return createEventLog({
    event_type: 'ROLE_CHANGED',
    entity: 'user',
    entity_id: targetUserId,
    description: `Role de ${targetUserName} alterado: ${oldRole} → ${newRole}`,
    metadata: { targetUserName, oldRole, newRole },
    user_id: adminId,
    user_name: adminName,
  });
}

// ========== BACKUP EVENTS ==========

export function logBackupCreated(
  userId: string,
  userName: string,
  recordCounts: Record<string, number>
): EventLog {
  return createEventLog({
    event_type: 'BACKUP_CREATED',
    entity: 'settings',
    entity_id: null,
    description: `Backup criado com sucesso`,
    metadata: { recordCounts },
    user_id: userId,
    user_name: userName,
  });
}

export function logRestoreExecuted(
  userId: string,
  userName: string,
  recordCounts: Record<string, number>
): EventLog {
  return createEventLog({
    event_type: 'RESTORE_EXECUTED',
    entity: 'settings',
    entity_id: null,
    description: `Restauro executado com sucesso`,
    metadata: { recordCounts },
    user_id: userId,
    user_name: userName,
  });
}

// ========== BACKUP/RESTORE ==========

export async function setBackupData(data: { eventLogs: EventLog[] }): Promise<void> {
  if (!data.eventLogs.length) return;
  await supabase.from('event_logs').insert(
    data.eventLogs.map((log) => ({
      id: log.id,
      event_type: log.event_type,
      entity: log.entity,
      entity_id: log.entity_id,
      description: log.description,
      metadata: log.metadata ?? null,
      user_id: log.user_id,
      user_name: log.user_name ?? null,
      created_at: log.created_at,
    }))
  );
}
