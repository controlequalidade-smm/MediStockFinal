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
  const { data, error } = await supabase
    .from('notifications')
    .insert({
      type: notification.type,
      title: notification.title,
      message: notification.message,
      link: notification.link ?? null,
      target_roles: notification.target_roles ?? null,
      target_department_id: notification.target_department_id ?? null,
      read: false,
    })
    .select()
    .single();

  if (error) throw error;

  return {
    id: data.id,
    type: data.type as NotificationType,
    title: data.title,
    message: data.message,
    link: data.link ?? undefined,
    read: data.read,
    created_at: new Date(data.created_at),
    target_roles: data.target_roles ?? undefined,
    target_department_id: data.target_department_id ?? undefined,
  };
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
  await supabase
    .from('notifications')
    .update({ read: true })
    .eq('id', notificationId);
}

export async function markAllAsRead(user: User | null): Promise<void> {
  if (!user) return;
  if (user.department_ids.length === 0) {
    await supabase
      .from('notifications')
      .update({ read: true })
      .eq('user_id', user.id);
    return;
  }

  await supabase
    .from('notifications')
    .update({ read: true })
    .or(`user_id.eq.${user.id},target_department_id.in.(${user.department_ids.join(',')})`);
}

export async function clearManualNotifications(): Promise<void> {
  await supabase.from('notifications').delete().neq('id', '');
}

