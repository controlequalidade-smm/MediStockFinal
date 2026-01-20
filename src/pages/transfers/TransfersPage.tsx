// ============================================
// MediStock - Página de Transferências
// SUPABASE como fonte única de verdade
// ============================================

import { useState, useEffect, useMemo } from 'react';
import { format } from 'date-fns';
import { pt } from 'date-fns/locale';
import { Transfer, TransferStatus, TransferItem, Department, Batch } from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Combobox, ComboboxOption } from '@/components/ui/combobox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import {
  ArrowRightLeft,
  Plus,
  RefreshCw,
  Clock,
  CheckCircle2,
  XCircle,
  Hash,
  Building2,
  Loader2,
  Trash2,
} from 'lucide-react';
import { 
  getTransfersAsync, 
  createTransferAsync,
  CreateTransferData,
} from '@/lib/transferStore';
import { getDepartmentsAsync, getBatchesAsync } from '@/lib/stockStore';

const STATUS_CONFIG: Record<TransferStatus, { label: string; icon: React.ElementType; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  pending: { label: 'Pendente', icon: Clock, variant: 'secondary' },
  confirmed: { label: 'Confirmada', icon: CheckCircle2, variant: 'default' },
  rejected: { label: 'Rejeitada', icon: XCircle, variant: 'destructive' },
};

export default function TransfersPage() {
  const { user, hasRole } = useAuth();
  const { toast } = useToast();

  // Loading states
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  
  // Data from Supabase
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  
  // UI state
  const [activeTab, setActiveTab] = useState('all');
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);

  const [createForm, setCreateForm] = useState({
    to_department_id: '',
    items: [{ batch_id: '', quantity: '' }],
    notes: '',
  });

  const canCreateTransfer = hasRole(['super_admin', 'admin', 'pharmacy_manager', 'pharmacy_technician']);
  const isDepartmentTechnician = user?.role === 'department_technician';
  const userDepartmentId = user?.primary_department_id;

  // Load data from Supabase
  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      try {
        const [transfersData, deptsData, batchesData] = await Promise.all([
          getTransfersAsync(),
          getDepartmentsAsync(),
          getBatchesAsync(),
        ]);
        
        setTransfers(transfersData);
        setDepartments(deptsData);
        setBatches(batchesData);
      } catch (error) {
        console.error('Error loading transfers data:', error);
        toast({
          title: 'Erro',
          description: 'Não foi possível carregar as transferências.',
          variant: 'destructive',
        });
      } finally {
        setIsLoading(false);
      }
    }

    loadData();
  }, [toast]);

  const departmentOptions: ComboboxOption[] = departments.map(dept => ({
    value: dept.id,
    label: dept.name,
    icon: <Building2 className="h-4 w-4 text-muted-foreground" />,
  }));

  const batchOptions: ComboboxOption[] = batches.map(batch => ({
    value: batch.id,
    label: `${batch.batch_number} - ${batch.product_name || 'Produto'}`,
    description: `Disp: ${batch.quantity} • ${batch.unit_cost || 0} MZN/un`,
    icon: <Hash className="h-4 w-4 text-muted-foreground" />,
  }));

  const visibleTransfers = useMemo(() => {
    if (hasRole(['super_admin', 'admin', 'pharmacy_manager', 'pharmacy_technician'])) {
      return transfers;
    }
    if (isDepartmentTechnician && userDepartmentId) {
      return transfers.filter(t => t.to_department_id === userDepartmentId);
    }
    return [];
  }, [transfers, hasRole, isDepartmentTechnician, userDepartmentId]);

  const filteredTransfers = visibleTransfers.filter(t => {
    if (activeTab === 'pending') return t.status === 'pending';
    if (activeTab === 'confirmed') return t.status === 'confirmed';
    if (activeTab === 'rejected') return t.status === 'rejected';
    return true;
  });

  const pendingCount = visibleTransfers.filter(t => t.status === 'pending').length;
  const totalPendingValue = visibleTransfers
    .filter(t => t.status === 'pending')
    .reduce((acc, t) => acc + t.items.reduce((a, i) => a + i.quantity * i.unit_cost, 0), 0);

  const handleCreateTransfer = async () => {
    if (!createForm.to_department_id) {
      toast({ title: 'Erro', description: 'Seleccione o departamento destino.', variant: 'destructive' });
      return;
    }
    
    const validItems = createForm.items.filter(i => i.batch_id && parseInt(i.quantity) > 0);
    if (validItems.length === 0) {
      toast({ title: 'Erro', description: 'Adicione pelo menos um item válido.', variant: 'destructive' });
      return;
    }

    setIsProcessing(true);

    try {
      // Use explicit central warehouse flag; fallback to first department if unset
      const centralDept = departments.find(d => d.is_central_warehouse) ?? departments[0];
      
      const transferData: CreateTransferData = {
        from_department_id: centralDept?.id || '',
        to_department_id: createForm.to_department_id,
        items: validItems.map(item => {
          const batch = batches.find(b => b.id === item.batch_id);
          return {
            batch_id: item.batch_id,
            product_id: batch?.product_id || '',
            quantity: parseInt(item.quantity),
            unit_cost: batch?.unit_cost || 0,
          };
        }),
        notes: createForm.notes || undefined,
        user_id: user?.id || '',
      };

      await createTransferAsync(transferData);

      toast({
        title: 'Transferência criada',
        description: `Transferência criada com sucesso.`,
      });

      // Reload data
      const [transfersData, batchesData] = await Promise.all([
        getTransfersAsync(),
        getBatchesAsync(),
      ]);
      setTransfers(transfersData);
      setBatches(batchesData);

      setCreateForm({ to_department_id: '', items: [{ batch_id: '', quantity: '' }], notes: '' });
      setIsCreateDialogOpen(false);
    } catch (error: any) {
      toast({
        title: 'Erro',
        description: error.message || 'Não foi possível criar a transferência.',
        variant: 'destructive',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const addItem = () => {
    setCreateForm(prev => ({
      ...prev,
      items: [...prev.items, { batch_id: '', quantity: '' }],
    }));
  };

  const removeItem = (index: number) => {
    if (createForm.items.length > 1) {
      setCreateForm(prev => ({
        ...prev,
        items: prev.items.filter((_, i) => i !== index),
      }));
    }
  };

  const updateItem = (index: number, field: 'batch_id' | 'quantity', value: string) => {
    setCreateForm(prev => ({
      ...prev,
      items: prev.items.map((item, i) => 
        i === index ? { ...item, [field]: value } : item
      ),
    }));
  };

  const calculateTotalValue = (items: TransferItem[]): number => {
    return items.reduce((acc, item) => acc + item.quantity * item.unit_cost, 0);
  };

  const reloadData = async () => {
    setIsLoading(true);
    try {
      const transfersData = await getTransfersAsync();
      setTransfers(transfersData);
    } catch (error) {
      console.error('Error reloading:', error);
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-10 w-40" />
        </div>
        <div className="grid grid-cols-3 gap-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <Skeleton className="h-96" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <ArrowRightLeft className="h-6 w-6 text-primary" />
            Transferências
            {isDepartmentTechnician && user?.primary_department_name && (
              <Badge variant="outline" className="ml-2">
                {user.primary_department_name}
              </Badge>
            )}
          </h1>
          <p className="text-muted-foreground">
            {isDepartmentTechnician 
              ? `Transferências para o ${user?.primary_department_name}` 
              : 'Gerir transferências entre armazém central e departamentos'
            }
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={reloadData} variant="outline" size="icon">
            <RefreshCw className="h-4 w-4" />
          </Button>
          
          {canCreateTransfer && (
            <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
              <DialogTrigger asChild>
                <Button className="gap-2">
                  <Plus className="h-4 w-4" />
                  Nova Transferência
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-lg">
                <DialogHeader>
                  <DialogTitle>Criar Transferência</DialogTitle>
                  <DialogDescription>
                    Enviar produtos para um departamento.
                  </DialogDescription>
                </DialogHeader>
                
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>Departamento Destino *</Label>
                    <Combobox
                      options={departmentOptions}
                      value={createForm.to_department_id}
                      onValueChange={(val) => setCreateForm(prev => ({ ...prev, to_department_id: val }))}
                      placeholder="Seleccione o departamento..."
                    />
                  </div>
                  
                  <div className="space-y-2">
                    <Label>Itens da Transferência *</Label>
                    {createForm.items.map((item, index) => (
                      <div key={index} className="flex gap-2">
                        <div className="flex-1">
                          <Combobox
                            options={batchOptions}
                            value={item.batch_id}
                            onValueChange={(val) => updateItem(index, 'batch_id', val)}
                            placeholder="Seleccione lote..."
                          />
                        </div>
                        <Input
                          type="number"
                          min="1"
                          placeholder="Qtd"
                          value={item.quantity}
                          onChange={(e) => updateItem(index, 'quantity', e.target.value)}
                          className="w-20"
                        />
                        {createForm.items.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => removeItem(index)}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        )}
                      </div>
                    ))}
                    <Button type="button" variant="outline" size="sm" onClick={addItem} className="w-full">
                      <Plus className="h-4 w-4 mr-1" /> Adicionar Item
                    </Button>
                  </div>
                  
                  <div className="space-y-2">
                    <Label>Notas (opcional)</Label>
                    <Textarea
                      value={createForm.notes}
                      onChange={(e) => setCreateForm(prev => ({ ...prev, notes: e.target.value }))}
                      placeholder="Ex: Reposição semanal"
                      rows={2}
                    />
                  </div>
                </div>
                
                <DialogFooter>
                  <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)}>
                    Cancelar
                  </Button>
                  <Button onClick={handleCreateTransfer} disabled={isProcessing}>
                    {isProcessing ? (
                      <><Loader2 className="h-4 w-4 animate-spin mr-2" /> A processar...</>
                    ) : (
                      'Criar Transferência'
                    )}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Pendentes</p>
            <p className="text-2xl font-bold text-warning">{pendingCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Valor Pendente (MZN)</p>
            <p className="text-2xl font-bold">{totalPendingValue.toLocaleString('pt-MZ')}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Total Transferências</p>
            <p className="text-2xl font-bold">{visibleTransfers.length}</p>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="all">Todas</TabsTrigger>
          <TabsTrigger value="pending">Pendentes</TabsTrigger>
          <TabsTrigger value="confirmed">Confirmadas</TabsTrigger>
          <TabsTrigger value="rejected">Rejeitadas</TabsTrigger>
        </TabsList>

        <TabsContent value={activeTab} className="mt-4">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ID</TableHead>
                    <TableHead>Origem</TableHead>
                    <TableHead>Destino</TableHead>
                    <TableHead className="text-right">Itens</TableHead>
                    <TableHead className="text-right">Valor (MZN)</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Data</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredTransfers.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                        Nenhuma transferência encontrada
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredTransfers.map((transfer) => {
                      const config = STATUS_CONFIG[transfer.status];
                      const StatusIcon = config.icon;
                      
                      return (
                        <TableRow key={transfer.id}>
                          <TableCell className="font-mono text-sm">
                            {transfer.id.slice(0, 8)}...
                          </TableCell>
                          <TableCell>{transfer.from_department_name || 'Armazém Central'}</TableCell>
                          <TableCell>{transfer.to_department_name || 'N/A'}</TableCell>
                          <TableCell className="text-right">{transfer.items.length}</TableCell>
                          <TableCell className="text-right">
                            {calculateTotalValue(transfer.items).toLocaleString('pt-MZ')}
                          </TableCell>
                          <TableCell>
                            <Badge variant={config.variant}>
                              <StatusIcon className="h-3 w-3 mr-1" />
                              {config.label}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {format(new Date(transfer.created_at), 'dd/MM/yyyy HH:mm', { locale: pt })}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
