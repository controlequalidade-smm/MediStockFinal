// ============================================
// MediStock - Sidebar Component
// Navegação baseada em perfil de utilizador
// ============================================
//
// ==================== SECURITY NOTE ====================
// The canAccess() function and role-based navigation filtering
// are for USER EXPERIENCE only - they hide menu items the user
// shouldn't need to see.
//
// These client-side checks do NOT provide security:
// - They can be bypassed via browser DevTools
// - Users could navigate directly to hidden URLs
//
// ACTUAL SECURITY is enforced by:
// - Row Level Security (RLS) policies on all database tables
// - Server-side has_role() function used in RLS policies
// - Even if a user navigates to a hidden page, RLS prevents
//   unauthorized data access
//
// This is a standard UX pattern - client shows what's relevant,
// server enforces what's allowed.
// ========================================================

import { NavLink } from '@/components/NavLink';
import { useAuth } from '@/contexts/AuthContext';
import type { UserRole } from '@/contexts/AuthContext';
import { APP_DESCRIPTION, APP_DEVELOPER, APP_OWNER, APP_VERSION, APP_YEAR } from '@/lib/appInfo';
import { cn } from '@/lib/utils';
import {
  LayoutDashboard,
  Package,
  Boxes,
  ArrowRightLeft,
  FileText,
  Building2,
  Tags,
  Users,
  Settings,
  Warehouse,
  ClipboardList,
  TrendingUp,
  TrendingDown,
  X,
  Truck,
  SlidersHorizontal,
  ClipboardCheck,
  Shield,
  HardDrive,
  DollarSign,
  Upload,
  ScrollText,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import logo from '@/assets/logo.png';

interface NavItem {
  title: string;
  href: string;
  icon: React.ElementType;
  roles?: UserRole[];
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const navigation: NavGroup[] = [
  {
    title: 'Geral',
    items: [
      { 
        title: 'Dashboard', 
        href: '/dashboard', 
        icon: LayoutDashboard 
      },
    ],
  },
  {
    title: 'Stock',
    items: [
      { 
        title: 'Visão Geral', 
        href: '/stock', 
        icon: Warehouse 
      },
      { 
        title: 'Lotes', 
        href: '/batches', 
        icon: Boxes 
      },
      { 
        title: 'Entradas', 
        href: '/movements/entries', 
        icon: TrendingUp,
        roles: ['super_admin', 'admin', 'pharmacy_manager', 'pharmacy_technician'],
      },
      { 
        title: 'Saídas', 
        href: '/movements/exits', 
        icon: TrendingDown,
        roles: ['super_admin', 'admin', 'pharmacy_manager', 'pharmacy_technician', 'department_technician'],
      },
      { 
        title: 'Requisições', 
        href: '/requisitions', 
        icon: ClipboardCheck,
        roles: ['super_admin', 'admin', 'department_technician'],
      },
      { 
        title: 'Transferências', 
        href: '/transfers', 
        icon: ArrowRightLeft,
        roles: ['super_admin', 'admin', 'pharmacy_manager', 'pharmacy_technician'],
      },
      { 
        title: 'Histórico', 
        href: '/movements', 
        icon: ClipboardList 
      },
    ],
  },
  {
    title: 'Catálogo',
    items: [
      { 
        title: 'Produtos', 
        href: '/products', 
        icon: Package 
      },
      { 
        title: 'Categorias', 
        href: '/categories', 
        icon: Tags,
        roles: ['super_admin', 'admin'],
      },
      { 
        title: 'Fornecedores', 
        href: '/suppliers', 
        icon: Truck,
        roles: ['super_admin', 'admin', 'pharmacy_manager', 'pharmacy_technician'],
      },
    ],
  },
  {
    title: 'Organização',
    items: [
      { 
        title: 'Departamentos', 
        href: '/departments', 
        icon: Building2,
        roles: ['super_admin', 'admin'],
      },
      { 
        title: 'Utilizadores', 
        href: '/users', 
        icon: Users,
        roles: ['super_admin', 'admin', 'director'],
      },
      { 
        title: 'Config. Stock', 
        href: '/stock-settings', 
        icon: SlidersHorizontal,
        roles: ['super_admin', 'admin'],
      },
      { 
        title: 'Importação em Massa (Stock Inicial)', 
        href: '/bulk-import-stock-init', 
        icon: Upload,
        roles: ['super_admin', 'admin'],
      },
    ],
  },
  {
    title: 'Relatórios',
    items: [
      { 
        title: 'Relatórios', 
        href: '/reports', 
        icon: FileText 
      },
    ],
  },
  {
    title: 'Financeiro',
    items: [
      {
        title: 'Dashboard',
        href: '/finance',
        icon: DollarSign,
        roles: ['super_admin', 'director', 'admin', 'pharmacy_manager', 'pharmacy_technician', 'department_technician'],
      },
      {
        title: 'Vendas',
        href: '/sales',
        icon: DollarSign,
        roles: ['super_admin', 'director', 'admin', 'pharmacy_manager', 'pharmacy_technician', 'department_technician'],
      },
    ],
  },
  {
    title: 'Sistema',
    items: [
      { 
        title: 'Segurança', 
        href: '/security-events', 
        icon: Shield,
        roles: ['super_admin', 'admin'],
      },
      {
        title: 'Auditoria',
        href: '/audit-events',
        icon: ScrollText,
        roles: ['super_admin', 'director', 'admin', 'manager'],
      },
      { 
        title: 'Backup', 
        href: '/backup', 
        icon: HardDrive,
        roles: ['super_admin', 'admin'],
      },
      { 
        title: 'Configurações', 
        href: '/settings',
        icon: Settings,
        // Accessible to all users (contains About section)
      },
    ],
  },
];

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export function Sidebar({ isOpen, onClose }: SidebarProps) {
  const { user, hasRole } = useAuth();

  const canAccess = (item: NavItem) => {
    if (!item.roles) return true;
    return hasRole(item.roles);
  };

  const visibleGroups = navigation
    .map((group) => ({
      ...group,
      items: group.items.filter(canAccess),
    }))
    .filter((group) => group.items.length > 0);

  // Get primary department name from user
  const primaryDepartmentName = user?.primary_department_name || 'Todos os departamentos';

  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-background/80 backdrop-blur-sm z-40 lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed left-0 top-0 z-50 h-full w-64 bg-sidebar border-r border-sidebar-border',
          'transform transition-transform duration-200 ease-in-out',
          'lg:relative lg:translate-x-0',
          isOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {/* Logo / Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-sidebar-border">
          <div className="flex items-center gap-3">
            <img src={logo} alt="SMMed Logo" className="w-9 h-9 object-contain" />
            <div>
              <h1 className="font-semibold text-sidebar-foreground">MediStock</h1>
              <p className="text-xs text-sidebar-foreground/60">Versão {APP_VERSION}</p>
            </div>
          </div>
          <Button 
            variant="ghost" 
            size="icon" 
            onClick={onClose}
            className="lg:hidden text-sidebar-foreground hover:bg-sidebar-accent"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>

        {/* User info */}
        {user && (
          <div className="px-4 py-3 border-b border-sidebar-border">
            <p className="text-sm font-medium text-sidebar-foreground truncate">{user.name}</p>
            <p className="text-xs text-sidebar-foreground/60 truncate">
              {primaryDepartmentName}
            </p>
          </div>
        )}

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-4">
          {visibleGroups.map((group) => (
            <div key={group.title} className="mb-4">
              <h3 className="px-4 mb-2 text-xs font-semibold uppercase tracking-wider text-sidebar-foreground/50">
                {group.title}
              </h3>
              <ul className="space-y-1 px-2">
                {group.items.map((item) => (
                  <li key={item.href}>
                    <NavLink
                      to={item.href}
                      className="flex items-center gap-3 px-3 py-2 rounded-md text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground transition-colors"
                      activeClassName="bg-sidebar-accent text-sidebar-primary font-medium"
                      onClick={() => onClose()}
                    >
                      <item.icon className="h-4 w-4 flex-shrink-0" />
                      <span>{item.title}</span>
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-sidebar-border">
          <div className="space-y-1 text-xs text-sidebar-foreground/50">
            <p>Proprietário: {APP_OWNER}</p>
            <p>Desenvolvido por: {APP_DEVELOPER}</p>
            <p>Descrição: {APP_DESCRIPTION}</p>
            <p>Versão: {APP_VERSION}</p>
            <p>Ano: {APP_YEAR}</p>
          </div>
        </div>
      </aside>
    </>
  );
}
