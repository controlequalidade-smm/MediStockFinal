// ============================================
// MediStock - Sale Detail Page (Finance Module)
// ============================================

import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { getSaleByIdAsync, getSaleItemsAsync } from '@/lib/salesStore';

export default function SalesDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(true);
  const [sale, setSale] = useState<{
    id: string;
    department_name?: string;
    total: number;
    discount: number;
    tax: number;
    created_at: string;
  } | null>(null);
  const [items, setItems] = useState<Array<{
    product: string;
    batch: string;
    quantity: number;
    unit_price: number;
    unit_cost: number;
    line_total: number;
    margin: number;
  }>>([]);

  useEffect(() => {
    async function loadSale() {
      if (!id) return;
      setIsLoading(true);
      try {
        const saleData = await getSaleByIdAsync(id);
        const itemData = await getSaleItemsAsync(id);
        setSale(saleData);
        setItems(itemData);
      } catch (error) {
        console.error('Error loading sale:', error);
        toast({ title: 'Erro', description: 'Não foi possível carregar a venda.', variant: 'destructive' });
      } finally {
        setIsLoading(false);
      }
    }

    loadSale();
  }, [id, toast]);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate('/sales')}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold">Detalhe da Venda</h1>
          <p className="text-muted-foreground">{sale?.department_name || '-'}</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Resumo</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-4">
          <div>
            <p className="text-sm text-muted-foreground">Total</p>
            <p className="text-xl font-bold">{sale?.total.toLocaleString('pt-MZ') || '-'}</p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">Desconto</p>
            <p className="text-xl font-bold">{sale?.discount.toLocaleString('pt-MZ') || '-'}</p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">Imposto</p>
            <p className="text-xl font-bold">{sale?.tax.toLocaleString('pt-MZ') || '-'}</p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">Data</p>
            <p className="text-sm">{sale ? new Date(sale.created_at).toLocaleString('pt-MZ') : '-'}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Itens</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Produto</TableHead>
                <TableHead>Lote</TableHead>
                <TableHead className="text-right">Qtd</TableHead>
                <TableHead className="text-right">Preço</TableHead>
                <TableHead className="text-right">Custo</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Margem</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                    A carregar...
                  </TableCell>
                </TableRow>
              ) : items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                    Sem itens
                  </TableCell>
                </TableRow>
              ) : items.map((item, idx) => (
                <TableRow key={idx}>
                  <TableCell>{item.product}</TableCell>
                  <TableCell>{item.batch}</TableCell>
                  <TableCell className="text-right">{item.quantity}</TableCell>
                  <TableCell className="text-right">{item.unit_price.toLocaleString('pt-MZ')}</TableCell>
                  <TableCell className="text-right">{item.unit_cost.toLocaleString('pt-MZ')}</TableCell>
                  <TableCell className="text-right">{item.line_total.toLocaleString('pt-MZ')}</TableCell>
                  <TableCell className="text-right">{item.margin.toLocaleString('pt-MZ')}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
