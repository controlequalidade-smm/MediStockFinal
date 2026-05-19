// ============================================
// MediStock - Detalhe de Transferência (logística)
// Fase 3.3: dispatch/receive via RPC (BD authority)
// ============================================

import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import { Skeleton } from '@/components/ui/skeleton';
import {
  ArrowLeft,
  Truck,
  PackageCheck,
  Loader2,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';
import { format } from 'date-fns';
import { pt } from 'date-fns/locale';
import { Transfer } from '@/types';
import {
  getTransferByIdAsync,
  dispatchTransferAsync,
  receiveTransferAsync,
  canDispatchTransfer,
  canReceiveTransfer,
} from '@/lib/transferStore';
import { TransferStatusBadge } from '@/components/domain/TransferStatusBadge';
import { toast } from 'sonner';
import { isAdminRole } from '@/lib/departmentAccessControl';

export default function TransferDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, hasRole } = useAuth();

  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [transfer, setTransfer] = useState<Transfer | null>(null);

  const [dispatchDialogOpen, setDispatchDialogOpen] = useState(false);
  const [receiveDialogOpen, setReceiveDialogOpen] = useState(false);
  const [dispatchQuantities, setDispatchQuantities] = useState<Record<string, number>>({});
  const [receiveQuantities, setReceiveQuantities] = useState<Record<string, number>>({});

  const isAdminUser = user ? isAdminRole(user.role) : false;
  const canOperate =
    isAdminUser || hasRole(['pharmacy_manager', 'pharmacy_technician', 'manager']);

  useEffect(() => {
    if (!id) return;
    setIsLoading(true);
    getTransferByIdAsync(id)
      .then(setTransfer)
      .catch(() => toast.error('Erro ao carregar transferência'))
      .finally(() => setIsLoading(false));
  }, [id]);

  const openDispatchDialog = () => {
    if (!transfer) return;
    const next: Record<string, number> = {};
    for (const item of transfer.items) {
      const approved = item.quantity_approved ?? 0;
      const dispatched = item.quantity_dispatched ?? 0;
      next[item.product_id] = approved > dispatched ? approved : dispatched;
    }
    setDispatchQuantities(next);
    setDispatchDialogOpen(true);
  };

  const openReceiveDialog = () => {
    if (!transfer) return;
    const next: Record<string, number> = {};
    for (const item of transfer.items) {
      const dispatched = item.quantity_dispatched ?? 0;
      const received = item.quantity_received ?? 0;
      next[item.product_id] = dispatched > received ? dispatched : received;
    }
    setReceiveQuantities(next);
    setReceiveDialogOpen(true);
  };

  const handleDispatch = async () => {
    if (!transfer) return;
    setIsProcessing(true);
    try {
      const items = transfer.items.map(item => ({
        product_id: item.product_id,
        quantity_dispatched: dispatchQuantities[item.product_id] ?? item.quantity_dispatched ?? 0,
      }));
      const updated = await dispatchTransferAsync(transfer.id, items);
      setTransfer(updated);
      toast.success('Despacho registado');
      setDispatchDialogOpen(false);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Erro ao despachar');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReceive = async () => {
    if (!transfer) return;
    setIsProcessing(true);
    try {
      const items = transfer.items.map(item => ({
        product_id: item.product_id,
        quantity_received: receiveQuantities[item.product_id] ?? item.quantity_received ?? 0,
      }));
      const updated = await receiveTransferAsync(transfer.id, items);
      setTransfer(updated);
      toast.success('Receção registada');
      setReceiveDialogOpen(false);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Erro ao receber');
    } finally {
      setIsProcessing(false);
    }
  };

  if (isLoading) {
    return (
      <LoadingSkeleton />
    );
  }

  if (!transfer) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertTriangle className="h-12 w-12 text-muted-foreground mb-4" />
        <h2 className="text-xl font-semibold mb-2">Transferência não encontrada</h2>
        <Button variant="outline" onClick={() => navigate('/transfers')}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Voltar
        </Button>
      </div>
    );
  }

  const showDispatch = canOperate && canDispatchTransfer(transfer);
  const showReceive = canOperate && canReceiveTransfer(transfer);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate('/transfers')}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold">Transferência</h1>
              <TransferStatusBadge status={transfer.status} />
            </div>
            <p className="text-muted-foreground text-sm">
              {transfer.from_department_name ?? 'Origem'} → {transfer.to_department_name ?? 'Destino'}
              {' • '}
              {format(new Date(transfer.created_at), "dd/MM/yyyy 'às' HH:mm", { locale: pt })}
              {transfer.requisition_id && (
                <>
                  {' • '}
                  <Link
                    to={`/requisitions/${transfer.requisition_id}`}
                    className="inline-flex items-center gap-1 text-primary hover:underline"
                  >
                    Requisição
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          {showDispatch && (
            <Button onClick={openDispatchDialog} disabled={isProcessing}>
              <Truck className="h-4 w-4 mr-2" />
              Despachar
            </Button>
          )}
          {showReceive && (
            <Button onClick={openReceiveDialog} disabled={isProcessing}>
              <PackageCheck className="h-4 w-4 mr-2" />
              Receber
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Despachado em</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm font-medium">
              {transfer.dispatched_at
                ? format(new Date(transfer.dispatched_at), 'dd/MM/yyyy HH:mm', { locale: pt })
                : '—'}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Recebido em</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm font-medium">
              {transfer.received_at
                ? format(new Date(transfer.received_at), 'dd/MM/yyyy HH:mm', { locale: pt })
                : '—'}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">ID</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="font-mono text-xs break-all">{transfer.id}</p>
          </CardContent>
        </Card>
      </div>

      {transfer.rejected_reason && (
        <Card className="border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-950">
          <CardContent className="pt-6">
            <p className="text-sm font-medium text-red-800 dark:text-red-200">Motivo de rejeição</p>
            <p className="text-red-900 dark:text-red-100">{transfer.rejected_reason}</p>
          </CardContent>
        </Card>
      )}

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
                <TableHead className="text-right">Aprovado</TableHead>
                <TableHead className="text-right">Despachado</TableHead>
                <TableHead className="text-right">Recebido</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {transfer.items.map(item => (
                <TableRow key={item.id}>
                  <TableCell>
                    <p className="font-medium">{item.product_name ?? item.product_id}</p>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{item.batch_number ?? '—'}</TableCell>
                  <TableCell className="text-right">{item.quantity_approved ?? 0}</TableCell>
                  <TableCell className="text-right">{item.quantity_dispatched ?? 0}</TableCell>
                  <TableCell className="text-right">{item.quantity_received ?? 0}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={dispatchDialogOpen} onOpenChange={setDispatchDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Despachar transferência</DialogTitle>
            <DialogDescription>
              Indique a quantidade total despachada por produto (cumulativa, até ao aprovado).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 max-h-80 overflow-y-auto">
            {transfer.items.map(item => {
              const max = item.quantity_approved ?? 0;
              const min = item.quantity_dispatched ?? 0;
              return (
                <div key={item.id} className="flex items-end gap-3">
                    <div className="flex-1 min-w-0">
                    <Label className="text-xs">{item.product_name}</Label>
                    <p className="text-xs text-muted-foreground">
                      Já despachado: {min} / máx. {max}
                    </p>
                  </div>
                  <Input
                    type="number"
                    min={min}
                    max={max}
                    className="w-24"
                    value={dispatchQuantities[item.product_id] ?? min}
                    onChange={e =>
                      setDispatchQuantities(prev => ({
                        ...prev,
                        [item.product_id]: parseInt(e.target.value, 10) || 0,
                      }))
                    }
                  />
                </div>
              );
            })}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDispatchDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleDispatch} disabled={isProcessing}>
              {isProcessing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Confirmar despacho
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={receiveDialogOpen} onOpenChange={setReceiveDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Receber transferência</DialogTitle>
            <DialogDescription>
              Indique a quantidade total recebida por produto (cumulativa, até ao despachado).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 max-h-80 overflow-y-auto">
            {transfer.items.map(item => {
              const max = item.quantity_dispatched ?? 0;
              const min = item.quantity_received ?? 0;
              if (max <= 0) return null;
              return (
                <div key={item.id} className="flex items-end gap-3">
                  <div className="flex-1 min-w-0">
                    <Label className="text-xs">{item.product_name}</Label>
                    <p className="text-xs text-muted-foreground">
                      Já recebido: {min} / máx. {max}
                    </p>
                  </div>
                  <Input
                    type="number"
                    min={min}
                    max={max}
                    className="w-24"
                    value={receiveQuantities[item.product_id] ?? min}
                    onChange={e =>
                      setReceiveQuantities(prev => ({
                        ...prev,
                        [item.product_id]: parseInt(e.target.value, 10) || 0,
                      }))
                    }
                  />
                </div>
              );
            })}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReceiveDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleReceive} disabled={isProcessing}>
              {isProcessing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Confirmar receção
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-96" />
    </div>
  );
}
