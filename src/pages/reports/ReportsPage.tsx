// ============================================
// MediStock - Página de Relatórios
// ============================================

import { useEffect, useMemo, useState } from 'react';
import { FileText, Download, Printer, BarChart3, TrendingDown, Building2, Package, ReceiptText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Combobox } from '@/components/ui/combobox';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import type { QueryData } from '@supabase/supabase-js';
import { getDepartmentsAsync, getStockItemsAsync } from '@/lib/stockStore';
import { format } from 'date-fns';
import { pt } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { CalendarIcon } from 'lucide-react';

const consumptionQuery = supabase
  .from('stock_movements')
  .select('quantity, unit_price, created_at, departments(name)')
  .eq('movement_type', 'consumption');
type ConsumptionRow = QueryData<typeof consumptionQuery>[number];

const movementQuery = supabase
  .from('stock_movements')
  .select('movement_type, quantity, unit_price, created_at, departments(name), products(name, sku)');
type MovementReportRow = QueryData<typeof movementQuery>[number];

const salesQuery = supabase
  .from('sales')
  .select('total, discount, tax, created_at, departments(name)');
type SalesReportRow = QueryData<typeof salesQuery>[number];

function relationName(value: unknown): string | undefined {
  if (value && typeof value === 'object' && 'name' in value && typeof value.name === 'string') {
    return value.name;
  }
  return undefined;
}

function relationSku(value: unknown): string | undefined {
  if (value && typeof value === 'object' && 'sku' in value && typeof value.sku === 'string') {
    return value.sku;
  }
  return undefined;
}

export default function ReportsPage() {
  const [selectedDepartment, setSelectedDepartment] = useState('');
  const [dateFrom, setDateFrom] = useState<Date>();
  const [dateTo, setDateTo] = useState<Date>();
  const [exportFormat, setExportFormat] = useState('xlsx');
  const [isLoading, setIsLoading] = useState(true);
  const [isMovementsLoading, setIsMovementsLoading] = useState(true);
  const [isSalesLoading, setIsSalesLoading] = useState(true);
  const [departments, setDepartments] = useState<Array<{ value: string; label: string }>>([]);
  const [movementDepartments, setMovementDepartments] = useState<Array<{ value: string; label: string }>>([]);
  const [movementType, setMovementType] = useState<string>('');
  const [movementDepartment, setMovementDepartment] = useState<string>('');
  const [movementFrom, setMovementFrom] = useState<Date>();
  const [movementTo, setMovementTo] = useState<Date>();
  const [salesDepartment, setSalesDepartment] = useState<string>('');
  const [salesFrom, setSalesFrom] = useState<Date>();
  const [salesTo, setSalesTo] = useState<Date>();
  const [stockReport, setStockReport] = useState<Array<{
    product: string;
    category: string;
    quantity: number;
    value: number;
    department: string;
  }>>([]);
  const [consumptionReport, setConsumptionReport] = useState<Array<{
    department: string;
    month: string;
    total: number;
  }>>([]);
  const [movementReport, setMovementReport] = useState<Array<{
    date: string;
    type: string;
    department: string;
    product: string;
    quantity: number;
    unit_price: number;
    total: number;
  }>>([]);
  const [salesReport, setSalesReport] = useState<Array<{
    date: string;
    department: string;
    total: number;
    discount: number;
    tax: number;
  }>>([]);

  const formatOptions = [
    { value: 'csv', label: 'CSV (.csv)' },
    { value: 'pdf', label: 'PDF (.pdf)' },
  ];

  const movementTypeOptions = [
    { value: '', label: 'Todos os tipos' },
    { value: 'purchase', label: 'Compra' },
    { value: 'return', label: 'Devolução' },
    { value: 'adjustment_positive', label: 'Ajuste (+)' },
    { value: 'consumption', label: 'Consumo' },
    { value: 'breakage', label: 'Quebra' },
    { value: 'adjustment_negative', label: 'Ajuste (-)' },
    { value: 'transfer_out', label: 'Transf. Saída' },
    { value: 'transfer_in', label: 'Transf. Entrada' },
    { value: 'transfer_reversal', label: 'Transf. Devolvida' },
    { value: 'sale', label: 'Venda' },
  ];

  useEffect(() => {
    async function loadReportData() {
      setIsLoading(true);
      try {
        const deptOptions = await getDepartmentsAsync();
        setDepartments([
          { value: '', label: 'Todos os departamentos' },
          ...deptOptions.map((d) => ({ value: d.id, label: d.name })),
        ]);
        setMovementDepartments([
          { value: '', label: 'Todos os departamentos' },
          ...deptOptions.map((d) => ({ value: d.id, label: d.name })),
        ]);

        const stockItems = await getStockItemsAsync(selectedDepartment || undefined);
        const stockRows = stockItems.map((item) => ({
          product: item.product_name,
          category: item.category_name,
          quantity: item.total_quantity,
          value: item.total_value,
          department: item.department_name,
        }));
        setStockReport(stockRows);

        const fromDate = dateFrom ? dateFrom.toISOString() : undefined;
        const toDate = dateTo ? new Date(dateTo.setHours(23, 59, 59, 999)).toISOString() : undefined;
        let query = supabase
          .from('stock_movements')
          .select('quantity, unit_price, created_at, departments(name)')
          .eq('movement_type', 'consumption');

        if (selectedDepartment) {
          query = query.eq('department_id', selectedDepartment);
        }
        if (fromDate) {
          query = query.gte('created_at', fromDate);
        }
        if (toDate) {
          query = query.lte('created_at', toDate);
        }

        const { data, error } = await query;
        if (error) throw error;

        const grouped = new Map<string, number>();
        (data ?? []).forEach((row: ConsumptionRow) => {
          const date = new Date(row.created_at);
          const month = format(date, 'MMMM yyyy', { locale: pt });
          const deptName = relationName(row.departments) || 'Departamento';
          const key = `${deptName}__${month}`;
          const qty = row.quantity || 0;
          const value = qty * Number(row.unit_price || 0);
          grouped.set(key, (grouped.get(key) || 0) + value);
        });

        const consumptionRows = Array.from(grouped.entries()).map(([key, total]) => {
          const [department, month] = key.split('__');
          return { department, month, total };
        });

        setConsumptionReport(consumptionRows);
      } catch (error) {
        console.error('Error loading reports:', error);
        toast({ title: 'Erro', description: 'Não foi possível carregar os relatórios.', variant: 'destructive' });
      } finally {
        setIsLoading(false);
      }
    }

    loadReportData();
  }, [selectedDepartment, dateFrom, dateTo]);

  useEffect(() => {
    async function loadMovementReport() {
      setIsMovementsLoading(true);
      try {
        const fromDate = movementFrom ? movementFrom.toISOString() : undefined;
        const toDate = movementTo ? new Date(movementTo.setHours(23, 59, 59, 999)).toISOString() : undefined;
        let query = supabase
          .from('stock_movements')
          .select('movement_type, quantity, unit_price, created_at, departments(name), products(name, sku)')
          .order('created_at', { ascending: false })
          .limit(500);

        if (movementDepartment) {
          query = query.eq('department_id', movementDepartment);
        }
        if (movementType) {
          query = query.eq('movement_type', movementType);
        }
        if (fromDate) {
          query = query.gte('created_at', fromDate);
        }
        if (toDate) {
          query = query.lte('created_at', toDate);
        }

        const { data, error } = await query;
        if (error) throw error;

        const rows = (data ?? []).map((row: MovementReportRow) => {
          const department = relationName(row.departments) || 'Departamento';
          const qty = row.quantity || 0;
          const unitPrice = Number(row.unit_price || 0);
          return {
            date: row.created_at,
            type: row.movement_type,
            department,
            product: `${relationName(row.products) || 'Produto'} (${relationSku(row.products) || '-'})`,
            quantity: qty,
            unit_price: unitPrice,
            total: qty * unitPrice,
          };
        });

        setMovementReport(rows);
      } catch (error) {
        console.error('Error loading movement report:', error);
        toast({ title: 'Erro', description: 'Não foi possível carregar movimentações.', variant: 'destructive' });
      } finally {
        setIsMovementsLoading(false);
      }
    }

    loadMovementReport();
  }, [movementDepartment, movementType, movementFrom, movementTo]);

  useEffect(() => {
    async function loadSalesReport() {
      setIsSalesLoading(true);
      try {
        const fromDate = salesFrom ? salesFrom.toISOString() : undefined;
        const toDate = salesTo ? new Date(salesTo.setHours(23, 59, 59, 999)).toISOString() : undefined;
        let query = supabase
          .from('sales')
          .select('total, discount, tax, created_at, departments(name)')
          .order('created_at', { ascending: false })
          .limit(500);

        if (salesDepartment) {
          query = query.eq('department_id', salesDepartment);
        }
        if (fromDate) {
          query = query.gte('created_at', fromDate);
        }
        if (toDate) {
          query = query.lte('created_at', toDate);
        }

        const { data, error } = await query;
        if (error) throw error;

        const rows = (data ?? []).map((row: SalesReportRow) => ({
          date: row.created_at,
          department: relationName(row.departments) || 'Departamento',
          total: Number(row.total || 0),
          discount: Number(row.discount || 0),
          tax: Number(row.tax || 0),
        }));
        setSalesReport(rows);
      } catch (error) {
        console.error('Error loading sales report:', error);
        toast({ title: 'Erro', description: 'Não foi possível carregar vendas.', variant: 'destructive' });
      } finally {
        setIsSalesLoading(false);
      }
    }

    loadSalesReport();
  }, [salesDepartment, salesFrom, salesTo]);

  const stockTotals = useMemo(() => {
    return stockReport.reduce(
      (acc, row) => {
        acc.quantity += row.quantity;
        acc.value += row.value;
        return acc;
      },
      { quantity: 0, value: 0 }
    );
  }, [stockReport]);

  const consumptionTotals = useMemo(() => {
    return consumptionReport.reduce((acc, row) => acc + row.total, 0);
  }, [consumptionReport]);

  const downloadFile = (content: string, fileName: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const exportCsv = (fileName: string, headers: string[], rows: Array<Array<string | number>>) => {
    const csv = [
      headers.join(','),
      ...rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')),
    ].join('\n');
    downloadFile(csv, fileName, 'text/csv;charset=utf-8;');
  };

  const exportPdf = (title: string, headers: string[], rows: Array<Array<string | number>>) => {
    const tableRows = rows
      .map((r) => `<tr>${r.map((c) => `<td>${String(c)}</td>`).join('')}</tr>`)
      .join('');

    const html = `
      <html>
        <head>
          <title>${title}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 16px; }
            h1 { font-size: 18px; margin-bottom: 16px; }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #ddd; padding: 6px 8px; font-size: 12px; }
            th { background: #f3f4f6; text-align: left; }
          </style>
        </head>
        <body>
          <h1>${title}</h1>
          <table>
            <thead>
              <tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr>
            </thead>
            <tbody>${tableRows}</tbody>
          </table>
        </body>
      </html>
    `;
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(html);
    win.document.close();
    win.focus();
    win.print();
  };

  const handleExport = (reportType: string, headers: string[], rows: Array<Array<string | number>>) => {
    if (exportFormat === 'csv') {
      exportCsv(`medistock-${reportType.toLowerCase()}-${format(new Date(), 'yyyy-MM-dd')}.csv`, headers, rows);
      return;
    }
    exportPdf(`Relatório de ${reportType}`, headers, rows);
  };

  const handlePrint = (reportType: string, headers: string[], rows: Array<Array<string | number>>) => {
    exportPdf(`Relatório de ${reportType}`, headers, rows);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Relatórios</h1>
        <p className="text-muted-foreground">Relatórios de stock, consumo e movimentações</p>
      </div>

      <Tabs defaultValue="stock" className="space-y-6">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="stock" className="gap-2"><Package className="h-4 w-4" />Stock Actual</TabsTrigger>
          <TabsTrigger value="consumption" className="gap-2"><TrendingDown className="h-4 w-4" />Consumo</TabsTrigger>
          <TabsTrigger value="movements" className="gap-2"><BarChart3 className="h-4 w-4" />Movimentações</TabsTrigger>
          <TabsTrigger value="sales" className="gap-2"><ReceiptText className="h-4 w-4" />Vendas</TabsTrigger>
        </TabsList>

        {/* Stock Report */}
        <TabsContent value="stock" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Relatório de Stock Actual</CardTitle>
              <CardDescription>Stock global ou por departamento com valores em MZN</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-4">
                <div className="w-full sm:w-64">
                  <Combobox options={departments} value={selectedDepartment} onValueChange={setSelectedDepartment} placeholder="Departamento" />
                </div>
                <div className="w-full sm:w-48">
                  <Combobox options={formatOptions} value={exportFormat} onValueChange={setExportFormat} placeholder="Formato" />
                </div>
                <div className="flex gap-2">
                  <Button
                    onClick={() =>
                      handleExport(
                        'Stock',
                        ['Produto', 'Categoria', 'Departamento', 'Quantidade', 'Valor (MZN)'],
                        stockReport.map((row) => [row.product, row.category, row.department, row.quantity, row.value])
                      )
                    }
                    className="gap-2"
                  >
                    <Download className="h-4 w-4" />Exportar
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() =>
                      handlePrint(
                        'Stock',
                        ['Produto', 'Categoria', 'Departamento', 'Quantidade', 'Valor (MZN)'],
                        stockReport.map((row) => [row.product, row.category, row.department, row.quantity, row.value])
                      )
                    }
                    className="gap-2"
                  >
                    <Printer className="h-4 w-4" />Imprimir
                  </Button>
                </div>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Produto</TableHead>
                    <TableHead>Categoria</TableHead>
                    <TableHead>Departamento</TableHead>
                    <TableHead className="text-right">Quantidade</TableHead>
                    <TableHead className="text-right">Valor (MZN)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                        A carregar...
                      </TableCell>
                    </TableRow>
                  ) : stockReport.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                        Sem dados
                      </TableCell>
                    </TableRow>
                  ) : stockReport.map((item, i) => (
                    <TableRow key={i}>
                      <TableCell className="font-medium">{item.product}</TableCell>
                      <TableCell>{item.category}</TableCell>
                      <TableCell>{item.department}</TableCell>
                      <TableCell className="text-right">{item.quantity}</TableCell>
                      <TableCell className="text-right">{item.value.toLocaleString('pt-MZ')}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="bg-muted/50 font-medium">
                    <TableCell colSpan={3}>Total</TableCell>
                    <TableCell className="text-right">{stockTotals.quantity}</TableCell>
                    <TableCell className="text-right">{stockTotals.value.toLocaleString('pt-MZ')} MZN</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Consumption Report */}
        <TabsContent value="consumption" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Consumo por Departamento</CardTitle>
              <CardDescription>Análise mensal de consumo em MZN</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-4">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className={cn("w-[200px] justify-start text-left", !dateFrom && "text-muted-foreground")}>
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {dateFrom ? format(dateFrom, "PPP", { locale: pt }) : "Data início"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0"><Calendar mode="single" selected={dateFrom} onSelect={setDateFrom} className="pointer-events-auto" /></PopoverContent>
                </Popover>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className={cn("w-[200px] justify-start text-left", !dateTo && "text-muted-foreground")}>
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {dateTo ? format(dateTo, "PPP", { locale: pt }) : "Data fim"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0"><Calendar mode="single" selected={dateTo} onSelect={setDateTo} className="pointer-events-auto" /></PopoverContent>
                </Popover>
                <div className="w-full sm:w-48">
                  <Combobox options={formatOptions} value={exportFormat} onValueChange={setExportFormat} placeholder="Formato" />
                </div>
                <Button
                  onClick={() =>
                    handleExport(
                      'Consumo',
                      ['Departamento', 'Período', 'Total (MZN)'],
                      consumptionReport.map((row) => [row.department, row.month, row.total])
                    )
                  }
                  className="gap-2"
                >
                  <Download className="h-4 w-4" />Exportar
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    handlePrint(
                      'Consumo',
                      ['Departamento', 'Período', 'Total (MZN)'],
                      consumptionReport.map((row) => [row.department, row.month, row.total])
                    )
                  }
                  className="gap-2"
                >
                  <Printer className="h-4 w-4" />Imprimir
                </Button>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Departamento</TableHead>
                    <TableHead>Período</TableHead>
                    <TableHead className="text-right">Total Consumido (MZN)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow>
                      <TableCell colSpan={3} className="text-center py-8 text-muted-foreground">
                        A carregar...
                      </TableCell>
                    </TableRow>
                  ) : consumptionReport.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={3} className="text-center py-8 text-muted-foreground">
                        Sem dados
                      </TableCell>
                    </TableRow>
                  ) : consumptionReport.map((item, i) => (
                    <TableRow key={i}>
                      <TableCell className="font-medium">{item.department}</TableCell>
                      <TableCell>{item.month}</TableCell>
                      <TableCell className="text-right">{item.total.toLocaleString('pt-MZ')}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="bg-muted/50 font-medium">
                    <TableCell colSpan={2}>Total Geral</TableCell>
                    <TableCell className="text-right">{consumptionTotals.toLocaleString('pt-MZ')} MZN</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Movements Report */}
        <TabsContent value="movements" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Histórico de Movimentações</CardTitle>
              <CardDescription>Entradas, saídas e transferências</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col lg:flex-row gap-4 mb-4">
                <div className="w-full lg:w-64">
                  <Combobox options={movementDepartments} value={movementDepartment} onValueChange={setMovementDepartment} placeholder="Departamento" />
                </div>
                <div className="w-full lg:w-64">
                  <Combobox options={movementTypeOptions} value={movementType} onValueChange={setMovementType} placeholder="Tipo" />
                </div>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className={cn("w-[200px] justify-start text-left", !movementFrom && "text-muted-foreground")}>
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {movementFrom ? format(movementFrom, "PPP", { locale: pt }) : "Data início"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0"><Calendar mode="single" selected={movementFrom} onSelect={setMovementFrom} className="pointer-events-auto" /></PopoverContent>
                </Popover>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className={cn("w-[200px] justify-start text-left", !movementTo && "text-muted-foreground")}>
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {movementTo ? format(movementTo, "PPP", { locale: pt }) : "Data fim"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0"><Calendar mode="single" selected={movementTo} onSelect={setMovementTo} className="pointer-events-auto" /></PopoverContent>
                </Popover>
                <div className="w-full lg:w-48">
                  <Combobox options={formatOptions} value={exportFormat} onValueChange={setExportFormat} placeholder="Formato" />
                </div>
                <div className="flex gap-2">
                  <Button
                    onClick={() =>
                      handleExport(
                        'Movimentações',
                        ['Data', 'Tipo', 'Departamento', 'Produto', 'Qtd', 'Preço Unit.', 'Total'],
                        movementReport.map((row) => [
                          format(new Date(row.date), 'dd/MM/yyyy HH:mm'),
                          row.type,
                          row.department,
                          row.product,
                          row.quantity,
                          row.unit_price,
                          row.total,
                        ])
                      )
                    }
                    className="gap-2"
                  >
                    <Download className="h-4 w-4" />Exportar
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() =>
                      handlePrint(
                        'Movimentações',
                        ['Data', 'Tipo', 'Departamento', 'Produto', 'Qtd', 'Preço Unit.', 'Total'],
                        movementReport.map((row) => [
                          format(new Date(row.date), 'dd/MM/yyyy HH:mm'),
                          row.type,
                          row.department,
                          row.product,
                          row.quantity,
                          row.unit_price,
                          row.total,
                        ])
                      )
                    }
                    className="gap-2"
                  >
                    <Printer className="h-4 w-4" />Imprimir
                  </Button>
                </div>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Departamento</TableHead>
                    <TableHead>Produto</TableHead>
                    <TableHead className="text-right">Qtd</TableHead>
                    <TableHead className="text-right">Preço Unit.</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isMovementsLoading ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                        A carregar...
                      </TableCell>
                    </TableRow>
                  ) : movementReport.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                        Sem dados
                      </TableCell>
                    </TableRow>
                  ) : movementReport.map((row, idx) => (
                    <TableRow key={idx}>
                      <TableCell>{format(new Date(row.date), 'dd/MM/yyyy HH:mm')}</TableCell>
                      <TableCell>{row.type}</TableCell>
                      <TableCell>{row.department}</TableCell>
                      <TableCell>{row.product}</TableCell>
                      <TableCell className="text-right">{row.quantity}</TableCell>
                      <TableCell className="text-right">{row.unit_price.toLocaleString('pt-MZ')}</TableCell>
                      <TableCell className="text-right">{row.total.toLocaleString('pt-MZ')}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Sales Report */}
        <TabsContent value="sales" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Relatório de Vendas</CardTitle>
              <CardDescription>Vendas por departamento e período</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-4">
                <div className="w-full sm:w-64">
                  <Combobox options={departments} value={salesDepartment} onValueChange={setSalesDepartment} placeholder="Departamento" />
                </div>
                <div className="w-full sm:w-48">
                  <Combobox options={formatOptions} value={exportFormat} onValueChange={setExportFormat} placeholder="Formato" />
                </div>
                <div className="flex gap-2">
                  <Button
                    onClick={() =>
                      handleExport(
                        'Vendas',
                        ['Data', 'Departamento', 'Total', 'Desconto', 'Imposto'],
                        salesReport.map((row) => [row.date, row.department, row.total, row.discount, row.tax])
                      )
                    }
                    className="gap-2"
                  >
                    <Download className="h-4 w-4" />Exportar
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() =>
                      handlePrint(
                        'Vendas',
                        ['Data', 'Departamento', 'Total', 'Desconto', 'Imposto'],
                        salesReport.map((row) => [row.date, row.department, row.total, row.discount, row.tax])
                      )
                    }
                    className="gap-2"
                  >
                    <Printer className="h-4 w-4" />Imprimir
                  </Button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-4">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className={cn('w-full sm:w-48 justify-start text-left font-normal', !salesFrom && 'text-muted-foreground')}>
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {salesFrom ? format(salesFrom, 'P', { locale: pt }) : 'Data início'}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar mode="single" selected={salesFrom} onSelect={setSalesFrom} initialFocus />
                  </PopoverContent>
                </Popover>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className={cn('w-full sm:w-48 justify-start text-left font-normal', !salesTo && 'text-muted-foreground')}>
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {salesTo ? format(salesTo, 'P', { locale: pt }) : 'Data fim'}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar mode="single" selected={salesTo} onSelect={setSalesTo} initialFocus />
                  </PopoverContent>
                </Popover>
              </div>

              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Departamento</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Desconto</TableHead>
                    <TableHead className="text-right">Imposto</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isSalesLoading ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                        A carregar...
                      </TableCell>
                    </TableRow>
                  ) : salesReport.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                        Sem vendas
                      </TableCell>
                    </TableRow>
                  ) : salesReport.map((row, idx) => (
                    <TableRow key={idx}>
                      <TableCell>{new Date(row.date).toLocaleString('pt-MZ')}</TableCell>
                      <TableCell>{row.department}</TableCell>
                      <TableCell className="text-right">{row.total.toLocaleString('pt-MZ')}</TableCell>
                      <TableCell className="text-right">{row.discount.toLocaleString('pt-MZ')}</TableCell>
                      <TableCell className="text-right">{row.tax.toLocaleString('pt-MZ')}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
