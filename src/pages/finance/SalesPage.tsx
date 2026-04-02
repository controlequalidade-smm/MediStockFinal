// ============================================
// MediStock - Sales Page (Finance Module)
// ============================================

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Combobox } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { getDepartmentsAsync, getProductsAsync, getBatchesAsync } from '@/lib/stockStore';
import { createSaleAsync, getSalesAsync, SaleItemInput } from '@/lib/salesStore';
import { supabase } from '@/integrations/supabase/client';
import { Plus, ReceiptText, Eye } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { canCreateSale } from '@/lib/permissions';

interface DepartmentOption {
  value: string;
  label: string;
}

interface ProductOption {
  value: string;
  label: string;
  description?: string;
}

interface BatchOption {
  value: string;
  label: string;
  description?: string;
}

export default function SalesPage() {
  const { user, hasRole } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = useState(true);
  const [sales, setSales] = useState<Array<{
    id: string;
    department_name?: string;
    total: number;
    discount: number;
    tax: number;
    created_at: string;
  }>>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [financeEnabledDepts, setFinanceEnabledDepts] = useState<Set<string>>(new Set());
  const [salesEnabledDepts, setSalesEnabledDepts] = useState<Set<string>>(new Set());
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [filterDepartment, setFilterDepartment] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [exportFormat, setExportFormat] = useState<'csv' | 'pdf'>('csv');

  const [formDepartment, setFormDepartment] = useState('');
  const [discount, setDiscount] = useState('0');
  const [vatRate, setVatRate] = useState('0');
  const [items, setItems] = useState<Array<{
    product_id: string;
    batch_id: string;
    quantity: string;
    unit_price: string;
  }>>([{ product_id: '', batch_id: '', quantity: '', unit_price: '' }]);

  const canReadGlobal = hasRole(['super_admin', 'director']);
  const canWriteSales = canCreateSale(user?.role);
  const canFilterDepartment = canReadGlobal || canWriteSales;
  const userDepartmentId = user?.primary_department_id || '';

  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      try {
        const [deptData, productData, batchData, salesData, financeFeaturesRes, salesFeaturesRes] = await Promise.all([
          getDepartmentsAsync(),
          getProductsAsync(),
          getBatchesAsync(),
          getSalesAsync({
            department_id: filterDepartment || (canFilterDepartment ? undefined : userDepartmentId),
            from_date: filterFrom || undefined,
            to_date: filterTo || undefined,
          }),
          supabase.from('department_features').select('department_id, enabled').eq('feature_key', 'finance'),
          supabase.from('department_features').select('department_id, enabled').eq('feature_key', 'sales'),
        ]);

        setDepartments([
          { value: '', label: 'Selecione...' },
          ...deptData.map((d) => ({ value: d.id, label: d.name })),
        ]);
        setProducts(productData.map((p) => ({
          value: p.id,
          label: p.name,
          description: p.code,
        })));
        setBatches(batchData.map((b) => ({
          value: b.id,
          label: `${b.batch_number} - ${b.product_name || 'Produto'}`,
          description: `Disp: ${b.quantity}`,
        })));
        setSales(salesData);

        const financeEnabled = new Set<string>();
        (financeFeaturesRes.data || []).forEach((f) => {
          if (f.enabled) financeEnabled.add(f.department_id);
        });
        setFinanceEnabledDepts(financeEnabled);

        const salesEnabled = new Set<string>();
        (salesFeaturesRes.data || []).forEach((f) => {
          if (f.enabled) salesEnabled.add(f.department_id);
        });
        setSalesEnabledDepts(salesEnabled);

        if (!canFilterDepartment && userDepartmentId) {
          setFormDepartment(userDepartmentId);
        }
      } catch (error) {
        console.error('Error loading sales data:', error);
        toast({ title: 'Erro', description: 'Não foi possível carregar vendas.', variant: 'destructive' });
      } finally {
        setIsLoading(false);
      }
    }

    loadData();
  }, [canFilterDepartment, userDepartmentId, toast, filterDepartment, filterFrom, filterTo]);

  const financeEnabledForUser = useMemo(() => {
    if (!userDepartmentId) return false;
    return financeEnabledDepts.has(userDepartmentId) || canWriteSales || canReadGlobal;
  }, [financeEnabledDepts, userDepartmentId, canWriteSales, canReadGlobal]);

  const createDepartmentId = canFilterDepartment ? formDepartment : userDepartmentId;
  const salesEnabledForCreate = Boolean(createDepartmentId) && salesEnabledDepts.has(createDepartmentId);
  const canOpenCreateSale = canFilterDepartment ? salesEnabledDepts.size > 0 : salesEnabledForCreate;

  const subtotalValue = useMemo(() => {
    return items.reduce((acc, item) => {
      const qty = parseInt(item.quantity || '0');
      const price = parseFloat(item.unit_price || '0');
      return acc + qty * price;
    }, 0);
  }, [items]);

  const discountValue = useMemo(() => parseFloat(discount || '0') || 0, [discount]);
  const vatRateValue = useMemo(() => parseFloat(vatRate || '0') || 0, [vatRate]);
  const taxableBaseValue = useMemo(() => Math.max(subtotalValue - discountValue, 0), [subtotalValue, discountValue]);
  const vatAmountValue = useMemo(() => taxableBaseValue * (vatRateValue / 100), [taxableBaseValue, vatRateValue]);
  const totalValue = useMemo(() => taxableBaseValue + vatAmountValue, [taxableBaseValue, vatAmountValue]);

  const exportRows = useMemo(
    () =>
      sales.map((sale) => [
        new Date(sale.created_at).toLocaleString('pt-MZ'),
        sale.department_name || '-',
        sale.total,
        sale.discount,
        sale.tax,
      ]),
    [sales]
  );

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

  const exportCsv = () => {
    const headers = ['Data', 'Departamento', 'Total', 'Desconto', 'IVA'];
    const csv = [
      headers.join(','),
      ...exportRows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')),
    ].join('\n');
    downloadFile(csv, `medistock-sales-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8;');
  };

  const exportPdf = () => {
    const headers = ['Data', 'Departamento', 'Total', 'Desconto', 'IVA'];
    const body = exportRows
      .map((r) => `<tr>${r.map((c) => `<td>${String(c)}</td>`).join('')}</tr>`)
      .join('');
    const html = `
      <html>
        <head>
          <title>Relatório de Vendas</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 16px; }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #ddd; padding: 6px 8px; font-size: 12px; }
            th { background: #f3f4f6; text-align: left; }
          </style>
        </head>
        <body>
          <h1>Relatório de Vendas</h1>
          <table>
            <thead>
              <tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr>
            </thead>
            <tbody>${body}</tbody>
          </table>
        </body>
      </html>
    `;
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(html);
    win.document.close();
    win.print();
  };

  const handleAddItem = () => {
    setItems((prev) => [...prev, { product_id: '', batch_id: '', quantity: '', unit_price: '' }]);
  };

  const handleRemoveItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleCreateSale = async () => {
    const departmentId = canFilterDepartment ? formDepartment : userDepartmentId;
    if (!departmentId) {
      toast({ title: 'Erro', description: 'Seleccione o departamento.', variant: 'destructive' });
      return;
    }
    if (!canWriteSales) {
      toast({ title: 'Acesso restrito', description: 'Perfil sem permissões para registar vendas.', variant: 'destructive' });
      return;
    }
    if (!salesEnabledDepts.has(departmentId)) {
      toast({
        title: 'Módulo de vendas inactivo',
        description: 'Este departamento não tem o módulo de vendas activado.',
        variant: 'destructive',
      });
      return;
    }
    const validItems = items
      .filter((i) => i.product_id && i.batch_id && parseInt(i.quantity) > 0 && parseFloat(i.unit_price) > 0)
      .map<SaleItemInput>((i) => ({
        product_id: i.product_id,
        batch_id: i.batch_id,
        quantity: parseInt(i.quantity),
        unit_price: parseFloat(i.unit_price),
      }));

    if (validItems.length === 0) {
      toast({ title: 'Erro', description: 'Adicione pelo menos um item válido.', variant: 'destructive' });
      return;
    }

    try {
      await createSaleAsync({
        department_id: departmentId,
        items: validItems,
        discount: discountValue,
        vat_rate: vatRateValue,
      });

      const salesData = await getSalesAsync();
      setSales(salesData);
      setItems([{ product_id: '', batch_id: '', quantity: '', unit_price: '' }]);
      setDiscount('0');
      setVatRate('0');
      setIsDialogOpen(false);
      toast({ title: 'Venda registada', description: 'Venda criada com sucesso.' });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Não foi possível criar a venda.';
      toast({ title: 'Erro', description: message, variant: 'destructive' });
    }
  };

  if (!financeEnabledForUser) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Financeiro</CardTitle>
          <CardDescription>Módulo financeiro não activado para este departamento.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Contacte o administrador para activar o módulo financeiro neste departamento.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Vendas</h1>
          <p className="text-muted-foreground">Registo de vendas e receitas</p>
        </div>
        {canWriteSales && <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2" disabled={!canOpenCreateSale}><Plus className="h-4 w-4" />Nova Venda</Button>
          </DialogTrigger>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>Criar Venda</DialogTitle>
              <DialogDescription>Registe itens vendidos com preços e quantidades.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              {canFilterDepartment && (
                <div className="space-y-2">
                  <Label>Departamento</Label>
                  <Combobox options={departments} value={formDepartment} onValueChange={setFormDepartment} />
                </div>
              )}
              {items.map((item, index) => (
                <div key={index} className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <Combobox
                    options={products}
                    value={item.product_id}
                    onValueChange={(value) =>
                      setItems((prev) => prev.map((p, i) => (i === index ? { ...p, product_id: value } : p)))
                    }
                    placeholder="Produto"
                  />
                  <Combobox
                    options={batches}
                    value={item.batch_id}
                    onValueChange={(value) =>
                      setItems((prev) => prev.map((p, i) => (i === index ? { ...p, batch_id: value } : p)))
                    }
                    placeholder="Lote"
                  />
                  <Input
                    type="number"
                    min="1"
                    placeholder="Qtd"
                    value={item.quantity}
                    onChange={(e) =>
                      setItems((prev) => prev.map((p, i) => (i === index ? { ...p, quantity: e.target.value } : p)))
                    }
                  />
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Preço"
                    value={item.unit_price}
                    onChange={(e) =>
                      setItems((prev) => prev.map((p, i) => (i === index ? { ...p, unit_price: e.target.value } : p)))
                    }
                  />
                  {items.length > 1 && (
                    <Button variant="outline" onClick={() => handleRemoveItem(index)}>Remover</Button>
                  )}
                </div>
              ))}
              <Button variant="outline" onClick={handleAddItem}>Adicionar Item</Button>
              <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                <div className="space-y-2">
                  <Label>Desconto</Label>
                  <Input value={discount} onChange={(e) => setDiscount(e.target.value)} type="number" min="0" step="0.01" />
                </div>
                <div className="space-y-2">
                  <Label>IVA (%)</Label>
                  <Input value={vatRate} onChange={(e) => setVatRate(e.target.value)} type="number" min="0" step="0.01" />
                </div>
                <div className="space-y-2">
                  <Label>Subtotal</Label>
                  <Input value={subtotalValue.toLocaleString('pt-MZ')} disabled />
                </div>
                <div className="space-y-2">
                  <Label>IVA (valor)</Label>
                  <Input value={vatAmountValue.toLocaleString('pt-MZ')} disabled />
                </div>
                <div className="space-y-2">
                  <Label>Total</Label>
                  <Input value={totalValue.toLocaleString('pt-MZ')} disabled />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancelar</Button>
              <Button onClick={handleCreateSale} disabled={!salesEnabledForCreate}>Guardar</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Filtros</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {canFilterDepartment && (
            <div className="space-y-2">
              <Label>Departamento</Label>
              <Combobox options={departments} value={filterDepartment} onValueChange={setFilterDepartment} />
            </div>
          )}
          <div className="space-y-2">
            <Label>Data início</Label>
            <Input type="date" value={filterFrom} onChange={(e) => setFilterFrom(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Data fim</Label>
            <Input type="date" value={filterTo} onChange={(e) => setFilterTo(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Exportar</Label>
            <div className="flex gap-2">
              <Combobox
                options={[{ value: 'csv', label: 'CSV' }, { value: 'pdf', label: 'PDF' }]}
                value={exportFormat}
                onValueChange={(value) => setExportFormat(value as 'csv' | 'pdf')}
              />
              <Button onClick={() => (exportFormat === 'csv' ? exportCsv() : exportPdf())}>Exportar</Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ReceiptText className="h-4 w-4" />Vendas Recentes</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Departamento</TableHead>
                <TableHead className="text-right">Total (MZN)</TableHead>
                <TableHead className="text-right">Desconto</TableHead>
                <TableHead className="text-right">IVA</TableHead>
                <TableHead className="text-right">Detalhes</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">A carregar...</TableCell>
                </TableRow>
              ) : sales.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">Sem vendas</TableCell>
                </TableRow>
              ) : sales.map((sale) => (
                <TableRow key={sale.id}>
                  <TableCell>{new Date(sale.created_at).toLocaleString('pt-MZ')}</TableCell>
                  <TableCell>{sale.department_name || '-'}</TableCell>
                  <TableCell className="text-right">{sale.total.toLocaleString('pt-MZ')}</TableCell>
                  <TableCell className="text-right">{sale.discount.toLocaleString('pt-MZ')}</TableCell>
                  <TableCell className="text-right">{sale.tax.toLocaleString('pt-MZ')}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="icon" onClick={() => navigate(`/sales/${sale.id}`)}>
                      <Eye className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
