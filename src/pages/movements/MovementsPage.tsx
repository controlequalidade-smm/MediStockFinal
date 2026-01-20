// ============================================
// MediStock - Página de Histórico de Movimentações
// FONTE ÚNICA DE VERDADE: Supabase
// ============================================

import { useState, useEffect, useMemo } from 'react';
import { format } from 'date-fns';
import { pt } from 'date-fns/locale';
import { Movement, MovementType } from '@/types';
import { getMovementsAsync, getDepartmentsAsync } from '@/lib/stockStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useToast } from '@/hooks/use-toast';
import {
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Filter,
  Calendar,
  ArrowRightLeft,
  AlertTriangle,
} from 'lucide-react';

const MOVEMENT_TYPE_LABELS: Record<MovementType, { label: string; isEntry: boolean; color: 'success' | 'destructive' | 'warning' }> = {
  purchase: { label: 'Compra', isEntry: true, color: 'success' },
  return: { label: 'Devolução', isEntry: true, color: 'success' },
  adjustment_positive: { label: 'Ajuste (+)', isEntry: true, color: 'success' },
  consumption: { label: 'Consumo', isEntry: false, color: 'destructive' },
  breakage: { label: 'Quebra', isEntry: false, color: 'destructive' },
  adjustment_negative: { label: 'Ajuste (-)', isEntry: false, color: 'destructive' },
  transfer_out: { label: 'Transf. Saída', isEntry: false, color: 'warning' },
  transfer_in: { label: 'Transf. Entrada', isEntry: true, color: 'success' },
  transfer_reversal: { label: 'Transf. Devolvida', isEntry: true, color: 'warning' },
  sale: { label: 'Venda', isEntry: false, color: 'destructive' },
};

interface Department {
  id: string;
  name: string;
}

export default function MovementsPage() {
  const { toast } = useToast();
  
  const [movements, setMovements] = useState<Movement[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState({
    type: '' as MovementType | '',
    department_id: '',
    from_date: '',
    to_date: '',
  });

  const loadData = async () => {
    setIsLoading(true);
    setError(null);
    
    try {
      const [movementsData, departmentsData] = await Promise.all([
        getMovementsAsync({
          type: filters.type || undefined,
          department_id: filters.department_id || undefined,
          from_date: filters.from_date || undefined,
          to_date: filters.to_date || undefined,
        }),
        getDepartmentsAsync(),
      ]);
      
      setMovements(movementsData);
      setDepartments(departmentsData);
    } catch (err) {
      console.error('Error loading movements:', err);
      setError('Não foi possível carregar as movimentações. Verifique a conexão.');
      toast({
        title: 'Erro',
        description: 'Não foi possível carregar as movimentações.',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [filters]);

  const handleFilterChange = (key: keyof typeof filters, value: string) => {
    setFilters(prev => ({
      ...prev,
      [key]: value === 'all' ? '' : value,
    }));
  };

  const handleRefresh = () => {
    loadData();
    toast({
      title: 'Actualizado',
      description: 'Histórico de movimentações actualizado.',
    });
  };

  const stats = useMemo(() => {
    const entries = movements.filter(m => MOVEMENT_TYPE_LABELS[m.type]?.isEntry);
    const exits = movements.filter(m => !MOVEMENT_TYPE_LABELS[m.type]?.isEntry);
    const transfers = movements.filter(m => m.type.startsWith('transfer'));
    
    return {
      totalEntries: entries.reduce((sum, m) => sum + m.quantity, 0),
      totalExits: exits.reduce((sum, m) => sum + m.quantity, 0),
      totalTransfers: transfers.length,
      totalMovements: movements.length,
    };
  }, [movements]);

  if (error && movements.length === 0) {
    return (
      <div className="space-y-6">
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
        <Button onClick={handleRefresh}>Tentar Novamente</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Histórico de Movimentações</h1>
          <p className="text-muted-foreground">
            Consulte todas as entradas e saídas de stock
          </p>
        </div>
        <Button onClick={handleRefresh} variant="outline" className="gap-2">
          <RefreshCw className="h-4 w-4" />
          Actualizar
        </Button>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Filter className="h-4 w-4" />
            Filtros
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label>Tipo</Label>
              <Select
                value={filters.type || 'all'}
                onValueChange={(value) => handleFilterChange('type', value as MovementType)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Todos os tipos" />
                </SelectTrigger>
                <SelectContent className="bg-popover">
                  <SelectItem value="all">Todos os tipos</SelectItem>
                  <SelectItem value="purchase">Compra</SelectItem>
                  <SelectItem value="return">Devolução</SelectItem>
                  <SelectItem value="adjustment_positive">Ajuste (+)</SelectItem>
                  <SelectItem value="consumption">Consumo</SelectItem>
                  <SelectItem value="breakage">Quebra</SelectItem>
                  <SelectItem value="adjustment_negative">Ajuste (-)</SelectItem>
                  <SelectItem value="transfer_out">Transf. Saída</SelectItem>
                  <SelectItem value="transfer_in">Transf. Entrada</SelectItem>
                  <SelectItem value="sale">Venda</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Departamento</Label>
              <Select
                value={filters.department_id || 'all'}
                onValueChange={(value) => handleFilterChange('department_id', value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Todos" />
                </SelectTrigger>
                <SelectContent className="bg-popover">
                  <SelectItem value="all">Todos</SelectItem>
                  {departments.map(dept => (
                    <SelectItem key={dept.id} value={dept.id}>
                      {dept.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Data Início</Label>
              <Input
                type="date"
                value={filters.from_date}
                onChange={(e) => handleFilterChange('from_date', e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label>Data Fim</Label>
              <Input
                type="date"
                value={filters.to_date}
                onChange={(e) => handleFilterChange('to_date', e.target.value)}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="w-[120px]">Tipo</TableHead>
                <TableHead>Produto</TableHead>
                <TableHead>Lote</TableHead>
                <TableHead className="text-right">Qtd</TableHead>
                <TableHead>Departamento</TableHead>
                <TableHead>Data/Hora</TableHead>
                <TableHead>Notas</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell><Skeleton className="h-6 w-24" /></TableCell>
                    <TableCell><Skeleton className="h-6 w-32" /></TableCell>
                    <TableCell><Skeleton className="h-6 w-24" /></TableCell>
                    <TableCell><Skeleton className="h-6 w-12" /></TableCell>
                    <TableCell><Skeleton className="h-6 w-28" /></TableCell>
                    <TableCell><Skeleton className="h-6 w-28" /></TableCell>
                    <TableCell><Skeleton className="h-6 w-32" /></TableCell>
                  </TableRow>
                ))
              ) : movements.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-32 text-center text-muted-foreground">
                    Nenhuma movimentação encontrada.
                  </TableCell>
                </TableRow>
              ) : (
                movements.map((movement) => {
                  const typeInfo = MOVEMENT_TYPE_LABELS[movement.type];
                  if (!typeInfo) return null;
                  const isTransfer = movement.type.startsWith('transfer');
                  
                  return (
                    <TableRow key={movement.id}>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            typeInfo.color === 'success'
                              ? 'border-success text-success bg-success/10'
                              : typeInfo.color === 'destructive'
                              ? 'border-destructive text-destructive bg-destructive/10'
                              : 'border-warning text-warning bg-warning/10'
                          }
                        >
                          {isTransfer ? (
                            <ArrowRightLeft className="h-3 w-3 mr-1" />
                          ) : typeInfo.isEntry ? (
                            <TrendingUp className="h-3 w-3 mr-1" />
                          ) : (
                            <TrendingDown className="h-3 w-3 mr-1" />
                          )}
                          {typeInfo.label}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div>
                          <p className="font-medium">{movement.product_name || '-'}</p>
                          <p className="text-xs text-muted-foreground">{movement.product_code}</p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="font-mono text-sm">{movement.batch_number || '-'}</span>
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        <span className={typeInfo.isEntry ? 'text-success' : 'text-destructive'}>
                          {typeInfo.isEntry ? '+' : '-'}{movement.quantity}
                        </span>
                      </TableCell>
                      <TableCell className="text-sm">
                        {movement.department_name || '-'}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {format(new Date(movement.created_at), 'dd/MM/yyyy HH:mm', { locale: pt })}
                      </TableCell>
                      <TableCell className="max-w-[200px] truncate text-sm text-muted-foreground">
                        {movement.notes || '-'}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="h-12 w-12 rounded-full bg-success/10 flex items-center justify-center">
                <TrendingUp className="h-6 w-6 text-success" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total Entradas</p>
                <p className="text-2xl font-bold">{stats.totalEntries}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="h-12 w-12 rounded-full bg-destructive/10 flex items-center justify-center">
                <TrendingDown className="h-6 w-6 text-destructive" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total Saídas</p>
                <p className="text-2xl font-bold">{stats.totalExits}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="h-12 w-12 rounded-full bg-warning/10 flex items-center justify-center">
                <ArrowRightLeft className="h-6 w-6 text-warning" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Transferências</p>
                <p className="text-2xl font-bold">{stats.totalTransfers}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
                <Calendar className="h-6 w-6 text-primary" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total Movimentos</p>
                <p className="text-2xl font-bold">{stats.totalMovements}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
