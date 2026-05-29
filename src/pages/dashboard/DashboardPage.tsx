// ============================================
// MediStock - Dashboard Page
// Dados carregados do Supabase
// ============================================

import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { 
  Package, 
  Boxes, 
  AlertTriangle, 
  Clock, 
  ArrowRightLeft,
  TrendingUp,
  TrendingDown,
  ChevronRight,
  ShoppingCart,
  ArrowDownToLine,
  ArrowUpFromLine,
  DollarSign,
  Loader2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { 
  getDashboardStatsAsync, 
  getStockAlertsAsync,
  getConsumptionByDepartmentAsync,
  DashboardStats,
  StockAlert,
} from '@/lib/stockStore';
import { supabase } from '@/integrations/supabase/client';
import { getInTransitTransfersCountAsync } from '@/lib/transferStore';
import { canCreateRequisition } from '@/lib/permissions';

export default function DashboardPage() {
  const { user, hasRole } = useAuth();
  
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [alerts, setAlerts] = useState<StockAlert[]>([]);
  const [consumption30Days, setConsumption30Days] = useState(0);
  const [submittedRequisitionsCount, setSubmittedRequisitionsCount] = useState(0);
  const [inTransitTransfersCount, setInTransitTransfersCount] = useState(0);
  
  const isDepartmentTechnician = user?.role === 'department_technician';
  const showCreateRequisition = canCreateRequisition(user?.role);
  const userDepartmentName = user?.primary_department_name;
  const userDepartmentId = user?.primary_department_id;

  // Load data from Supabase
  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      setError(null);
      
      try {
        // Load dashboard stats
        const dashboardStats = await getDashboardStatsAsync(userDepartmentId || undefined);
        setStats(dashboardStats);

        // Load alerts
        const stockAlerts = await getStockAlertsAsync(userDepartmentId || undefined);
        setAlerts(stockAlerts.slice(0, 5));

        // Load consumption for department technicians
        if (isDepartmentTechnician && userDepartmentId) {
          const consumption = await getConsumptionByDepartmentAsync(userDepartmentId, 30);
          setConsumption30Days(consumption);
        }

        // Fila de aprovação: requisições submetidas (canónico; não usar status legacy pending)
        const { count } = await supabase
          .from('requisitions')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'submitted');
        setSubmittedRequisitionsCount(count || 0);

        if (!isDepartmentTechnician) {
          const inTransit = await getInTransitTransfersCountAsync();
          setInTransitTransfersCount(inTransit);
        }

      } catch (err) {
        console.error('Error loading dashboard data:', err);
        setError('Erro ao carregar dados do dashboard');
      } finally {
        setIsLoading(false);
      }
    }

    loadData();
  }, [userDepartmentId, isDepartmentTechnician]);

  const greeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Bom dia';
    if (hour < 18) return 'Boa tarde';
    return 'Boa noite';
  };

  // Formatar valor monetário
  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-MZ', {
      style: 'currency',
      currency: 'MZN',
      minimumFractionDigits: 0,
    }).format(value);
  };

  // Determinar badge e label do alerta
  const getAlertBadge = (type: string) => {
    switch (type) {
      case 'below_minimum':
        return { label: 'Stock Baixo', className: 'status-expiring' };
      case 'above_maximum':
        return { label: 'Stock Alto', className: 'bg-primary/10 text-primary' };
      case 'expiring':
        return { label: 'A Expirar', className: 'status-expiring' };
      case 'expired':
        return { label: 'Expirado', className: 'status-expired' };
      default:
        return { label: 'Alerta', className: 'bg-muted/10 text-muted-foreground border-muted/30' };
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-center">
        <AlertTriangle className="h-12 w-12 text-destructive mb-4" />
        <p className="text-destructive">{error}</p>
        <Button variant="outline" className="mt-4" onClick={() => window.location.reload()}>
          Tentar novamente
        </Button>
      </div>
    );
  }

  if (!stats) return null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="page-header">
        <h1 className="page-title">{greeting()}, {user?.name.split(' ')[0]}</h1>
        <p className="page-description">
          {isDepartmentTechnician 
            ? `Resumo do stock - ${userDepartmentName}`
            : 'Resumo do sistema de stock médico'
          }
        </p>
      </div>

      {/* Primary Stats Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Card className="card-interactive">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Produtos</CardTitle>
            <Package className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="stat-value">{stats.totalProducts}</div>
            <p className="text-xs text-muted-foreground">produtos com stock</p>
          </CardContent>
        </Card>

        <Card className="card-interactive">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Lotes</CardTitle>
            <Boxes className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="stat-value">{stats.totalBatches}</div>
            <p className="text-xs text-muted-foreground">lotes activos</p>
          </CardContent>
        </Card>

        <Card className="card-interactive border-warning/50">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Stock Baixo</CardTitle>
            <AlertTriangle className="h-4 w-4 text-warning" />
          </CardHeader>
          <CardContent>
            <div className="stat-value text-warning">{stats.lowStockAlerts}</div>
            <p className="text-xs text-muted-foreground">abaixo do mínimo</p>
          </CardContent>
        </Card>

        <Card className="card-interactive border-destructive/50">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">A Expirar</CardTitle>
            <Clock className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="stat-value text-destructive">{stats.expiringSoon + stats.expired}</div>
            <p className="text-xs text-muted-foreground">{stats.expired} expirado{stats.expired !== 1 ? 's' : ''}</p>
          </CardContent>
        </Card>

        <Card className="card-interactive border-primary/50">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Submetidas</CardTitle>
            <ArrowRightLeft className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="stat-value text-primary">{submittedRequisitionsCount}</div>
            <p className="text-xs text-muted-foreground">requisições</p>
          </CardContent>
        </Card>

        <Card className="card-interactive">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Hoje</CardTitle>
            <TrendingUp className="h-4 w-4 text-success" />
          </CardHeader>
          <CardContent>
            <div className="stat-value">{stats.movementsToday}</div>
            <p className="text-xs text-muted-foreground">movimentações</p>
          </CardContent>
        </Card>
      </div>

      {/* Secondary Stats - Movement KPIs */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Valor Total</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">{formatCurrency(stats.totalStockValue)}</div>
            <p className="text-xs text-muted-foreground">em stock</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Entradas</CardTitle>
            <ArrowDownToLine className="h-4 w-4 text-success" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-success">{stats.entriesTotal}</div>
            <p className="text-xs text-muted-foreground">
              {stats.purchasesTotal} compras • {stats.transfersIn} transferências
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Saídas</CardTitle>
            <ArrowUpFromLine className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-destructive">{stats.exitsTotal}</div>
            <p className="text-xs text-muted-foreground">
              {stats.consumptionTotal} consumo • {stats.transfersOut} transferências
            </p>
          </CardContent>
        </Card>

        {isDepartmentTechnician && userDepartmentId && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Consumo 30d</CardTitle>
              <ShoppingCart className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl font-bold">{consumption30Days}</div>
              <p className="text-xs text-muted-foreground">unidades consumidas</p>
            </CardContent>
          </Card>
        )}

        {!isDepartmentTechnician && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Compras</CardTitle>
              <ShoppingCart className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl font-bold">{stats.purchasesTotal}</div>
              <p className="text-xs text-muted-foreground">unidades compradas</p>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Main Content Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Alerts */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Alertas</CardTitle>
              <CardDescription>Itens que requerem atenção</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/stock" className="gap-1">
                Ver todos <ChevronRight className="h-4 w-4" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {alerts.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <AlertTriangle className="h-8 w-8 mx-auto mb-2 opacity-50" />
                <p className="text-sm">Sem alertas</p>
              </div>
            ) : (
              alerts.map((alert) => {
                const badge = getAlertBadge(alert.type);
                const isStockAlert = alert.type === 'below_minimum' || alert.type === 'above_maximum';
                
                return (
                  <div
                    key={alert.id}
                    className={`alert-card flex items-start justify-between gap-4 ${
                      alert.severity === 'error' ? 'alert-card-error' : 'alert-card-warning'
                    }`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <Badge variant="outline" className={badge.className}>
                          {badge.label}
                        </Badge>
                      </div>
                      <p className="font-medium text-sm truncate">{alert.product_name}</p>
                      {isStockAlert ? (
                        <p className="text-xs text-muted-foreground">
                          {alert.current_quantity} un. ({alert.type === 'below_minimum' ? 'mín' : 'máx'}: {alert.threshold}) - {alert.department_name || 'Geral'}
                        </p>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          Lote {alert.batch_number} - {alert.type === 'expired' ? 'Expirado' : `Expira em ${alert.days_until_expiry} dias`}
                        </p>
                      )}
                    </div>
                    {isStockAlert ? (
                      alert.type === 'below_minimum' 
                        ? <TrendingDown className="h-5 w-5 text-warning flex-shrink-0" />
                        : <TrendingUp className="h-5 w-5 text-primary flex-shrink-0" />
                    ) : (
                      <Clock className="h-5 w-5 text-destructive flex-shrink-0" />
                    )}
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Pending Requisitions */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Requisições Submetidas</CardTitle>
              <CardDescription>Aguardam aprovação na farmácia</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/requisitions" className="gap-1">
                Ver todas <ChevronRight className="h-4 w-4" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {submittedRequisitionsCount === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <ArrowRightLeft className="h-8 w-8 mx-auto mb-2 opacity-50" />
                <p className="text-sm">Sem requisições submetidas</p>
              </div>
            ) : (
              <div className="text-center py-8">
                <p className="text-2xl font-bold text-primary">{submittedRequisitionsCount}</p>
                <p className="text-sm text-muted-foreground">requisições aguardam aprovação</p>
                <Button variant="outline" className="mt-4" asChild>
                  <Link to="/requisitions">Ver Requisições</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Quick Actions */}
      <Card>
        <CardHeader>
          <CardTitle>Acções Rápidas</CardTitle>
          <CardDescription>Operações frequentes do sistema</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Button variant="outline" className="h-auto py-4 flex-col gap-2" asChild>
              <Link to="/movements/entries">
                <TrendingUp className="h-5 w-5 text-success" />
                <span>Nova Entrada</span>
              </Link>
            </Button>
            <Button variant="outline" className="h-auto py-4 flex-col gap-2" asChild>
              <Link to="/movements/exits">
                <TrendingDown className="h-5 w-5 text-destructive" />
                <span>Nova Saída</span>
              </Link>
            </Button>
            {showCreateRequisition && (
              <Button variant="outline" className="h-auto py-4 flex-col gap-2" asChild>
                <Link to="/requisitions">
                  <ArrowRightLeft className="h-5 w-5 text-primary" />
                  <span>Nova Requisição</span>
                </Link>
              </Button>
            )}
            {!isDepartmentTechnician && (
              <Button variant="outline" className="h-auto py-4 flex-col gap-2" asChild>
                <Link to="/transfers">
                  <ArrowRightLeft className="h-5 w-5 text-warning" />
                  <span>
                    Transferências
                    {inTransitTransfersCount > 0 ? ` (${inTransitTransfersCount})` : ''}
                  </span>
                </Link>
              </Button>
            )}
            <Button variant="outline" className="h-auto py-4 flex-col gap-2" asChild>
              <Link to="/reports">
                <Package className="h-5 w-5 text-muted-foreground" />
                <span>Relatórios</span>
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
