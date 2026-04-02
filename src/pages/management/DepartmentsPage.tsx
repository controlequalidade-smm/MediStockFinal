// ============================================
// MediStock - Página de Gestão de Departamentos
// Integrado com Supabase
// ============================================

import { useState, useEffect } from 'react';
import { Plus, Search, Edit, Trash2, Building2, Warehouse } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { canManageDepartmentFeatures } from '@/lib/permissions';

interface Department {
  id: string;
  name: string;
  description: string | null;
  manager_id: string | null;
  is_central_warehouse: boolean;
  created_at: string;
  updated_at: string;
}

interface DepartmentFormData {
  name: string;
  description: string;
  is_central_warehouse: boolean;
  finance_enabled: boolean;
  sales_enabled: boolean;
  pharmacy_enabled: boolean;
}

const emptyForm: DepartmentFormData = {
  name: '',
  description: '',
  is_central_warehouse: false,
  finance_enabled: false,
  sales_enabled: false,
  pharmacy_enabled: false,
};

export default function DepartmentsPage() {
  const { user, hasRole } = useAuth();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [selectedDepartment, setSelectedDepartment] = useState<Department | null>(null);
  const [formData, setFormData] = useState<DepartmentFormData>(emptyForm);

  const canManage = hasRole(['super_admin', 'admin']);
  const canManageFeatures = canManageDepartmentFeatures(user?.role);

  // Load departments from Supabase
  useEffect(() => {
    loadDepartments();
  }, []);

  async function loadDepartments() {
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('departments')
        .select('*')
        .order('name');

      if (error) throw error;
      setDepartments(data || []);
    } catch (error) {
      console.error('Error loading departments:', error);
      toast({
        title: 'Erro',
        description: 'Não foi possível carregar os departamentos.',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  }

  const filteredDepartments = departments.filter((dept) =>
    dept.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleCreate = () => {
    setSelectedDepartment(null);
    setFormData(emptyForm);
    setIsDialogOpen(true);
  };

  const handleEdit = (department: Department) => {
    setSelectedDepartment(department);
    setFormData({
      name: department.name,
      description: department.description || '',
      is_central_warehouse: department.is_central_warehouse,
      finance_enabled: false,
      sales_enabled: false,
      pharmacy_enabled: false,
    });
    setIsDialogOpen(true);
    void loadDepartmentFeatures(department.id);
  };

  const handleDelete = (department: Department) => {
    setSelectedDepartment(department);
    setIsDeleteDialogOpen(true);
  };

  const confirmDelete = async () => {
    if (!selectedDepartment) return;

    try {
      const { error } = await supabase
        .from('departments')
        .delete()
        .eq('id', selectedDepartment.id);

      if (error) throw error;

      setDepartments(departments.filter((d) => d.id !== selectedDepartment.id));
      toast({
        title: 'Departamento removido',
        description: `${selectedDepartment.name} foi removido com sucesso.`,
      });
    } catch (error) {
      console.error('Error deleting department:', error);
      toast({
        title: 'Erro',
        description: 'Não foi possível remover o departamento.',
        variant: 'destructive',
      });
    } finally {
      setIsDeleteDialogOpen(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    try {
      let departmentId = selectedDepartment?.id || '';
      if (selectedDepartment) {
        // Update
        const { data, error } = await supabase
          .from('departments')
          .update({
            name: formData.name,
            description: formData.description || null,
            is_central_warehouse: formData.is_central_warehouse,
          })
          .eq('id', selectedDepartment.id)
          .select()
          .single();

        if (error) throw error;

        setDepartments(departments.map((d) => 
          d.id === selectedDepartment.id ? data : d
        ));
        departmentId = data.id;
        toast({
          title: 'Departamento actualizado',
          description: `${formData.name} foi actualizado com sucesso.`,
        });
      } else {
        // Create
        const { data, error } = await supabase
          .from('departments')
          .insert({
            name: formData.name,
            description: formData.description || null,
            is_central_warehouse: formData.is_central_warehouse,
          })
          .select()
          .single();

        if (error) throw error;

        setDepartments([...departments, data]);
        departmentId = data.id;
        toast({
          title: 'Departamento criado',
          description: `${formData.name} foi adicionado com sucesso.`,
        });
      }

      if (departmentId && canManageFeatures) {
        const featureRows = [
          { department_id: departmentId, feature_key: 'finance', enabled: formData.finance_enabled },
          { department_id: departmentId, feature_key: 'sales', enabled: formData.sales_enabled },
          { department_id: departmentId, feature_key: 'pharmacy', enabled: formData.pharmacy_enabled },
        ];
        const { error: featureError } = await supabase
          .from('department_features')
          .upsert(featureRows, { onConflict: 'department_id,feature_key' });
        if (featureError) throw featureError;
      }
      
      setIsDialogOpen(false);
      setFormData(emptyForm);
    } catch (error) {
      console.error('Error saving department:', error);
      toast({
        title: 'Erro',
        description: 'Não foi possível guardar o departamento.',
        variant: 'destructive',
      });
    }
  };

  const loadDepartmentFeatures = async (departmentId: string) => {
    const { data, error } = await supabase
      .from('department_features')
      .select('feature_key, enabled')
      .eq('department_id', departmentId)
      .in('feature_key', ['finance', 'sales', 'pharmacy']);

    if (!error) {
      const map = new Map((data || []).map((row) => [row.feature_key, row.enabled]));
      setFormData((prev) => ({
        ...prev,
        finance_enabled: map.get('finance') ?? false,
        sales_enabled: map.get('sales') ?? false,
        pharmacy_enabled: map.get('pharmacy') ?? false,
      }));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Departamentos</h1>
          <p className="text-muted-foreground">Gestão de departamentos</p>
        </div>
        {canManage && (
          <Button onClick={handleCreate} className="gap-2">
            <Plus className="h-4 w-4" />
            Novo Departamento
          </Button>
        )}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Pesquisar departamentos..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9"
            />
          </div>
        </CardContent>
      </Card>

      {/* Departments Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5" />
            Departamentos ({departments.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead>Criado em</TableHead>
                  {canManage && <TableHead className="text-right">Acções</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                      A carregar...
                    </TableCell>
                  </TableRow>
                ) : filteredDepartments.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                      Nenhum departamento encontrado
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredDepartments.map((department) => (
                    <TableRow key={department.id}>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          <Building2 className="h-4 w-4 text-muted-foreground" />
                          <span>{department.name}</span>
                          {department.is_central_warehouse && (
                            <Badge variant="outline" className="gap-1">
                              <Warehouse className="h-3 w-3" />
                              Central
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {department.description || '-'}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {new Date(department.created_at).toLocaleDateString('pt-MZ')}
                      </TableCell>
                      {canManage && (
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button variant="ghost" size="icon" onClick={() => handleEdit(department)}>
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="icon" onClick={() => handleDelete(department)}>
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Create/Edit Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>{selectedDepartment ? 'Editar Departamento' : 'Novo Departamento'}</DialogTitle>
            <DialogDescription>
              {selectedDepartment ? 'Actualize os dados do departamento' : 'Preencha os dados do novo departamento'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit}>
            <div className="grid gap-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="name">Nome *</Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Nome do departamento"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Descrição</Label>
                <Textarea
                  id="description"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Descrição do departamento"
                  rows={2}
                />
              </div>
              {canManage && (
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div className="space-y-0.5">
                    <Label>Armazém Central</Label>
                    <p className="text-xs text-muted-foreground">
                      Definir este departamento como armazém central
                    </p>
                  </div>
                  <Switch
                    checked={formData.is_central_warehouse}
                    onCheckedChange={(checked) =>
                      setFormData({ ...formData, is_central_warehouse: checked })
                    }
                  />
                </div>
              )}
              {canManageFeatures && (
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div className="space-y-0.5">
                    <Label>Módulo Financeiro</Label>
                    <p className="text-xs text-muted-foreground">
                      Activar vendas e margens para este departamento
                    </p>
                  </div>
                  <Switch
                    checked={formData.finance_enabled}
                    onCheckedChange={(checked) =>
                      setFormData({ ...formData, finance_enabled: checked })
                    }
                  />
                </div>
              )}
              {canManageFeatures && (
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div className="space-y-0.5">
                    <Label>Módulo de Vendas</Label>
                    <p className="text-xs text-muted-foreground">
                      Activar registo de vendas para este departamento
                    </p>
                  </div>
                  <Switch
                    checked={formData.sales_enabled}
                    onCheckedChange={(checked) =>
                      setFormData({ ...formData, sales_enabled: checked })
                    }
                  />
                </div>
              )}
              {canManageFeatures && (
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div className="space-y-0.5">
                    <Label>Módulo de Farmácia</Label>
                    <p className="text-xs text-muted-foreground">
                      Activar operações de farmácia para este departamento
                    </p>
                  </div>
                  <Switch
                    checked={formData.pharmacy_enabled}
                    onCheckedChange={(checked) =>
                      setFormData({ ...formData, pharmacy_enabled: checked })
                    }
                  />
                </div>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit">
                {selectedDepartment ? 'Guardar' : 'Criar'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover Departamento</AlertDialogTitle>
            <AlertDialogDescription>
              Tem a certeza que deseja remover "{selectedDepartment?.name}"? 
              Esta acção não pode ser revertida.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
