// ============================================
// MediStock - Notification Store
// TODOS os IDs são UUID strings
// ============================================

import { supabase } from '@/integrations/supabase/client';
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

export async function addManualNotification(
  notification: Omit<Notification, 'id' | 'read' | 'created_at'>
): Promise<Notification> {
  void notification;
  throw new Error('Criação de notificações está bloqueada por segurança.');
}

export async function notifyRequisitionSubmitted(
  requisitionId: string,
  departmentName: string,
  itemCount: number,
  requesterName: string
): Promise<Notification> {
  return addManualNotification({
    type: 'info',
    title: 'Nova Requisição Submetida',
    message: `Requisição de ${departmentName} com ${itemCount} item(ns) submetida por ${requesterName}`,
    link: `/requisitions/${requisitionId}`,
    target_roles: ['super_admin', 'admin', 'manager', 'pharmacy_manager', 'pharmacy_technician'],
    target_department_id: null,
  });
}

export async function notifyRequisitionApproved(
  requisitionId: string,
  departmentId: string,
  approverName: string
): Promise<Notification> {
  return addManualNotification({
    type: 'success',
    title: 'Requisição Aprovada',
    message: `Requisição foi aprovada por ${approverName}`,
    link: `/requisitions/${requisitionId}`,
    target_department_id: departmentId,
  });
}

export async function notifyRequisitionRejected(
  requisitionId: string,
  departmentId: string,
  rejectorName: string,
  reason: string
): Promise<Notification> {
  return addManualNotification({
    type: 'alert',
    title: 'Requisição Rejeitada',
    message: `Requisição foi rejeitada por ${rejectorName}: ${reason.substring(0, 50)}${reason.length > 50 ? '...' : ''}`,
    link: `/requisitions/${requisitionId}`,
    target_department_id: departmentId,
  });
}

function isAdminUser(user: User | null): boolean {
  return user?.role === 'super_admin' || user?.role === 'admin';
}

async function getFilteredManualNotifications(user: User | null): Promise<Notification[]> {
  if (!user) return [];

  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw error;

  const notifications = (data || []).map(n => ({
    id: n.id,
    type: n.type as NotificationType,
    title: n.title,
    message: n.message,
    link: n.link ?? undefined,
    read: n.read,
    created_at: new Date(n.created_at),
    target_roles: n.target_roles ?? undefined,
    target_department_id: n.target_department_id ?? undefined,
  }));

  return notifications.filter(n => {
    if (n.target_roles && n.target_roles.length > 0) {
      if (!n.target_roles.includes(user.role)) {
        return false;
      }
    }

    if (n.target_department_id !== undefined && n.target_department_id !== null) {
      if (!user.department_ids.includes(n.target_department_id) && !isAdminUser(user)) {
        return false;
      }
    }

    return true;
  });
}

export async function generateSystemNotifications(_user: User | null): Promise<Notification[]> {
  return [];
}

export async function getAllNotifications(user: User | null): Promise<Notification[]> {
  const manual = await getFilteredManualNotifications(user);
  const system = await generateSystemNotifications(user);
  const all = [...manual, ...system];
  all.sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
  return all;
}

export async function getUnreadCount(user: User | null): Promise<number> {
  const all = await getAllNotifications(user);
  return all.filter(n => !n.read).length;
}

export async function markAsRead(notificationId: string): Promise<void> {
  void notificationId;
  throw new Error('Actualização de notificações está bloqueada por segurança.');
}

export async function markAllAsRead(user: User | null): Promise<void> {
  void user;
  throw new Error('Actualização de notificações está bloqueada por segurança.');
}

export async function clearManualNotifications(): Promise<void> {
  throw new Error('Remoção de notificações está bloqueada por segurança.');
}

