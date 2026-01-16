// ============================================
// MediStock - Controlo de Acesso por Departamento
// Função centralizada e única fonte de verdade
// TODOS os IDs são UUID strings
// ============================================

import { User, UserRole } from '@/types';
import { createEventLog } from './eventLogStore';

/**
 * Tipos de acção que requerem validação de acesso ao departamento
 */
export type DepartmentAccessAction =
  | 'CREATE_REQUISITION'
  | 'CREATE_PROACTIVE_REQUISITION'
  | 'VIEW_STOCK'
  | 'MANAGE_STOCK'
  | 'VIEW_TRANSFERS'
  | 'CREATE_TRANSFER';

/**
 * Parâmetros para validação de acesso ao departamento
 */
export interface AssertDepartmentAccessParams {
  user: User;
  targetDepartmentId: string;
  action: DepartmentAccessAction;
  isProactive?: boolean;
}

/**
 * Erro personalizado para violações de acesso ao departamento
 */
export class DepartmentAccessError extends Error {
  public readonly userId: string;
  public readonly userName: string;
  public readonly userDepartmentIds: string[];
  public readonly targetDepartmentId: string;
  public readonly action: DepartmentAccessAction;
  public readonly isProactive: boolean;

  constructor(params: AssertDepartmentAccessParams) {
    super('Não autorizado a aceder a este departamento');
    this.name = 'DepartmentAccessError';
    this.userId = params.user.id;
    this.userName = params.user.name;
    this.userDepartmentIds = params.user.department_ids;
    this.targetDepartmentId = params.targetDepartmentId;
    this.action = params.action;
    this.isProactive = params.isProactive ?? false;
  }
}

/**
 * Roles que têm acesso a todos os departamentos
 */
const ADMIN_ROLES: UserRole[] = ['super_admin', 'admin'];

/**
 * Verifica se o utilizador tem role de admin
 */
export function isAdminRole(role: UserRole): boolean {
  return ADMIN_ROLES.includes(role);
}

/**
 * Valida se o utilizador pode aceder ao departamento alvo
 * 
 * REGRAS:
 * - Se user.role for 'admin' ou 'super_admin': acesso permitido a todos os departamentos
 * - Caso contrário: targetDepartmentId deve estar em user.department_ids
 * 
 * Se a validação falhar:
 * - Regista evento SECURITY_VIOLATION_ATTEMPT
 * - Lança DepartmentAccessError
 * 
 * @throws DepartmentAccessError se o acesso for negado
 */
export function assertDepartmentAccess(params: AssertDepartmentAccessParams): void {
  const { user, targetDepartmentId, action, isProactive = false } = params;

  // Admin e Super Admin têm acesso a todos os departamentos
  if (isAdminRole(user.role)) {
    return; // Acesso permitido
  }

  // Para outros roles, verificar se o departamento está na lista de departamentos do utilizador
  if (user.department_ids.includes(targetDepartmentId)) {
    return; // Acesso permitido
  }

  // VIOLAÇÃO DE SEGURANÇA: Tentar aceder a departamento não autorizado
  logSecurityViolation(params);
  throw new DepartmentAccessError(params);
}

/**
 * Versão que retorna boolean em vez de lançar erro
 * Útil para validações de UI
 */
export function canAccessDepartment(params: AssertDepartmentAccessParams): boolean {
  const { user, targetDepartmentId } = params;

  // Admin e Super Admin têm acesso a todos os departamentos
  if (isAdminRole(user.role)) {
    return true;
  }

  // Para outros roles, verificar se o departamento está na lista
  return user.department_ids.includes(targetDepartmentId);
}

/**
 * Regista tentativa de violação de segurança no log de eventos
 */
function logSecurityViolation(params: AssertDepartmentAccessParams): void {
  const { user, targetDepartmentId, action, isProactive = false } = params;

  const actionDescriptions: Record<DepartmentAccessAction, string> = {
    CREATE_REQUISITION: 'criar requisição por défice',
    CREATE_PROACTIVE_REQUISITION: 'criar requisição proactiva',
    VIEW_STOCK: 'visualizar stock',
    MANAGE_STOCK: 'gerir stock',
    VIEW_TRANSFERS: 'visualizar transferências',
    CREATE_TRANSFER: 'criar transferência',
  };

  const actionDesc = actionDescriptions[action] || action;

  createEventLog({
    event_type: 'SECURITY_VIOLATION_ATTEMPT',
    entity: 'department',
    entity_id: targetDepartmentId,
    description: `⚠️ Tentativa de ${actionDesc} para departamento não autorizado por ${user.name}`,
    metadata: {
      user_department_ids: user.department_ids,
      attempted_department_id: targetDepartmentId,
      action,
      is_proactive: isProactive,
      user_role: user.role,
      cross_department_attempt: true,
    },
    user_id: user.id,
    user_name: user.name,
  });

  console.warn(
    `🔒 SECURITY: User ${user.name} (role: ${user.role}, depts: ${user.department_ids.join(',')}) ` +
    `attempted to ${actionDesc} for department ${targetDepartmentId}`
  );
}
