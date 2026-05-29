import type { UserRole } from '@/contexts/AuthContext';

type Role = UserRole | null | undefined;

const inRoles = (role: Role, allowed: UserRole[]) => !!role && allowed.includes(role);

export const canCreateProduct = (role: Role) => inRoles(role, ['super_admin', 'admin', 'pharmacy_manager']);
export const canEditProduct = (role: Role) => inRoles(role, ['super_admin', 'admin']);
export const canDeleteProduct = (role: Role) => inRoles(role, ['super_admin']);

/** Alinhado com RLS: insert por admin ou pharmacy_manager. */
export const canCreateCategory = (role: Role) => inRoles(role, ['admin', 'pharmacy_manager']);
/** Alinhado com RLS: update por admin ou super_admin. */
export const canEditCategory = (role: Role) => inRoles(role, ['admin', 'super_admin']);
/** Alinhado com RLS: delete apenas super_admin. */
export const canDeleteCategory = (role: Role) => inRoles(role, ['super_admin']);

export const canCreateBatch = (role: Role) => inRoles(role, ['super_admin', 'admin', 'pharmacy_manager']);
export const canEditBatch = (role: Role) => inRoles(role, ['super_admin', 'admin']);
export const canDeleteBatch = (role: Role) => inRoles(role, ['super_admin']);
export const canAdjustStock = (role: Role) => inRoles(role, ['super_admin', 'admin']);

export const canCreateSale = (role: Role) => inRoles(role, ['super_admin', 'admin', 'pharmacy_manager', 'pharmacy_technician']);
export const canCancelSale = (role: Role) => inRoles(role, ['super_admin', 'admin']);
export const canBackdateSale = (role: Role) => inRoles(role, ['super_admin']);

export const canManageUsers = (role: Role) => inRoles(role, ['super_admin']);
export const canManageDepartmentFeatures = (role: Role) => inRoles(role, ['super_admin']);

export const canAccessAuditEvents = (role: Role) => inRoles(role, ['super_admin', 'director', 'admin', 'manager']);

/** Criação de requisições (draft): departamentos pedem; farmácia não cria. */
export const canCreateRequisition = (role: Role) =>
  inRoles(role, ['super_admin', 'admin', 'manager', 'department_technician']);

/** Escolha manual de departamento ao criar requisição. */
export const canSelectRequisitionDepartment = (role: Role) =>
  inRoles(role, ['super_admin', 'admin', 'manager']);

/** Técnico de departamento: departamento fixo via primary_department_id. */
export const usesPrimaryDepartmentForRequisition = (role: Role) =>
  role === 'department_technician';
