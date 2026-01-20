// ============================================
// MediStock - Página de Requisições
// SUPABASE como fonte única de verdade
// ============================================

import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { 
  Plus, 
  Eye, 
  FileText, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  Package,
  AlertTriangle,
  Send,
  Trash2,
  Calendar,
  Loader2,
} from 'lucide-react';
import { format } from 'date-fns';
import { pt } from 'date-fns/locale';
import { Requisition, RequisitionStatus, Department } from '@/types';
import {
  getRequisitionsAsync,
  getRequisitionStatsAsync,
  createRequisitionAsync,
  updateRequisitionStatusAsync,
  getProductsForRequisitionAsync,
  getStockDeficitsAsync,
  RequisitionStats,
} from '@/lib/requisitionStore';
import { getDepartmentsAsync } from '@/lib/stockStore';
import { isAdminRole } from '@/lib/departmentAccessControl';
import { toast } from 'sonner';

const STATUS_CONFIG: Record<RequisitionStatus, { label: string; color: string; icon: React.ElementType }> = {
  draft: { label: 'Rascunho', color: 'bg-muted text-muted-foreground', icon: FileText },
  submitted: { label: 'Submetida', color: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200', icon: Clock },
  approved: { label: 'Aprovada', color: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200', icon: CheckCircle2 },
  rejected: { label: 'Rejeitada', color: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200', icon: XCircle },
  partially_fulfilled: { label: 'Parcial', color: 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200', icon: Package },
  fulfilled: { label: 'Cumprida', color: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200', icon: Package },
};

export default function RequisitionsPage() {
  const { user, hasRole } = useAuth();
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [dateFromFilter, setDateFromFilter] = useState<string>('');
  const [dateToFilter, setDateToFilter] = useState<string>('');
  
  // Loading states
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Data from Supabase
  const [requisitions, setRequisitions] = useState<Requisition[]>([]);
  const [stats, setStats] = useState<RequisitionStats>({
    total: 0, open: 0, draft: 0, submitted: 0, approved: 0, rejected: 0,
    partially_fulfilled: 0, fulfilled: 0, proactive_total: 0, proactive_open: 0
  });
  const [departments, setDepartments] = useState<Department[]>([]);
  const [products, setProducts] = useState<Array<{ id: string; name: string; code: string; current_stock: number; min_stock: number; max_stock: number }>>([]);
  const [deficits, setDeficits] = useState<Array<{ product_id: string; product_name: string; current_stock: number; min_stock: number; deficit: number }>>([]);
  
  // Verificar se utilizador é admin/super_admin
  const isAdminUser = user ? isAdminRole(user.role) : false;
  
  // Modal para nova requisição
  const [showNewRequisitionDialog, setShowNewRequisitionDialog] = useState(false);
  const [selectedDepartmentForNew, setSelectedDepartmentForNew] = useState<string>('');
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [productQuantities, setProductQuantities] = useState<Record<string, number>>({});
  const [justificationText, setJustificationText] = useState('');
  
  // Auto-definir departamento para não-admins
  const effectiveDepartmentForNew = isAdminUser 
    ? selectedDepartmentForNew 
    : user?.primary_department_id ?? '';
  
  // Departamentos não-centrais
  const nonCentralDepartments = useMemo(() => 
    departments.filter(d => d.is_active),
  [departments]);

  // Load data from Supabase
  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      try {
        const [reqData, statsData, deptData, prodData, deficitsData] = await Promise.all([
          getRequisitionsAsync(),
          getRequisitionStatsAsync(),
          getDepartmentsAsync(),
          getProductsForRequisitionAsync(),
          getStockDeficitsAsync(),
        ]);
        
        setRequisitions(reqData);
        setStats(statsData);
        setDepartments(deptData);
        setProducts(prodData);
        setDeficits(deficitsData);
      } catch (error) {
        console.error('Error loading requisitions data:', error);
        toast.error('Erro ao carregar dados');
      } finally {
        setIsLoading(false);
      }
    }

    loadData();
  }, []);

  // Filter requisitions
  const filteredRequisitions = useMemo(() => {
    let result = requisitions;
    
    if (statusFilter !== 'all') {
      result = result.filter(r => r.status === statusFilter);
    }
    
    if (departmentFilter !== 'all') {
      result = result.filter(r => r.department_id === departmentFilter);
    }
    
    if (dateFromFilter) {
      const fromDate = new Date(dateFromFilter);
      result = result.filter(r => new Date(r.created_at) >= fromDate);
    }
    
    if (dateToFilter) {
      const toDate = new Date(dateToFilter);
      toDate.setHours(23, 59, 59, 999);
      result = result.filter(r => new Date(r.created_at) <= toDate);
    }
    
    // If user belongs to a department, filter by that department
    if (user?.primary_department_id && !isAdminUser) {
      result = result.filter(r => r.department_id === user.primary_department_id);
    }
    
    return result;
  }, [requisitions, statusFilter, departmentFilter, dateFromFilter, dateToFilter, user, isAdminUser]);

  // User deficits for their department
  const userDeficits = useMemo(() => {
    if (!user?.primary_department_id) return [];
    return deficits;
  }, [user, deficits]);

  // Create new requisition
  const handleCreateRequisition = async () => {
    if (!user || !effectiveDepartmentForNew) {
      toast.error('Seleccione um departamento');
      return;
    }
    
    if (selectedProducts.length === 0) {
      toast.error('Seleccione pelo menos um produto');
      return;
    }

    setIsSubmitting(true);
    try {
      const items = selectedProducts.map(prodId => ({
        product_id: prodId,
        quantity: productQuantities[prodId] || 1,
      }));
      
      await createRequisitionAsync({
        department_id: effectiveDepartmentForNew,
        requester_id: user.id,
        items,
        notes: justificationText || undefined,
      });
      
      toast.success('Requisição criada com sucesso');
      
      // Reload data
      const [reqData, statsData] = await Promise.all([
        getRequisitionsAsync(),
        getRequisitionStatsAsync(),
      ]);
      setRequisitions(reqData);
      setStats(statsData);
      
      // Reset form
      setShowNewRequisitionDialog(false);
      setSelectedDepartmentForNew('');
      setSelectedProducts([]);
      setProductQuantities({});
      setJustificationText('');
    } catch (error: any) {
      toast.error(error.message || 'Erro ao criar requisição');
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleProductSelection = (productId: string) => {
    setSelectedProducts(prev => 
      prev.includes(productId) 
        ? prev.filter(id => id !== productId)
        : [...prev, productId]
    );
  };

  const getRequisitionTotals = (req: Requisition) => {
    const requested = req.items.reduce((sum, i) => sum + i.requested_quantity, 0);
    const approved = req.items.reduce((sum, i) => sum + (i.approved_quantity ?? 0), 0);
    const delivered = req.items.reduce((sum, i) => sum + (i.delivered_quantity ?? 0), 0);
    return { requested, approved, delivered };
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-10 w-40" />
        </div>
        <div className="grid gap-4 sm:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-96" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Requisições de Stock</h1>
          <p className="text-muted-foreground">
            Gestão de pedidos de reposição de stock aos departamentos
          </p>
        </div>
        
        <div className="flex gap-2">
          {/* Create requisition button */}
          {(hasRole(['super_admin', 'admin', 'pharmacy_manager']) || user?.primary_department_id) && (
            <Button onClick={() => setShowNewRequisitionDialog(true)}>
              <Plus className="h-4 w-4 mr-2" />
              Nova Requisição
            </Button>
          )}
        </div>
      </div>

      {/* Low stock alert */}
      {userDeficits.length > 0 && (
        <Card className="border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950">
          <CardContent className="p-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-600 mt-0.5" />
              <div className="flex-1">
                <h3 className="font-medium text-amber-900 dark:text-amber-100">
                  {userDeficits.length} produto(s) abaixo do stock mínimo
                </h3>
                <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">
                  Crie uma requisição para solicitar reposição.
                </p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {userDeficits.slice(0, 5).map(d => (
                    <Badge key={d.product_id} variant="outline" className="border-amber-400">
                      {d.product_name}: {d.current_stock}/{d.min_stock}
                    </Badge>
                  ))}
                  {userDeficits.length > 5 && (
                    <Badge variant="outline" className="border-amber-400">
                      +{userDeficits.length - 5} mais
                    </Badge>
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Statistics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{stats.total}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Pendentes</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-blue-600">{stats.submitted}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Aprovadas</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-green-600">{stats.approved}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Cumpridas</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-purple-600">{stats.fulfilled}</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap gap-4">
            <div className="w-48">
              <Label className="text-xs text-muted-foreground">Estado</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger>
                  <SelectValue placeholder="Todos os estados" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os estados</SelectItem>
                  <SelectItem value="draft">Rascunho</SelectItem>
                  <SelectItem value="submitted">Submetida</SelectItem>
                  <SelectItem value="approved">Aprovada</SelectItem>
                  <SelectItem value="rejected">Rejeitada</SelectItem>
                  <SelectItem value="partially_fulfilled">Parcialmente Cumprida</SelectItem>
                  <SelectItem value="fulfilled">Cumprida</SelectItem>
                </SelectContent>
              </Select>
            </div>
            
            {isAdminUser && (
              <div className="w-48">
                <Label className="text-xs text-muted-foreground">Departamento</Label>
                <Select value={departmentFilter} onValueChange={setDepartmentFilter}>
                  <SelectTrigger>
                    <SelectValue placeholder="Todos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    {nonCentralDepartments.map(d => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            
            <div className="w-40">
              <Label className="text-xs text-muted-foreground">Data Início</Label>
              <div className="relative">
                <Calendar className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  type="date"
                  value={dateFromFilter}
                  onChange={(e) => setDateFromFilter(e.target.value)}
                  className="pl-8"
                />
              </div>
            </div>
            
            <div className="w-40">
              <Label className="text-xs text-muted-foreground">Data Fim</Label>
              <div className="relative">
                <Calendar className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  type="date"
                  value={dateToFilter}
                  onChange={(e) => setDateToFilter(e.target.value)}
                  className="pl-8"
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Requisitions Table */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>Departamento</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Itens</TableHead>
                <TableHead className="text-right">Pedido</TableHead>
                <TableHead className="text-right">Aprovado</TableHead>
                <TableHead>Data</TableHead>
                <TableHead className="text-right">Acções</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRequisitions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                    Nenhuma requisição encontrada
                  </TableCell>
                </TableRow>
              ) : (
                filteredRequisitions.map((req) => {
                  const statusConfig = STATUS_CONFIG[req.status];
                  const StatusIcon = statusConfig.icon;
                  const totals = getRequisitionTotals(req);
                  
                  return (
                    <TableRow key={req.id}>
                      <TableCell className="font-mono text-sm">
                        {req.id.slice(0, 8)}...
                      </TableCell>
                      <TableCell>{req.department_name || 'N/A'}</TableCell>
                      <TableCell>
                        <Badge className={statusConfig.color}>
                          <StatusIcon className="h-3 w-3 mr-1" />
                          {statusConfig.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">{req.items.length}</TableCell>
                      <TableCell className="text-right">{totals.requested}</TableCell>
                      <TableCell className="text-right">{totals.approved || '-'}</TableCell>
                      <TableCell>
                        {format(new Date(req.created_at), 'dd/MM/yyyy', { locale: pt })}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" asChild>
                          <Link to={`/requisitions/${req.id}`}>
                            <Eye className="h-4 w-4 mr-1" />
                            Ver
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* New Requisition Dialog */}
      <Dialog open={showNewRequisitionDialog} onOpenChange={setShowNewRequisitionDialog}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Nova Requisição</DialogTitle>
            <DialogDescription>
              Seleccione os produtos e quantidades para a requisição
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4">
            {isAdminUser && (
              <div>
                <Label>Departamento</Label>
                <Select value={selectedDepartmentForNew} onValueChange={setSelectedDepartmentForNew}>
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccione um departamento" />
                  </SelectTrigger>
                  <SelectContent>
                    {nonCentralDepartments.map(d => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            
            <div>
              <Label>Produtos</Label>
              <div className="border rounded-md max-h-60 overflow-y-auto mt-2">
                {products.map(product => (
                  <div 
                    key={product.id} 
                    className="flex items-center gap-3 p-3 border-b last:border-b-0 hover:bg-muted/50"
                  >
                    <Checkbox
                      checked={selectedProducts.includes(product.id)}
                      onCheckedChange={() => toggleProductSelection(product.id)}
                    />
                    <div className="flex-1">
                      <p className="font-medium">{product.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Stock: {product.current_stock} | Min: {product.min_stock}
                      </p>
                    </div>
                    {selectedProducts.includes(product.id) && (
                      <Input
                        type="number"
                        min="1"
                        value={productQuantities[product.id] || 1}
                        onChange={(e) => setProductQuantities(prev => ({
                          ...prev,
                          [product.id]: parseInt(e.target.value) || 1
                        }))}
                        className="w-20"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
            
            <div>
              <Label>Justificação (opcional)</Label>
              <Textarea
                value={justificationText}
                onChange={(e) => setJustificationText(e.target.value)}
                placeholder="Motivo da requisição..."
                rows={3}
              />
            </div>
          </div>
          
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowNewRequisitionDialog(false)}>
              Cancelar
            </Button>
            <Button onClick={handleCreateRequisition} disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  A criar...
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4 mr-2" />
                  Criar Requisição
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
