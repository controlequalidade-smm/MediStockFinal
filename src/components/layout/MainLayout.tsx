// ============================================
// MediStock - Main Layout Component
// Layout principal com sidebar e header
// ============================================

import { useState } from 'react';
import { Outlet, Navigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { Loader2 } from 'lucide-react';
import logo from '@/assets/logo.png';
import { APP_OWNER, APP_VERSION, APP_YEAR } from '@/lib/appInfo';

export function MainLayout() {
  const { isAuthenticated, isLoading } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <img src={logo} alt="SMMed Logo" className="w-12 h-12 animate-pulse" />
          <p className="text-muted-foreground">A carregar...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="min-h-screen flex w-full bg-background">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      
      <div className="flex-1 flex flex-col min-w-0">
        <Header 
          showMenuButton 
          onMenuClick={() => setSidebarOpen(true)} 
        />
        
        <main className="flex-1 overflow-auto p-4 md:p-6">
          <Outlet />
        </main>
        
        {/* Footer com logótipo */}
        <footer className="border-t px-4 py-3 bg-card">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <img src={logo} alt="SMMed" className="w-5 h-5" />
            <span>© {APP_YEAR} {APP_OWNER}</span>
          </div>
          <span>Versão {APP_VERSION}</span>
        </div>
      </footer>
      </div>
    </div>
  );
}
