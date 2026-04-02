import type { UserRole } from '@/contexts/AuthContext';

type Role = UserRole | null | undefined;

const inRoles = (role: Role, allowed: UserRole[]) => !!role && allowed.includes(role);

export const canCreateProduct = (role: Role) => inRoles(role, ['super_admin', 'admin', 'pharmacy_manager']);
export const canEditProduct = (role: Role) => inRoles(role, ['super_admin']);
export const canDeleteProduct = (role: Role) => inRoles(role, ['super_admin']);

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
