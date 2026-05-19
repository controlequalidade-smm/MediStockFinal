// ============================================
// MediStock - Página de Transferências
// Fase 3.3: public.transfers + RPC dispatch/receive
// ============================================

import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { pt } from 'date-fns/locale';
import { Transfer, TransferItem } from '@/types';
import type { TransferStatus } from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { ArrowRightLeft, RefreshCw, ChevronRight, Info } from 'lucide-react';
import { getTransfersAsync } from '@/lib/transferStore';
import {
  IN_TRANSIT_TRANSFER_STATUSES,
  TRANSFER_STATUS_TAB_OPTIONS,
  normalizeTransferStatus,
  transferMatchesTab,
} from '@/lib/domainStatusPresentation';
import { TransferStatusBadge } from '@/components/domain/TransferStatusBadge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

export default function TransfersPage() {
  const { user, hasRole } = useAuth();
  const { toast } = useToast();

  const [isLoading, setIsLoading] = useState(true);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [activeTab, setActiveTab] = useState('all');

  const isDepartmentTechnician = user?.role === 'department_technician';
  const userDepartmentId = user?.primary_department_id;
  const canSeeAll = hasRole(['super_admin', 'admin', 'pharmacy_manager', 'pharmacy_technician']);

  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      try {
        const transfersData = await getTransfersAsync();
        setTransfers(transfersData);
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

  const visibleTransfers = useMemo(() => {
    if (canSeeAll) return transfers;
    if (isDepartmentTechnician && userDepartmentId) {
      return transfers.filter(
        t =>
          t.to_department_id === userDepartmentId ||
          t.from_department_id === userDepartmentId,
      );
    }
    return [];
  }, [transfers, canSeeAll, isDepartmentTechnician, userDepartmentId]);

  const filteredTransfers = visibleTransfers.filter(t =>
    transferMatchesTab(t.status, activeTab as 'all' | TransferStatus),
  );

  const inTransitCount = visibleTransfers.filter(t =>
    IN_TRANSIT_TRANSFER_STATUSES.includes(normalizeTransferStatus(t.status)),
  ).length;

  const receivedCount = visibleTransfers.filter(
    t => normalizeTransferStatus(t.status) === 'received',
  ).length;

  const totalInTransitValue = visibleTransfers
    .filter(t => IN_TRANSIT_TRANSFER_STATUSES.includes(normalizeTransferStatus(t.status)))
    .reduce(
      (acc, t) =>
        acc +
        t.items.reduce((a, i) => a + (i.quantity_approved ?? i.quantity) * i.unit_cost, 0),
      0,
    );

  const calculateTotalValue = (items: TransferItem[]): number =>
    items.reduce((acc, item) => acc + (item.quantity_approved ?? item.quantity) * item.unit_cost, 0);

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
        <Skeleton className="h-8 w-48" />
        <LoadingGrid />
      </div>
    );
  }

  return (
    <div className="space-y-6">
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
            Ciclo logístico (despacho e receção) — estados da base de dados
          </p>
        </div>
        <Button onClick={reloadData} variant="outline" size="icon">
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>

      {canSeeAll && (
        <Alert>
          <Info className="h-4 w-4" />
          <AlertTitle>Transferências via requisições</AlertTitle>
          <AlertDescription>
            Novas transferências são criadas automaticamente ao aprovar uma requisição. Use a página
            de requisições para iniciar o fluxo; aqui pode despachar e receber.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Em trânsito</p>
            <p className="text-2xl font-bold text-warning">{inTransitCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Valor em trânsito (MZN)</p>
            <p className="text-2xl font-bold">{totalInTransitValue.toLocaleString('pt-MZ')}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Recebidas</p>
            <p className="text-2xl font-bold">{receivedCount}</p>
          </CardContent>
        </Card>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="flex flex-wrap h-auto gap-1">
          {TRANSFER_STATUS_TAB_OPTIONS.map(tab => (
            <TabsTrigger key={tab.value} value={tab.value}>
              {tab.label}
            </TabsTrigger>
          ))}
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
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredTransfers.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                        Nenhuma transferência encontrada
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredTransfers.map(transfer => (
                      <TableRow key={transfer.id}>
                        <TableCell className="font-mono text-sm">
                          {transfer.id.slice(0, 8)}…
                        </TableCell>
                        <TableCell>{transfer.from_department_name || '—'}</TableCell>
                        <TableCell>{transfer.to_department_name || '—'}</TableCell>
                        <TableCell className="text-right">{transfer.items.length}</TableCell>
                        <TableCell className="text-right">
                          {calculateTotalValue(transfer.items).toLocaleString('pt-MZ')}
                        </TableCell>
                        <TableCell>
                          <TransferStatusBadge status={transfer.status} />
                        </TableCell>
                        <TableCell>
                          {format(new Date(transfer.created_at), 'dd/MM/yyyy HH:mm', {
                            locale: pt,
                          })}
                        </TableCell>
                        <TableCell>
                          <Button variant="ghost" size="sm" asChild>
                            <Link to={`/transfers/${transfer.id}`}>
                              Ver <ChevronRight className="h-4 w-4 ml-1" />
                            </Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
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

function LoadingGrid() {
  return (
    <div className="grid grid-cols-3 gap-4">
      <Skeleton className="h-24" />
      <Skeleton className="h-24" />
      <Skeleton className="h-24" />
    </div>
  );
}
