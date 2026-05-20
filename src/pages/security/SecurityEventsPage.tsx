// ============================================
// MediStock - Página de Eventos de Segurança
// SUPABASE como fonte única de verdade
// ============================================

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Navigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { 
  Shield, 
  AlertTriangle, 
  User,
  Building2,
  Target,
  Clock,
  FileWarning,
} from 'lucide-react';
import { format } from 'date-fns';
import { pt } from 'date-fns/locale';
import { getEventLogs } from '@/lib/eventLogStore';
import { isAdminRole } from '@/lib/departmentAccessControl';
import { getDepartmentsAsync } from '@/lib/stockStore';
import { Department } from '@/types';

type SecurityEventMetadata = {
  user_department_id?: string | null;
  attempted_department_id?: string;
  is_proactive?: boolean;
  action?: string;
  user_role?: string;
};

function parseSecurityMetadata(value: Record<string, unknown> | undefined): SecurityEventMetadata {
  if (!value || typeof value !== 'object') return {};
  return {
    user_department_id:
      typeof value.user_department_id === 'string' || value.user_department_id === null
        ? value.user_department_id
        : undefined,
    attempted_department_id:
      typeof value.attempted_department_id === 'string' ? value.attempted_department_id : undefined,
    is_proactive: typeof value.is_proactive === 'boolean' ? value.is_proactive : undefined,
    action: typeof value.action === 'string' ? value.action : undefined,
    user_role: typeof value.user_role === 'string' ? value.user_role : undefined,
  };
}

export default function SecurityEventsPage() {
  const { user } = useAuth();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [securityEvents, setSecurityEvents] = useState<Array<{
    id: string;
    event_type: string;
    entity: string;
    entity_id: string | null;
    description: string;
    metadata?: Record<string, unknown>;
    user_id: string | null;
    user_name?: string;
    created_at: string;
  }>>([]);
  
  // Verify access - only admin and super_admin
  const hasAccess = user && isAdminRole(user.role);
  
  // Load departments from Supabase
  useEffect(() => {
    async function loadDepartments() {
      setIsLoading(true);
      try {
        const depts = await getDepartmentsAsync();
        setDepartments(depts);
      } catch (error) {
        console.error('Error loading departments:', error);
      } finally {
        setIsLoading(false);
      }
    }

    if (hasAccess) {
      loadDepartments();
    } else {
      setIsLoading(false);
    }
  }, [hasAccess]);
  
  if (!hasAccess) {
    return <Navigate to="/dashboard" replace />;
  }

  // Load security events from Supabase
  useEffect(() => {
    async function loadSecurityEvents() {
      if (!hasAccess) return;
      try {
        const logs = await getEventLogs({ event_type: 'SECURITY_VIOLATION_ATTEMPT' });
        setSecurityEvents(logs);
      } catch (error) {
        console.error('Error loading security events:', error);
      }
    }

    loadSecurityEvents();
  }, [hasAccess]);

  // Function to get department name by ID
  const getDepartmentName = (deptId: string | null | undefined): string => {
    if (!deptId) return 'N/A';
    const dept = departments.find(d => d.id === deptId);
    return dept?.name || `Dept #${deptId.slice(0, 8)}`;
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid gap-4 md:grid-cols-3">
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
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-destructive/10">
          <Shield className="h-6 w-6 text-destructive" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Eventos de Segurança</h1>
          <p className="text-muted-foreground">
            Registo de tentativas de acesso não autorizado a departamentos
          </p>
        </div>
      </div>

      {/* Stats Card */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Total de Eventos</CardTitle>
            <FileWarning className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{securityEvents.length}</div>
            <p className="text-xs text-muted-foreground">
              violações registadas
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Últimas 24h</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {securityEvents.filter(e => {
                const eventDate = new Date(e.created_at);
                const oneDayAgo = new Date();
                oneDayAgo.setDate(oneDayAgo.getDate() - 1);
                return eventDate >= oneDayAgo;
              }).length}
            </div>
            <p className="text-xs text-muted-foreground">
              eventos recentes
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Estado</CardTitle>
            <Shield className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <div className={`h-2 w-2 rounded-full ${securityEvents.length === 0 ? 'bg-green-500' : 'bg-amber-500'}`} />
              <span className="text-sm font-medium">
                {securityEvents.length === 0 ? 'Sem alertas' : 'Requer atenção'}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              monitorização activa
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Events Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            Registo de Violações
          </CardTitle>
          <CardDescription>
            Tentativas de acesso a departamentos não autorizados (ordenado por data, mais recente primeiro)
          </CardDescription>
        </CardHeader>
        <CardContent>
          {securityEvents.length === 0 ? (
            <div className="text-center py-12">
              <Shield className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
              <p className="text-muted-foreground">
                Nenhuma violação de segurança registada
              </p>
              <p className="text-sm text-muted-foreground/60 mt-1">
                O sistema está a monitorizar tentativas de acesso não autorizado
              </p>
            </div>
          ) : (
            <div className="border rounded-md">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead className="w-[180px]">Data / Hora</TableHead>
                    <TableHead>Utilizador</TableHead>
                    <TableHead>Dept. Utilizador</TableHead>
                    <TableHead>Dept. Alvo</TableHead>
                    <TableHead>Tipo de Acção</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {securityEvents.map((event) => {
                    const metadata = parseSecurityMetadata(event.metadata);

                    return (
                      <TableRow key={event.id} className="hover:bg-muted/30">
                        <TableCell className="font-mono text-sm">
                          <div className="flex items-center gap-2">
                            <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                            {format(new Date(event.created_at), "dd/MM/yyyy HH:mm:ss", { locale: pt })}
                          </div>
                        </TableCell>
                        
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <User className="h-3.5 w-3.5 text-muted-foreground" />
                            <div>
                              <div className="font-medium">{event.user_name || 'Desconhecido'}</div>
                              <div className="text-xs text-muted-foreground">
                                ID: {event.user_id?.slice(0, 8)} {metadata?.user_role && `• ${metadata.user_role}`}
                              </div>
                            </div>
                          </div>
                        </TableCell>
                        
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                            <span>{getDepartmentName(metadata?.user_department_id)}</span>
                          </div>
                        </TableCell>
                        
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Target className="h-3.5 w-3.5 text-destructive" />
                            <span className="font-medium text-destructive">
                              {getDepartmentName(metadata?.attempted_department_id)}
                            </span>
                          </div>
                        </TableCell>
                        
                        <TableCell>
                          <Badge 
                            variant="outline" 
                            className={metadata?.is_proactive 
                              ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300' 
                              : 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300'
                            }
                          >
                            {metadata?.is_proactive ? 'Proactiva' : 'Por Défice'}
                          </Badge>
                          {metadata?.action && (
                            <div className="text-xs text-muted-foreground mt-1">
                              {metadata.action}
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Info Footer */}
      <div className="text-xs text-muted-foreground bg-muted/30 rounded-lg p-4 border">
        <div className="flex items-start gap-2">
          <Shield className="h-4 w-4 mt-0.5 flex-shrink-0" />
          <div>
            <p className="font-medium mb-1">Sobre este registo</p>
            <p>
              Este painel mostra tentativas de utilizadores acederem a departamentos para os quais não têm permissão.
              Estas tentativas são automaticamente bloqueadas pelo sistema e registadas para auditoria.
              Os dados são apenas de leitura e não podem ser editados ou eliminados.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
