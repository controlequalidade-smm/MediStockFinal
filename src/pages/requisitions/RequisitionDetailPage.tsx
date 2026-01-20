// ============================================
// MediStock - Página de Detalhe de Requisição
// SUPABASE como fonte única de verdade
// ============================================

import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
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

import { Skeleton } from '@/components/ui/skeleton';
import { 
  ArrowLeft,
  FileText, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  Package,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { format } from 'date-fns';
import { pt } from 'date-fns/locale';
import { Requisition, RequisitionStatus } from '@/types';
import {
  getRequisitionByIdAsync,
  updateRequisitionStatusAsync,
  approveRequisitionItemsAsync,
  rejectRequisitionAsync,
} from '@/lib/requisitionStore';
import { toast } from 'sonner';
import { isAdminRole } from '@/lib/departmentAccessControl';

const STATUS_CONFIG: Record<RequisitionStatus, { label: string; color: string; icon: React.ElementType }> = {
  draft: { label: 'Rascunho', color: 'bg-muted text-muted-foreground', icon: FileText },
  submitted: { label: 'Submetida', color: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200', icon: Clock },
  approved: { label: 'Aprovada', color: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200', icon: CheckCircle2 },
  rejected: { label: 'Rejeitada', color: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200', icon: XCircle },
  partially_fulfilled: { label: 'Parcial', color: 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200', icon: Package },
  fulfilled: { label: 'Cumprida', color: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200', icon: Package },
};

export default function RequisitionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, hasRole } = useAuth();
  
  // Loading states
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  
  // Data
  const [requisition, setRequisition] = useState<Requisition | null>(null);
  
  // Dialogs
  const [approveDialogOpen, setApproveDialogOpen] = useState(false);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  
  // Form state
  const [rejectionReason, setRejectionReason] = useState('');
  const [approvedQuantities, setApprovedQuantities] = useState<Record<string, number>>({});
  
  const isAdminUser = user ? isAdminRole(user.role) : false;

  // Load requisition from Supabase
  useEffect(() => {
    async function loadRequisition() {
      if (!id) return;
      
      setIsLoading(true);
      try {
        const data = await getRequisitionByIdAsync(id);
        setRequisition(data);
        
        // Initialize approved quantities
        if (data) {
          const quantities: Record<string, number> = {};
          for (const item of data.items) {
            quantities[item.id] = item.approved_quantity ?? item.requested_quantity;
          }
          setApprovedQuantities(quantities);
        }
      } catch (error) {
        console.error('Error loading requisition:', error);
        toast.error('Erro ao carregar requisição');
      } finally {
        setIsLoading(false);
      }
    }

    loadRequisition();
  }, [id]);

  const handleApprove = async () => {
    if (!requisition || !user) return;
    
    setIsProcessing(true);
    try {
      const approvals = Object.entries(approvedQuantities).map(([itemId, qty]) => ({
        item_id: itemId,
        approved_quantity: qty,
      }));
      
      await approveRequisitionItemsAsync(requisition.id, approvals);
      toast.success('Requisição aprovada');
      
      // Reload data
      const data = await getRequisitionByIdAsync(requisition.id);
      setRequisition(data);
      setApproveDialogOpen(false);
    } catch (error: any) {
      toast.error(error.message || 'Erro ao aprovar requisição');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!requisition || !user || !rejectionReason.trim()) {
      toast.error('Motivo de rejeição é obrigatório');
      return;
    }
    
    setIsProcessing(true);
    try {
      await rejectRequisitionAsync(requisition.id, rejectionReason);
      toast.success('Requisição rejeitada');
      
      // Reload data
      const data = await getRequisitionByIdAsync(requisition.id);
      setRequisition(data);
      setRejectDialogOpen(false);
      setRejectionReason('');
    } catch (error: any) {
      toast.error(error.message || 'Erro ao rejeitar requisição');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSubmit = async () => {
    if (!requisition) return;
    
    setIsProcessing(true);
    try {
      await updateRequisitionStatusAsync(requisition.id, 'submitted');
      toast.success('Requisição submetida para aprovação');
      
      // Reload data
      const data = await getRequisitionByIdAsync(requisition.id);
      setRequisition(data);
    } catch (error: any) {
      toast.error(error.message || 'Erro ao submeter requisição');
    } finally {
      setIsProcessing(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <Skeleton className="h-10 w-10" />
          <Skeleton className="h-8 w-64" />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (!requisition) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertTriangle className="h-12 w-12 text-muted-foreground mb-4" />
        <h2 className="text-xl font-semibold mb-2">Requisição não encontrada</h2>
        <p className="text-muted-foreground mb-4">A requisição #{id} não existe.</p>
        <Button variant="outline" onClick={() => navigate('/requisitions')}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Voltar às requisições
        </Button>
      </div>
    );
  }

  const statusConfig = STATUS_CONFIG[requisition.status];
  const StatusIcon = statusConfig.icon;

  // Calculate totals
  const totalRequested = requisition.items.reduce((sum, i) => sum + i.requested_quantity, 0);
  const totalApproved = requisition.items.reduce((sum, i) => sum + (i.approved_quantity ?? 0), 0);
  const totalDelivered = requisition.items.reduce((sum, i) => sum + (i.delivered_quantity ?? 0), 0);

  const canApprove = (requisition.status === 'submitted' || requisition.status === 'draft') && 
                     (isAdminUser || hasRole(['pharmacy_manager']));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate('/requisitions')}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold">Requisição</h1>
              <Badge className={statusConfig.color}>
                <StatusIcon className="h-3 w-3 mr-1" />
                {statusConfig.label}
              </Badge>
            </div>
            <p className="text-muted-foreground">
              {requisition.department_name} • Criada em {format(new Date(requisition.created_at), "dd 'de' MMMM 'de' yyyy 'às' HH:mm", { locale: pt })}
            </p>
          </div>
        </div>
        
        {/* Actions */}
        <div className="flex gap-2">
          {requisition.status === 'draft' && (
            <Button onClick={handleSubmit} disabled={isProcessing}>
              {isProcessing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Submeter para Aprovação
            </Button>
          )}
          
          {canApprove && requisition.status === 'submitted' && (
            <>
              <Button variant="outline" onClick={() => setRejectDialogOpen(true)}>
                <XCircle className="h-4 w-4 mr-2" />
                Rejeitar
              </Button>
              <Button onClick={() => setApproveDialogOpen(true)}>
                <CheckCircle2 className="h-4 w-4 mr-2" />
                Aprovar
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Pedido</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{totalRequested}</p>
            <p className="text-xs text-muted-foreground">{requisition.items.length} itens</p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Aprovado</CardTitle>
          </CardHeader>
          <CardContent>
            <p className={`text-2xl font-bold ${totalApproved < totalRequested ? 'text-amber-600' : 'text-green-600'}`}>
              {totalApproved || '-'}
            </p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Entregue</CardTitle>
          </CardHeader>
          <CardContent>
            <p className={`text-2xl font-bold ${totalDelivered < totalApproved ? 'text-amber-600' : 'text-green-600'}`}>
              {totalDelivered || '-'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Justification */}
      {requisition.justification_text && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Justificação
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-foreground whitespace-pre-wrap">{requisition.justification_text}</p>
          </CardContent>
        </Card>
      )}

      {/* Rejection reason */}
      {requisition.rejection_reason && (
        <Card className="border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-950">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-red-700 dark:text-red-300">
              <XCircle className="h-5 w-5" />
              Motivo da Rejeição
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-red-900 dark:text-red-100">{requisition.rejection_reason}</p>
          </CardContent>
        </Card>
      )}

      {/* Items Table */}
      <Card>
        <CardHeader>
          <CardTitle>Itens da Requisição</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Produto</TableHead>
                <TableHead className="text-right">Stock Actual</TableHead>
                <TableHead className="text-right">Mínimo</TableHead>
                <TableHead className="text-right">Pedido</TableHead>
                <TableHead className="text-right">Aprovado</TableHead>
                <TableHead className="text-right">Entregue</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {requisition.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <div>
                      <p className="font-medium">{item.product_name}</p>
                      <p className="text-xs text-muted-foreground">{item.product_code}</p>
                    </div>
                  </TableCell>
                  <TableCell className="text-right">{item.current_stock}</TableCell>
                  <TableCell className="text-right">{item.min_stock}</TableCell>
                  <TableCell className="text-right font-medium">{item.requested_quantity}</TableCell>
                  <TableCell className="text-right">
                    <span className={item.approved_quantity !== null && item.approved_quantity < item.requested_quantity ? 'text-amber-600' : ''}>
                      {item.approved_quantity ?? '-'}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <span className={item.delivered_quantity < (item.approved_quantity ?? 0) ? 'text-amber-600' : ''}>
                      {item.delivered_quantity || '-'}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Approve Dialog */}
      <Dialog open={approveDialogOpen} onOpenChange={setApproveDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Aprovar Requisição</DialogTitle>
            <DialogDescription>
              Defina as quantidades a aprovar para cada item
            </DialogDescription>
          </DialogHeader>
          
          <div className="max-h-96 overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Produto</TableHead>
                  <TableHead className="text-right">Pedido</TableHead>
                  <TableHead className="text-right">Aprovar</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {requisition.items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>{item.product_name}</TableCell>
                    <TableCell className="text-right">{item.requested_quantity}</TableCell>
                    <TableCell className="text-right">
                      <Input
                        type="number"
                        min="0"
                        max={item.requested_quantity}
                        value={approvedQuantities[item.id] || 0}
                        onChange={(e) => setApprovedQuantities(prev => ({
                          ...prev,
                          [item.id]: parseInt(e.target.value) || 0
                        }))}
                        className="w-24 text-right"
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          
          <DialogFooter>
            <Button variant="outline" onClick={() => setApproveDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleApprove} disabled={isProcessing}>
              {isProcessing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Aprovar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject Dialog */}
      <Dialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rejeitar Requisição</DialogTitle>
            <DialogDescription>
              Indique o motivo da rejeição
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4">
            <div>
              <Label>Motivo da Rejeição</Label>
              <Textarea
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Descreva o motivo..."
                rows={4}
              />
            </div>
          </div>
          
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectDialogOpen(false)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleReject} disabled={isProcessing || !rejectionReason.trim()}>
              {isProcessing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Rejeitar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
