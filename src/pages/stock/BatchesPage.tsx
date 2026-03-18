// ============================================
// MediStock - Página de Lotes
// Lotes carregados do Supabase
// ============================================

import { useState, useEffect, useCallback } from 'react';
import { Search, Boxes, Calendar, Loader2, Edit } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Combobox } from '@/components/ui/combobox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/contexts/AuthContext';
import { Batch, BatchStatus } from '@/types';
import { format, differenceInDays } from 'date-fns';
import { pt } from 'date-fns/locale';
import { getAllBatchesAsync } from '@/lib/stockStore';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';

const statusLabels: Record<BatchStatus, string> = { 
  valid: 'Válido', 
  expiring_soon: 'A Expirar', 
  expired: 'Expirado' 
};

const statusVariants: Record<BatchStatus, 'default' | 'secondary' | 'destructive'> = { 
  valid: 'default', 
  expiring_soon: 'secondary', 
  expired: 'destructive' 
};

const statusOptions = [
  { value: '', label: 'Todos' }, 
  { value: 'valid', label: 'Válido' }, 
  { value: 'expiring_soon', label: 'A Expirar' }, 
  { value: 'expired', label: 'Expirado' }
];

export default function BatchesPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [allBatches, setAllBatches] = useState<Batch[]>([]);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [selectedBatch, setSelectedBatch] = useState<Batch | null>(null);
  const [editBatchNumber, setEditBatchNumber] = useState('');
  const [editExpiryDate, setEditExpiryDate] = useState('');
  const [editReason, setEditReason] = useState('');
  const isSuperAdmin = user?.role === 'super_admin';

  // Future: filter by department if needed
  const _isDepartmentUser = user?.role === 'department_technician';
  
  const loadBatches = useCallback(async () => {
    setIsLoading(true);
    try {
      const batches = await getAllBatchesAsync();
      setAllBatches(batches);
    } catch (error) {
      console.error('Error loading batches:', error);
      toast({ title: 'Erro', description: 'Não foi possível carregar lotes.', variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadBatches();
  }, [loadBatches]);

  const handleEditBatch = (batch: Batch) => {
    if (!isSuperAdmin) {
      toast({ title: 'Acesso negado', description: 'Apenas Super Admin pode editar metadados do lote.', variant: 'destructive' });
      return;
    }
    setSelectedBatch(batch);
    setEditBatchNumber(batch.batch_number);
    setEditExpiryDate(batch.expiry_date ? batch.expiry_date.slice(0, 10) : '');
    setEditReason('');
    setIsEditDialogOpen(true);
  };

  const handleSaveBatchMetadata = async () => {
    if (!selectedBatch) return;
    if (!isSuperAdmin) {
      toast({ title: 'Acesso negado', description: 'Apenas Super Admin pode editar metadados do lote.', variant: 'destructive' });
      return;
    }
    if (!editBatchNumber.trim()) {
      toast({ title: 'Erro', description: 'Número do lote é obrigatório.', variant: 'destructive' });
      return;
    }
    if (!editReason.trim()) {
      toast({ title: 'Erro', description: 'Motivo é obrigatório.', variant: 'destructive' });
      return;
    }
    try {
      setIsSaving(true);
      const { error } = await supabase.rpc('rpc_superadmin_update_batch_metadata', {
        _batch_id: selectedBatch.id,
        _batch_number: editBatchNumber.trim(),
        _expiry_date: editExpiryDate || null,
        _notes: editReason.trim(),
      });
      if (error) throw error;
      toast({ title: 'Lote actualizado', description: 'Metadados do lote actualizados com sucesso.' });
      setIsEditDialogOpen(false);
      await loadBatches();
    } catch (error) {
      toast({ title: 'Erro', description: 'Não foi possível actualizar metadados do lote.', variant: 'destructive' });
    } finally {
      setIsSaving(false);
    }
  };

  const filteredBatches = allBatches.filter((batch) => {
    const matchesSearch = batch.product_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      batch.batch_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
      batch.product_code?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = !statusFilter || batch.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const expiringCount = filteredBatches.filter(b => b.status === 'expiring_soon' || b.status === 'expired').length;
  
  // Calculate total value in stock
  const totalValue = filteredBatches.reduce((acc, b) => acc + ((b.current_quantity || b.quantity) * (b.unit_cost || 0)), 0);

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
        <h1 className="text-2xl font-bold text-foreground">Gestão de Lotes</h1>
        <p className="text-muted-foreground">Controlo de lotes, validades e custos</p>
      </div>

      {expiringCount > 0 && (
        <Card className="border-warning bg-warning/10">
          <CardContent className="flex items-center gap-3 py-4">
            <Calendar className="h-5 w-5 text-warning" />
            <span className="text-warning font-medium">{expiringCount} lote(s) a expirar ou expirado(s)</span>
          </CardContent>
        </Card>
      )}

      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Total de Lotes</p>
            <p className="text-2xl font-bold">{filteredBatches.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Quantidade Total</p>
            <p className="text-2xl font-bold">{filteredBatches.reduce((acc, b) => acc + (b.current_quantity || b.quantity), 0)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Valor Total (MZN)</p>
            <p className="text-2xl font-bold">{totalValue.toLocaleString('pt-MZ')}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input 
                placeholder="Pesquisar por produto, código ou lote..." 
                value={searchTerm} 
                onChange={(e) => setSearchTerm(e.target.value)} 
                className="pl-9" 
              />
            </div>
            <div className="w-full sm:w-48">
              <Combobox 
                options={statusOptions} 
                value={statusFilter} 
                onValueChange={setStatusFilter} 
                placeholder="Estado" 
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Boxes className="h-5 w-5" />
            Lotes ({filteredBatches.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Lote</TableHead>
                  <TableHead>Produto</TableHead>
                  <TableHead>Marca</TableHead>
                  <TableHead>Departamento</TableHead>
                  <TableHead className="text-right">Quantidade</TableHead>
                  <TableHead className="text-right">Custo Unit.</TableHead>
                  <TableHead className="text-right">Valor Total</TableHead>
                  <TableHead>Validade</TableHead>
                  <TableHead>Estado</TableHead>
                  {isSuperAdmin && <TableHead className="text-right">Acções</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredBatches.map((batch) => {
                  const quantity = batch.current_quantity || batch.quantity;
                  const daysUntilExpiry = batch.expiry_date ? differenceInDays(new Date(batch.expiry_date), new Date()) : 999;
                  const totalBatchValue = quantity * (batch.unit_cost || 0);
                  
                  return (
                    <TableRow key={batch.id}>
                      <TableCell className="font-mono">{batch.batch_number}</TableCell>
                      <TableCell>
                        <div>
                          <p className="font-medium">{batch.product_name}</p>
                          <p className="text-xs text-muted-foreground">{batch.product_code}</p>
                        </div>
                      </TableCell>
                      <TableCell>{batch.brand_name || '-'}</TableCell>
                      <TableCell>{batch.department_name || 'Armazém Central'}</TableCell>
                      <TableCell className="text-right font-medium">{quantity}</TableCell>
                      <TableCell className="text-right">{(batch.unit_cost || 0).toLocaleString('pt-MZ')} MZN</TableCell>
                      <TableCell className="text-right font-medium">{totalBatchValue.toLocaleString('pt-MZ')} MZN</TableCell>
                      <TableCell>
                        {batch.expiry_date ? (
                          <div className="flex flex-col">
                            <span>{format(new Date(batch.expiry_date), 'dd/MM/yyyy', { locale: pt })}</span>
                            <span className={`text-xs ${daysUntilExpiry <= 0 ? 'text-destructive' : daysUntilExpiry <= 30 ? 'text-warning' : 'text-muted-foreground'}`}>
                              {daysUntilExpiry > 0 ? `${daysUntilExpiry} dias` : 'Expirado'}
                            </span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusVariants[batch.status]}>
                          {statusLabels[batch.status]}
                        </Badge>
                      </TableCell>
                      {isSuperAdmin && (
                        <TableCell className="text-right">
                          <Button variant="outline" size="sm" onClick={() => handleEditBatch(batch)} className="gap-2">
                            <Edit className="h-4 w-4" />
                            Editar lote
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
                {filteredBatches.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={isSuperAdmin ? 10 : 9} className="text-center py-8 text-muted-foreground">
                      Nenhum lote encontrado
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar lote</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="batch_number">Número do lote</Label>
              <Input id="batch_number" value={editBatchNumber} onChange={(e) => setEditBatchNumber(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="expiry_date">Validade</Label>
              <Input id="expiry_date" type="date" value={editExpiryDate} onChange={(e) => setEditExpiryDate(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="reason">Motivo</Label>
              <Textarea id="reason" value={editReason} onChange={(e) => setEditReason(e.target.value)} rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setIsEditDialogOpen(false)} disabled={isSaving}>Cancelar</Button>
            <Button type="button" onClick={handleSaveBatchMetadata} disabled={isSaving}>Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
