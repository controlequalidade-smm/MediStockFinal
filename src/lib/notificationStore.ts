// ============================================
// MediStock - Notification Store
// TODOS os IDs são UUID strings
// ============================================

import { User } from '@/types';

export type NotificationType = 'alert' | 'info' | 'warning' | 'success';

export interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  read: boolean;
  created_at: Date;
  target_roles?: string[];
  target_department_id?: string | null;
}

// Notificações persistentes (manuais)
let manualNotifications: Notification[] = [];

// Adicionar notificação manual
export function addManualNotification(notification: Omit<Notification, 'id' | 'read' | 'created_at'>): Notification {
  const newNotification: Notification = {
    ...notification,
    id: crypto.randomUUID(),
    read: false,
    created_at: new Date(),
  };
  manualNotifications.unshift(newNotification);
  
  // Manter apenas as últimas 50 notificações manuais
  if (manualNotifications.length > 50) {
    manualNotifications = manualNotifications.slice(0, 50);
  }
  
  return newNotification;
}

// Notificação específica para requisição submetida
export function notifyRequisitionSubmitted(
  requisitionId: string,
  departmentName: string,
  itemCount: number,
  requesterName: string
): Notification {
  return addManualNotification({
    type: 'info',
    title: 'Nova Requisição Submetida',
    message: `Requisição de ${departmentName} com ${itemCount} item(ns) submetida por ${requesterName}`,
    link: `/requisitions/${requisitionId}`,
    target_roles: ['super_admin', 'admin', 'manager', 'pharmacy_technician'],
    target_department_id: null,
  });
}

// Notificação para requisição aprovada
export function notifyRequisitionApproved(
  requisitionId: string,
  departmentId: string,
  approverName: string
): Notification {
  return addManualNotification({
    type: 'success',
    title: 'Requisição Aprovada',
    message: `Requisição foi aprovada por ${approverName}`,
    link: `/requisitions/${requisitionId}`,
    target_department_id: departmentId,
  });
}

// Notificação para requisição rejeitada
export function notifyRequisitionRejected(
  requisitionId: string,
  departmentId: string,
  rejectorName: string,
  reason: string
): Notification {
  return addManualNotification({
    type: 'alert',
    title: 'Requisição Rejeitada',
    message: `Requisição foi rejeitada por ${rejectorName}: ${reason.substring(0, 50)}${reason.length > 50 ? '...' : ''}`,
    link: `/requisitions/${requisitionId}`,
    target_department_id: departmentId,
  });
}

// Helper to check if user is admin
function isAdminUser(user: User | null): boolean {
  return user?.role === 'super_admin' || user?.role === 'admin' || user?.role === 'manager';
}

// Filtrar notificações manuais por utilizador
function getFilteredManualNotifications(user: User | null): Notification[] {
  if (!user) return [];
  
  return manualNotifications.filter(n => {
    // Se tem target_roles, verificar se o utilizador tem um desses roles
    if (n.target_roles && n.target_roles.length > 0) {
      if (!n.target_roles.includes(user.role)) {
        return false;
      }
    }
    
    // Se tem target_department_id específico, verificar se é um dos departamentos do utilizador
    if (n.target_department_id !== undefined && n.target_department_id !== null) {
      if (!user.department_ids.includes(n.target_department_id) && !isAdminUser(user)) {
        return false;
      }
    }
    
    return true;
  });
}

// Generate notifications based on system state and user department
export function generateSystemNotifications(user: User | null): Notification[] {
  const generated: Notification[] = [];
  
  // Por agora, retornar vazio - as notificações serão geradas quando os dados vierem do Supabase
  // Esta função será refatorada para usar queries do Supabase
  
  return generated;
}

export function getAllNotifications(user: User | null): Notification[] {
  // Combinar notificações manuais filtradas com as geradas pelo sistema
  const manual = getFilteredManualNotifications(user);
  const system = generateSystemNotifications(user);
  
  // Combinar e ordenar por data
  const all = [...manual, ...system];
  all.sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
  
  return all;
}

export function getUnreadCount(user: User | null): number {
  return getAllNotifications(user).filter(n => !n.read).length;
}

export function markAsRead(notificationId: string): void {
  const notification = manualNotifications.find(n => n.id === notificationId);
  if (notification) {
    notification.read = true;
  }
}

export function markAllAsRead(): void {
  manualNotifications.forEach(n => {
    n.read = true;
  });
}

// Limpar notificações manuais (para backup/restore)
export function clearManualNotifications(): void {
  manualNotifications = [];
}
