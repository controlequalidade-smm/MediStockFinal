// ============================================
// MediStock - Página de Detalhe de Requisição
// SUPABASE como fonte única de verdade
// Fase 3.2: acções via RPC (backend authority)
// ============================================

import { useState, useEffect } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { Skeleton } from '@/components/ui/skeleton';
import { 
  ArrowLeft,
  FileText, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle,
  Loader2,
  Lock,
} from 'lucide-react';
import { format } from 'date-fns';
import { pt } from 'date-fns/locale';
import { Requisition } from '@/types';
import {
  isRequisitionCloseRemainingEligible,
  type RequisitionStatus,
} from '@/domain/statusRegistry';
import {
  getRequisitionByIdAsync,
  submitRequisitionAsync,
  approveRequisitionAsync,
  rejectRequisitionAsync,
  closeRequisitionRemainingAsync,
} from '@/lib/requisitionStore';
import { toast } from 'sonner';
import { isAdminRole } from '@/lib/departmentAccessControl';
import { RequisitionStatusBadge } from '@/components/domain/RequisitionStatusBadge';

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
  const [closeDialogOpen, setCloseDialogOpen] = useState(false);
  
  const [rejectionReason, setRejectionReason] = useState('');
  const [closureReason, setClosureReason] = useState('');
  
  const isAdminUser = user ? isAdminRole(user.role) : false;

  // Load requisition from Supabase
  useEffect(() => {
    async function loadRequisition() {
      if (!id) return;
      
      setIsLoading(true);
      try {
        const data = await getRequisitionByIdAsync(id);
        setRequisition(data);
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
    if (!requisition) return;

    setIsProcessing(true);
    try {
      const updated = await approveRequisitionAsync(requisition.id);
      setRequisition(updated);
      toast.success('Requisição aprovada');
      setApproveDialogOpen(false);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Erro ao aprovar requisição';
      toast.error(message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!requisition || !rejectionReason.trim()) {
      toast.error('Motivo de rejeição é obrigatório');
      return;
    }

    setIsProcessing(true);
    try {
      const updated = await rejectRequisitionAsync(requisition.id, rejectionReason.trim());
      setRequisition(updated);
      toast.success('Requisição rejeitada');
      setRejectDialogOpen(false);
      setRejectionReason('');
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Erro ao rejeitar requisição';
      toast.error(message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSubmit = async () => {
    if (!requisition) return;

    setIsProcessing(true);
    try {
      const updated = await submitRequisitionAsync(requisition.id);
      setRequisition(updated);
      toast.success('Requisição submetida para aprovação');
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Erro ao submeter requisição';
      toast.error(message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCloseRemaining = async () => {
    if (!requisition || !closureReason.trim()) {
      toast.error('Motivo de encerramento é obrigatório');
      return;
    }

    setIsProcessing(true);
    try {
      const updated = await closeRequisitionRemainingAsync(requisition.id, closureReason.trim());
      setRequisition(updated);
      toast.success('Requisição encerrada como recebida');
      setCloseDialogOpen(false);
      setClosureReason('');
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Erro ao encerrar requisição';
      toast.error(message);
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

  // Calculate totals
  const totalRequested = requisition.items.reduce((sum, i) => sum + i.requested_quantity, 0);
  const totalApproved = requisition.items.reduce((sum, i) => sum + (i.approved_quantity ?? 0), 0);
  const totalDelivered = requisition.items.reduce((sum, i) => sum + (i.delivered_quantity ?? 0), 0);
  const requisitionStatus = requisition.status as RequisitionStatus;

  const canSubmit =
    requisitionStatus === 'draft' &&
    (requisition.requested_by === user?.id ||
     isAdminUser ||
     hasRole(['department_technician', 'manager']));

  const canApprove =
    requisitionStatus === 'submitted' &&
    (isAdminUser || hasRole(['pharmacy_manager', 'manager']));

  const canCloseRemaining =
    isRequisitionCloseRemainingEligible(requisitionStatus) &&
    (isAdminUser || hasRole(['pharmacy_manager', 'manager']));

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
              <RequisitionStatusBadge status={requisition.status} />
            </div>
            <p className="text-muted-foreground">
              {requisition.department_name} • Criada em {format(new Date(requisition.created_at), "dd 'de' MMMM 'de' yyyy 'às' HH:mm", { locale: pt })}
              {requisition.transfer_id && (
                <>
                  {' • '}
                  <Link
                    to={`/transfers/${requisition.transfer_id}`}
                    className="text-primary hover:underline font-mono text-xs"
                  >
                    Transferência {requisition.transfer_id.slice(0, 8)}…
                  </Link>
                </>
              )}
            </p>
          </div>
        </div>
        
        {/* Actions */}
        <div className="flex gap-2">
          {canSubmit && (
            <Button onClick={handleSubmit} disabled={isProcessing}>
              {isProcessing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Submeter para Aprovação
            </Button>
          )}

          {canApprove && (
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

          {canCloseRemaining && (
            <Button variant="secondary" onClick={() => setCloseDialogOpen(true)}>
              <Lock className="h-4 w-4 mr-2" />
              Encerrar remanescente
            </Button>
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

      {requisition.closure_reason && (
        <Card className="border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Lock className="h-5 w-5" />
              Motivo de encerramento
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p>{requisition.closure_reason}</p>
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
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Aprovar Requisição</DialogTitle>
            <DialogDescription>
              O backend aprovará as quantidades pedidas e criará uma transferência em rascunho.
            </DialogDescription>
          </DialogHeader>

          <ul className="text-sm text-muted-foreground list-disc pl-5 space-y-1 max-h-48 overflow-y-auto">
            {requisition.items.map(item => (
              <li key={item.id}>
                {item.product_name}: {item.requested_quantity} un.
              </li>
            ))}
          </ul>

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

      <Dialog open={closeDialogOpen} onOpenChange={setCloseDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Encerrar remanescente</DialogTitle>
            <DialogDescription>
              Marca a requisição como recebida (terminalização administrativa).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label>Motivo de encerramento</Label>
              <Textarea
                value={closureReason}
                onChange={(e) => setClosureReason(e.target.value)}
                placeholder="Ex.: stock residual aceite, encerramento manual..."
                rows={4}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCloseDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleCloseRemaining} disabled={isProcessing || !closureReason.trim()}>
              {isProcessing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Encerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
