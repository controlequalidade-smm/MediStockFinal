// ============================================
// MediStock - Página de Relatórios
// ============================================

import { useState } from 'react';
import { FileText, Download, Printer, BarChart3, TrendingDown, Building2, Package } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Combobox } from '@/components/ui/combobox';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import { pt } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { CalendarIcon } from 'lucide-react';

const mockDepartments = [
  { value: '', label: 'Todos os departamentos' },
  { value: '1', label: 'Armazém Central' },
  { value: '2', label: 'Laboratório' },
  { value: '3', label: 'Enfermaria' },
];

const mockStockReport = [
  { product: 'Paracetamol 500mg', category: 'Analgésicos', quantity: 500, value: 25000, department: 'Armazém Central' },
  { product: 'Ibuprofeno 400mg', category: 'Analgésicos', quantity: 150, value: 11250, department: 'Armazém Central' },
  { product: 'Amoxicilina 500mg', category: 'Antibióticos', quantity: 200, value: 30000, department: 'Laboratório' },
  { product: 'Luvas M', category: 'Material', quantity: 1000, value: 25000, department: 'Enfermaria' },
];

const mockConsumptionReport = [
  { department: 'Laboratório', month: 'Dezembro 2024', total: 45000 },
  { department: 'Enfermaria', month: 'Dezembro 2024', total: 32000 },
  { department: 'Medicina Ocupacional', month: 'Dezembro 2024', total: 18500 },
];

export default function ReportsPage() {
  const [selectedDepartment, setSelectedDepartment] = useState('');
  const [dateFrom, setDateFrom] = useState<Date>();
  const [dateTo, setDateTo] = useState<Date>();
  const [exportFormat, setExportFormat] = useState('xlsx');

  const formatOptions = [
    { value: 'xlsx', label: 'Excel (.xlsx)' },
    { value: 'csv', label: 'CSV (.csv)' },
    { value: 'pdf', label: 'PDF (.pdf)' },
  ];

  const handleExport = (reportType: string) => {
    toast({
      title: 'Exportação iniciada',
      description: `Relatório de ${reportType} será exportado em ${exportFormat.toUpperCase()}`,
    });
  };

  const handlePrint = (reportType: string) => {
    toast({
      title: 'Preparando impressão',
      description: `Relatório de ${reportType} será impresso`,
    });
    window.print();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Relatórios</h1>
        <p className="text-muted-foreground">Relatórios de stock, consumo e movimentações</p>
      </div>

      <Tabs defaultValue="stock" className="space-y-6">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="stock" className="gap-2"><Package className="h-4 w-4" />Stock Actual</TabsTrigger>
          <TabsTrigger value="consumption" className="gap-2"><TrendingDown className="h-4 w-4" />Consumo</TabsTrigger>
          <TabsTrigger value="movements" className="gap-2"><BarChart3 className="h-4 w-4" />Movimentações</TabsTrigger>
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
                  <Combobox options={mockDepartments} value={selectedDepartment} onValueChange={setSelectedDepartment} placeholder="Departamento" />
                </div>
                <div className="w-full sm:w-48">
                  <Combobox options={formatOptions} value={exportFormat} onValueChange={setExportFormat} placeholder="Formato" />
                </div>
                <div className="flex gap-2">
                  <Button onClick={() => handleExport('Stock')} className="gap-2"><Download className="h-4 w-4" />Exportar</Button>
                  <Button variant="outline" onClick={() => handlePrint('Stock')} className="gap-2"><Printer className="h-4 w-4" />Imprimir</Button>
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
                  {mockStockReport.map((item, i) => (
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
                    <TableCell className="text-right">{mockStockReport.reduce((a, b) => a + b.quantity, 0)}</TableCell>
                    <TableCell className="text-right">{mockStockReport.reduce((a, b) => a + b.value, 0).toLocaleString('pt-MZ')} MZN</TableCell>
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
                <Button onClick={() => handleExport('Consumo')} className="gap-2"><Download className="h-4 w-4" />Exportar</Button>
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
                  {mockConsumptionReport.map((item, i) => (
                    <TableRow key={i}>
                      <TableCell className="font-medium">{item.department}</TableCell>
                      <TableCell>{item.month}</TableCell>
                      <TableCell className="text-right">{item.total.toLocaleString('pt-MZ')}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="bg-muted/50 font-medium">
                    <TableCell colSpan={2}>Total Geral</TableCell>
                    <TableCell className="text-right">{mockConsumptionReport.reduce((a, b) => a + b.total, 0).toLocaleString('pt-MZ')} MZN</TableCell>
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
              <div className="flex gap-4 mb-4">
                <Button onClick={() => handleExport('Movimentações')} className="gap-2"><Download className="h-4 w-4" />Exportar</Button>
                <Button variant="outline" onClick={() => handlePrint('Movimentações')} className="gap-2"><Printer className="h-4 w-4" />Imprimir</Button>
              </div>
              <p className="text-muted-foreground text-center py-8">Seleccione filtros e clique em Exportar para gerar o relatório completo</p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}