import { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Download } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { getDepartmentsAsync } from '@/lib/stockStore';
import { canAccessAuditEvents } from '@/lib/permissions';

type AuditEventRow = {
  id: string;
  actor_user_id: string;
  actor_role: string;
  action: string;
  entity: string;
  entity_id: string | null;
  department_id: string | null;
  reason: string | null;
  payload: Record<string, unknown> | null;
  created_at: string;
};

type DepartmentOption = {
  id: string;
  name: string;
};

const PAGE_SIZE = 20;

const toCsv = (rows: AuditEventRow[], departmentsById: Map<string, string>) => {
  const headers = ['Data', 'Actor', 'Role', 'Ação', 'Entidade', 'Departamento', 'Razão', 'Entity ID'];
  const lines = rows.map((row) => [
    new Date(row.created_at).toLocaleString('pt-MZ'),
    row.actor_user_id,
    row.actor_role,
    row.action,
    row.entity,
    row.department_id ? departmentsById.get(row.department_id) || row.department_id : '',
    row.reason || '',
    row.entity_id || '',
  ]);
  return [headers, ...lines]
    .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');
};

export default function AuditEventsPage() {
  const { user, hasRole } = useAuth();
  const { toast } = useToast();

  const canAccess = canAccessAuditEvents(user?.role);
  const isScopedUser = hasRole(['admin', 'manager']) && !hasRole(['super_admin', 'director']);

  const [isLoading, setIsLoading] = useState(true);
  const [events, setEvents] = useState<AuditEventRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [page, setPage] = useState(1);

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [actorFilter, setActorFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [entityFilter, setEntityFilter] = useState('');

  const totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
  const departmentsById = useMemo(() => new Map(departments.map((d) => [d.id, d.name])), [departments]);

  const exportCsv = async () => {
    try {
      let query = supabase
        .from('audit_events')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(5000);

      if (fromDate) query = query.gte('created_at', `${fromDate}T00:00:00`);
      if (toDate) query = query.lte('created_at', `${toDate}T23:59:59`);
      if (departmentFilter) query = query.eq('department_id', departmentFilter);
      if (actorFilter) query = query.eq('actor_user_id', actorFilter);
      if (actionFilter) query = query.ilike('action', `%${actionFilter}%`);
      if (entityFilter) query = query.ilike('entity', `%${entityFilter}%`);

      const { data, error } = await query;
      if (error) throw error;
      const csv = toCsv((data || []) as AuditEventRow[], departmentsById);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `audit-events-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Falha ao exportar CSV';
      toast({ title: 'Erro', description: message, variant: 'destructive' });
    }
  };

  useEffect(() => {
    if (!canAccess) return;
    (async () => {
      const data = await getDepartmentsAsync();
      setDepartments(data.map((d) => ({ id: d.id, name: d.name })));
    })();
  }, [canAccess]);

  useEffect(() => {
    if (!canAccess) return;
    (async () => {
      setIsLoading(true);
      try {
        const from = (page - 1) * PAGE_SIZE;
        const to = from + PAGE_SIZE - 1;
        let query = supabase
          .from('audit_events')
          .select('*', { count: 'exact' })
          .order('created_at', { ascending: false })
          .range(from, to);

        if (fromDate) query = query.gte('created_at', `${fromDate}T00:00:00`);
        if (toDate) query = query.lte('created_at', `${toDate}T23:59:59`);
        if (departmentFilter) query = query.eq('department_id', departmentFilter);
        if (actorFilter) query = query.eq('actor_user_id', actorFilter);
        if (actionFilter) query = query.ilike('action', `%${actionFilter}%`);
        if (entityFilter) query = query.ilike('entity', `%${entityFilter}%`);

        const { data, error, count } = await query;
        if (error) throw error;
        setEvents((data || []) as AuditEventRow[]);
        setTotalRows(count || 0);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Falha ao carregar auditoria';
        toast({ title: 'Erro', description: message, variant: 'destructive' });
        setEvents([]);
        setTotalRows(0);
      } finally {
        setIsLoading(false);
      }
    })();
  }, [canAccess, page, fromDate, toDate, departmentFilter, actorFilter, actionFilter, entityFilter, toast]);

  if (!user) return <Navigate to="/login" replace />;
  if (!canAccess) return <Navigate to="/dashboard" replace />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Auditoria Central</h1>
          <p className="text-muted-foreground">Eventos técnicos e operacionais centralizados.</p>
        </div>
        <Button className="gap-2" variant="outline" onClick={exportCsv}>
          <Download className="h-4 w-4" />
          Exportar CSV
        </Button>
      </div>

      {isScopedUser && (
        <Badge variant="secondary">A ver apenas departamentos atribuídos</Badge>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Filtros</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-3 lg:grid-cols-6">
          <div className="space-y-2">
            <Label>Data início</Label>
            <Input type="date" value={fromDate} onChange={(e) => { setPage(1); setFromDate(e.target.value); }} />
          </div>
          <div className="space-y-2">
            <Label>Data fim</Label>
            <Input type="date" value={toDate} onChange={(e) => { setPage(1); setToDate(e.target.value); }} />
          </div>
          <div className="space-y-2">
            <Label>Departamento</Label>
            <Select value={departmentFilter} onValueChange={(value) => { setPage(1); setDepartmentFilter(value === '__all__' ? '' : value); }}>
              <SelectTrigger>
                <SelectValue placeholder="Todos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">Todos</SelectItem>
                {departments.map((department) => (
                  <SelectItem key={department.id} value={department.id}>{department.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Actor (User ID)</Label>
            <Input value={actorFilter} onChange={(e) => { setPage(1); setActorFilter(e.target.value); }} placeholder="UUID" />
          </div>
          <div className="space-y-2">
            <Label>Ação</Label>
            <Input value={actionFilter} onChange={(e) => { setPage(1); setActionFilter(e.target.value); }} placeholder="sale_finalize" />
          </div>
          <div className="space-y-2">
            <Label>Entidade</Label>
            <Input value={entityFilter} onChange={(e) => { setPage(1); setEntityFilter(e.target.value); }} placeholder="sale" />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Eventos</CardTitle>
          <div className="text-sm text-muted-foreground">{totalRows} registos</div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Ação</TableHead>
                <TableHead>Entidade</TableHead>
                <TableHead>Departamento</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Razão</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">A carregar...</TableCell>
                </TableRow>
              ) : events.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">Sem eventos para os filtros.</TableCell>
                </TableRow>
              ) : (
                events.map((event) => (
                  <TableRow key={event.id}>
                    <TableCell>{new Date(event.created_at).toLocaleString('pt-MZ')}</TableCell>
                    <TableCell>{event.action}</TableCell>
                    <TableCell>{event.entity}</TableCell>
                    <TableCell>{event.department_id ? (departmentsById.get(event.department_id) || event.department_id) : '-'}</TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span>{event.actor_role}</span>
                        <span className="text-xs text-muted-foreground">{event.actor_user_id}</span>
                      </div>
                    </TableCell>
                    <TableCell>{event.reason || '-'}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

          <div className="mt-4 flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Página {page} de {totalPages}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Anterior</Button>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Próxima</Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
