import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth, type UserRole } from "@/contexts/AuthContext";
import { MainLayout } from "@/components/layout";
import LoginPage from "@/pages/auth/LoginPage";
import DashboardPage from "@/pages/dashboard/DashboardPage";
import { MovementsPage, StockEntryPage, StockExitPage } from "@/pages/movements";
import { TransfersPage, TransferDetailPage } from "@/pages/transfers";
import { ProductsPage, CategoriesPage, DepartmentsPage, UsersPage, SuppliersPage, DepartmentProductSettingsPage, BulkImportStockInitPage } from "@/pages/management";
import { StockPage, BatchesPage } from "@/pages/stock";
import { ReportsPage } from "@/pages/reports";
import { RequisitionsPage, RequisitionDetailPage } from "@/pages/requisitions";
import { FinanceDashboardPage, SalesDetailPage, SalesPage } from "@/pages/finance";
import { SettingsPage } from "@/pages/settings";
import { SecurityEventsPage } from "@/pages/security";
import { BackupPage } from "@/pages/backup";
import AuditEventsPage from "@/pages/audit/AuditEventsPage";
import { canAccessAuditEvents } from "@/lib/permissions";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

function RoleGuard({
  children,
  roles,
  check,
}: {
  children: JSX.Element;
  roles?: UserRole[];
  check?: (role: UserRole | null | undefined) => boolean;
}) {
  const { user, hasRole } = useAuth();
  const allowedByRole = roles ? hasRole(roles) : true;
  const allowedByCheck = check ? check(user?.role) : true;
  if (!allowedByRole || !allowedByCheck) {
    return <Navigate to="/dashboard" replace />;
  }
  return children;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <Routes>
            {/* Public routes */}
            <Route path="/login" element={<LoginPage />} />
            
            {/* Protected routes */}
            <Route element={<MainLayout />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/stock" element={<StockPage />} />
              <Route path="/batches" element={<BatchesPage />} />
              <Route path="/movements" element={<MovementsPage />} />
              <Route path="/movements/entries" element={<StockEntryPage />} />
              <Route path="/movements/exits" element={<StockExitPage />} />
              <Route path="/transfers" element={<TransfersPage />} />
              <Route path="/transfers/:id" element={<TransferDetailPage />} />
              <Route path="/requisitions" element={<RequisitionsPage />} />
              <Route path="/requisitions/:id" element={<RequisitionDetailPage />} />
              <Route path="/finance" element={<FinanceDashboardPage />} />
              <Route path="/sales" element={<SalesPage />} />
              <Route path="/sales/:id" element={<SalesDetailPage />} />
              <Route path="/products" element={<ProductsPage />} />
              <Route path="/categories" element={<CategoriesPage />} />
              <Route path="/departments" element={<RoleGuard roles={['super_admin', 'admin']}><DepartmentsPage /></RoleGuard>} />
              <Route path="/suppliers" element={<SuppliersPage />} />
              <Route path="/stock-settings" element={<RoleGuard roles={['super_admin', 'admin']}><DepartmentProductSettingsPage /></RoleGuard>} />
              <Route path="/bulk-import-stock-init" element={<BulkImportStockInitPage />} />
              <Route path="/users" element={<RoleGuard roles={['super_admin']}><UsersPage /></RoleGuard>} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/security-events" element={<SecurityEventsPage />} />
              <Route path="/audit-events" element={<RoleGuard check={canAccessAuditEvents}><AuditEventsPage /></RoleGuard>} />
              <Route path="/backup" element={<BackupPage />} />
            </Route>
            
            {/* Redirects */}
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
