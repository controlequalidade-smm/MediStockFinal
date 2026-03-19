// ============================================
// MediStock - Finance Dashboard
// ============================================

import { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Combobox } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { getDepartmentsAsync } from '@/lib/stockStore';
import { getSalesAsync } from '@/lib/salesStore';
import { supabase } from '@/integrations/supabase/client';

interface DepartmentOption {
  value: string;
  label: string;
}

export default function FinanceDashboardPage() {
  const { user, hasRole } = useAuth();
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(true);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [financeEnabledDepts, setFinanceEnabledDepts] = useState<Set<string>>(new Set());
  const [filterDepartment, setFilterDepartment] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [revenue, setRevenue] = useState(0);
  const [margin, setMargin] = useState(0);
  const [cost, setCost] = useState(0);

  const canReadGlobal = hasRole(['super_admin', 'director']);
  const canFinanceReadAllDepartments = canReadGlobal || hasRole(['admin', 'pharmacy_manager', 'pharmacy_technician']);
  const userDepartmentId = user?.primary_department_id || '';

  useEffect(() => {
    async function loadFinanceData() {
      setIsLoading(true);
      try {
        const [deptData, salesData, featuresRes] = await Promise.all([
          getDepartmentsAsync(),
          getSalesAsync({
            department_id: filterDepartment || (canFinanceReadAllDepartments ? undefined : userDepartmentId),
            from_date: filterFrom || undefined,
            to_date: filterTo || undefined,
          }),
          supabase.from('department_features').select('department_id, enabled').eq('feature_key', 'finance'),
        ]);

        setDepartments([
          { value: '', label: 'Todos' },
          ...deptData.map((d) => ({ value: d.id, label: d.name })),
        ]);

        const enabled = new Set<string>();
        (featuresRes.data || []).forEach((f) => {
          if (f.enabled) enabled.add(f.department_id);
        });
        setFinanceEnabledDepts(enabled);

        const saleIds = salesData.map((s) => s.id);
        let totalMargin = 0;
        let totalCost = 0;

        if (saleIds.length > 0) {
          const { data: items, error: itemsError } = await supabase
            .from('sale_items')
            .select('line_total, margin')
            .in('sale_id', saleIds);
          if (itemsError) throw itemsError;

          (items || []).forEach((item) => {
            const lineTotal = Number(item.line_total || 0);
            const lineMargin = Number(item.margin || 0);
            totalMargin += lineMargin;
            totalCost += (lineTotal - lineMargin);
          });
        }

        const totalRevenue = salesData.reduce((acc, s) => acc + Number(s.total || 0), 0);
        setRevenue(totalRevenue);
        setMargin(totalMargin);
        setCost(totalCost);
      } catch (error) {
        console.error('Error loading finance dashboard:', error);
        toast({ title: 'Erro', description: 'Não foi possível carregar o dashboard.', variant: 'destructive' });
      } finally {
        setIsLoading(false);
      }
    }

    loadFinanceData();
  }, [filterDepartment, filterFrom, filterTo, canFinanceReadAllDepartments, userDepartmentId, toast]);

  const financeEnabledForUser = useMemo(() => {
    if (canFinanceReadAllDepartments) return true;
    if (!userDepartmentId) return false;
    return financeEnabledDepts.has(userDepartmentId);
  }, [financeEnabledDepts, userDepartmentId, canFinanceReadAllDepartments]);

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

  const marginPercent = revenue > 0 ? (margin / revenue) * 100 : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Dashboard Financeiro</h1>
        <p className="text-muted-foreground">Resumo de vendas, custos e margem</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Filtros</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {canFinanceReadAllDepartments && (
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
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Receita</CardTitle>
            <CardDescription>Total de vendas</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{isLoading ? '...' : revenue.toLocaleString('pt-MZ')}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Custo</CardTitle>
            <CardDescription>Total de custo vendido</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{isLoading ? '...' : cost.toLocaleString('pt-MZ')}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Margem</CardTitle>
            <CardDescription>Lucro bruto</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{isLoading ? '...' : margin.toLocaleString('pt-MZ')}</p>
            <p className="text-xs text-muted-foreground">
              {isLoading ? '' : `${marginPercent.toFixed(1)}% margem`}
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
