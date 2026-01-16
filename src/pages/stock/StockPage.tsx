// ============================================
// MediStock - Página de Stock
// Stock carregado do Supabase
// ============================================

import { useState, useEffect } from 'react';
import { Search, Warehouse, AlertTriangle, TrendingDown, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Combobox } from '@/components/ui/combobox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import { getStockItemsAsync, getDepartmentsAsync, StockItem } from '@/lib/stockStore';
import { Department } from '@/types';

export default function StockPage() {
  const { user } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);

  const isDepartmentUser = user?.role === 'department_technician';
  
  // Load data from Supabase
  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      try {
        const [items, depts] = await Promise.all([
          getStockItemsAsync(departmentFilter || undefined),
          getDepartmentsAsync(),
        ]);
        setStockItems(items);
        setDepartments(depts);
      } catch (error) {
        console.error('Error loading stock data:', error);
      } finally {
        setIsLoading(false);
      }
    }

    loadData();
  }, [departmentFilter]);

  const filteredStock = stockItems.filter((item) => {
    const matchesSearch = item.product_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.product_code.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesSearch;
  });

  const lowStockCount = filteredStock.filter(s => s.alert_type === 'below_minimum').length;
  const totalQuantity = filteredStock.reduce((acc, s) => acc + s.total_quantity, 0);
  const totalValue = filteredStock.reduce((acc, s) => acc + s.total_value, 0);

  const departmentOptions = [
    { value: '', label: 'Todos os departamentos' },
    ...departments.map((d) => ({ value: d.id, label: d.name })),
  ];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Visão Geral de Stock</h1>
        <p className="text-muted-foreground">
          Stock actual (dados do Supabase)
        </p>
      </div>

      {lowStockCount > 0 && (
        <Card className="border-warning bg-warning/10">
          <CardContent className="flex items-center gap-3 py-4">
            <AlertTriangle className="h-5 w-5 text-warning" />
            <span className="text-warning font-medium">{lowStockCount} produto(s) abaixo do stock mínimo</span>
          </CardContent>
        </Card>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Produtos</p>
            <p className="text-2xl font-bold">{filteredStock.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Quantidade Total</p>
            <p className="text-2xl font-bold">{totalQuantity.toLocaleString('pt-MZ')}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Valor Total (MZN)</p>
            <p className="text-2xl font-bold">{totalValue.toLocaleString('pt-MZ')}</p>
          </CardContent>
        </Card>
        <Card className={lowStockCount > 0 ? 'border-warning' : ''}>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Alertas Stock Baixo</p>
            <p className={`text-2xl font-bold ${lowStockCount > 0 ? 'text-warning' : ''}`}>{lowStockCount}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input 
                placeholder="Pesquisar produtos..." 
                value={searchTerm} 
                onChange={(e) => setSearchTerm(e.target.value)} 
                className="pl-9" 
              />
            </div>
            {!isDepartmentUser && (
              <div className="w-full sm:w-64">
                <Combobox 
                  options={departmentOptions} 
                  value={departmentFilter} 
                  onValueChange={setDepartmentFilter} 
                  placeholder="Departamento" 
                />
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Warehouse className="h-5 w-5" />
            Stock ({filteredStock.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Código</TableHead>
                  <TableHead>Produto</TableHead>
                  <TableHead>Categoria</TableHead>
                  <TableHead>Departamento</TableHead>
                  <TableHead className="text-right">Quantidade</TableHead>
                  <TableHead className="text-right">Valor (MZN)</TableHead>
                  <TableHead className="text-center">Min/Max</TableHead>
                  <TableHead>Estado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredStock.map((item) => {
                  const percentage = item.stock_maximum > 0 
                    ? (item.total_quantity / item.stock_maximum) * 100 
                    : 0;
                  
                  return (
                    <TableRow key={item.product_id}>
                      <TableCell className="font-mono">{item.product_code}</TableCell>
                      <TableCell className="font-medium">{item.product_name}</TableCell>
                      <TableCell>{item.category_name}</TableCell>
                      <TableCell>{item.department_name}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          {item.alert_type === 'below_minimum' && (
                            <TrendingDown className="h-4 w-4 text-warning" />
                          )}
                          <span className="font-medium">{item.total_quantity}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        {item.total_value.toLocaleString('pt-MZ')}
                      </TableCell>
                      <TableCell className="text-center">
                        <div className="flex flex-col items-center">
                          <span className="text-sm">{item.stock_minimum} / {item.stock_maximum}</span>
                          <div className="w-full bg-muted rounded-full h-1.5 mt-1">
                            <div 
                              className={`h-1.5 rounded-full ${
                                item.alert_type === 'below_minimum' 
                                  ? 'bg-warning' 
                                  : percentage > 80 
                                    ? 'bg-success' 
                                    : 'bg-primary'
                              }`}
                              style={{ width: `${Math.min(percentage, 100)}%` }}
                            />
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        {item.alert_type === 'below_minimum' ? (
                          <Badge variant="destructive" className="gap-1">
                            <AlertTriangle className="h-3 w-3" />
                            Stock Baixo
                          </Badge>
                        ) : (
                          <Badge variant="default">Normal</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
                {filteredStock.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                      Nenhum produto encontrado
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
