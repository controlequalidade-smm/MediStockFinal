// ============================================
// MediStock - Configuração de Stock por Departamento
// Integrado com Supabase
// ============================================

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import {
  Plus,
  Pencil,
  Trash2,
  Search,
  Settings,
  Package,
  Building2,
  RefreshCw,
  Loader2,
  AlertTriangle,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';

interface Department {
  id: string;
  name: string;
  description: string | null;
}

interface Product {
  id: string;
  name: string;
  sku: string | null;
}

interface DepartmentProductSettings {
  id: string;
  department_id: string;
  department_name?: string;
  product_id: string;
  product_name?: string;
  stock_minimum: number;
  stock_maximum: number;
  created_at: string;
  updated_at: string;
}

interface SettingsFormData {
  department_id: string;
  product_id: string;
  stock_minimum: string;
  stock_maximum: string;
}

const initialFormData: SettingsFormData = {
  department_id: '',
  product_id: '',
  stock_minimum: '',
  stock_maximum: '',
};

export default function DepartmentProductSettingsPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [settings, setSettings] = useState<DepartmentProductSettings[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDepartment, setFilterDepartment] = useState('');
  
  // Dialog states
  const [isFormDialogOpen, setIsFormDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Form states
  const [editingSetting, setEditingSetting] = useState<DepartmentProductSettings | null>(null);
  const [deletingSetting, setDeletingSetting] = useState<DepartmentProductSettings | null>(null);
  const [formData, setFormData] = useState<SettingsFormData>(initialFormData);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Load data
  const loadData = async () => {
    setIsLoading(true);
    try {
      const [deptRes, prodRes] = await Promise.all([
        supabase.from('departments').select('id, name, description').order('name'),
        supabase.from('products').select('id, name, sku').order('name'),
      ]);

      if (deptRes.error) throw deptRes.error;
      if (prodRes.error) throw prodRes.error;

      setDepartments(deptRes.data || []);
      setProducts(prodRes.data || []);

      // For now, settings are stored per product min/max
      // We'll derive the settings view from products
      const settingsData: DepartmentProductSettings[] = [];
      setSettings(settingsData);
    } catch (error) {
      console.error('Error loading data:', error);
      toast({
        title: 'Erro',
        description: 'Não foi possível carregar os dados.',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Filter settings
  const filteredSettings = settings.filter(setting => {
    const query = searchQuery.toLowerCase();
    const matchesSearch = 
      setting.product_name?.toLowerCase().includes(query) ||
      setting.department_name?.toLowerCase().includes(query);
    const matchesDepartment = !filterDepartment || setting.department_id === filterDepartment;
    return matchesSearch && matchesDepartment;
  });

  // Combobox options
  const departmentOptions: ComboboxOption[] = departments.map(dept => ({
    value: dept.id,
    label: dept.name,
    icon: <Building2 className="h-4 w-4 text-muted-foreground" />,
  }));

  const productOptions: ComboboxOption[] = products.map(product => ({
    value: product.id,
    label: product.name,
    description: product.sku || undefined,
    icon: <Package className="h-4 w-4 text-muted-foreground" />,
  }));

  // Check if setting already exists
  const settingExists = (departmentId: string, productId: string): boolean => {
    return settings.some(s => 
      s.department_id === departmentId && 
      s.product_id === productId &&
      s.id !== editingSetting?.id
    );
  };

  // Form handlers
  const openCreateDialog = () => {
    setEditingSetting(null);
    setFormData(initialFormData);
    setErrors({});
    setIsFormDialogOpen(true);
  };

  const openEditDialog = (setting: DepartmentProductSettings) => {
    setEditingSetting(setting);
    setFormData({
      department_id: setting.department_id,
      product_id: setting.product_id,
      stock_minimum: setting.stock_minimum.toString(),
      stock_maximum: setting.stock_maximum.toString(),
    });
    setErrors({});
    setIsFormDialogOpen(true);
  };

  const openDeleteDialog = (setting: DepartmentProductSettings) => {
    setDeletingSetting(setting);
    setIsDeleteDialogOpen(true);
  };

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.department_id) {
      newErrors.department_id = 'Seleccione o departamento';
    }
    if (!formData.product_id) {
      newErrors.product_id = 'Seleccione o produto';
    }
    if (settingExists(formData.department_id, formData.product_id)) {
      newErrors.product_id = 'Já existe configuração para este produto neste departamento';
    }
    if (!formData.stock_minimum || parseInt(formData.stock_minimum) < 0) {
      newErrors.stock_minimum = 'Mínimo deve ser >= 0';
    }
    if (!formData.stock_maximum || parseInt(formData.stock_maximum) <= 0) {
      newErrors.stock_maximum = 'Máximo deve ser > 0';
    }
    if (parseInt(formData.stock_maximum) <= parseInt(formData.stock_minimum)) {
      newErrors.stock_maximum = 'Máximo deve ser maior que mínimo';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async () => {
    if (!validateForm()) return;

    setIsSubmitting(true);
    try {
      const department = departments.find(d => d.id === formData.department_id);
      const product = products.find(p => p.id === formData.product_id);

      if (editingSetting) {
        // Update existing setting
        setSettings(prev => prev.map(s => 
          s.id === editingSetting.id 
            ? { 
                ...s, 
                stock_minimum: parseInt(formData.stock_minimum),
                stock_maximum: parseInt(formData.stock_maximum),
                updated_at: new Date().toISOString() 
              }
            : s
        ));

        toast({
          title: 'Configuração actualizada',
          description: `Limites de ${product?.name} em ${department?.name} actualizados.`,
        });
      } else {
        // Create new setting
        const newSetting: DepartmentProductSettings = {
          id: crypto.randomUUID(),
          department_id: formData.department_id,
          department_name: department?.name,
          product_id: formData.product_id,
          product_name: product?.name,
          stock_minimum: parseInt(formData.stock_minimum),
          stock_maximum: parseInt(formData.stock_maximum),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        setSettings(prev => [newSetting, ...prev]);

        toast({
          title: 'Configuração criada',
          description: `Limites definidos para ${product?.name} em ${department?.name}.`,
        });
      }

      setIsFormDialogOpen(false);
    } catch (error) {
      toast({
        title: 'Erro',
        description: 'Não foi possível guardar a configuração.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingSetting) return;

    setIsSubmitting(true);
    try {
      setSettings(prev => prev.filter(s => s.id !== deletingSetting.id));

      toast({
        title: 'Configuração removida',
        description: 'Os limites de stock foram removidos.',
      });

      setIsDeleteDialogOpen(false);
    } catch (error) {
      toast({
        title: 'Erro',
        description: 'Não foi possível remover a configuração.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Settings className="h-6 w-6" />
            Stock Mínimo/Máximo por Departamento
          </h1>
          <p className="text-muted-foreground">
            Defina limites de stock diferentes para cada produto em cada departamento
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={loadData} variant="outline" size="icon">
            <RefreshCw className="h-4 w-4" />
          </Button>
          <Button onClick={openCreateDialog} className="gap-2">
            <Plus className="h-4 w-4" />
            Nova Configuração
          </Button>
        </div>
      </div>

      {/* Info Alert */}
      <Alert>
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription>
          <strong>Importante:</strong> Cada departamento pode ter limites de stock diferentes para o mesmo produto. 
          Por exemplo, o Armazém Central pode ter mínimo de 100 unidades de Paracetamol, 
          enquanto o Laboratório pode ter mínimo de apenas 10 unidades.
        </AlertDescription>
      </Alert>

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Pesquisar por produto ou departamento..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            <Combobox
              options={[{ value: '', label: 'Todos os departamentos' }, ...departmentOptions]}
              value={filterDepartment}
              onValueChange={setFilterDepartment}
              placeholder="Filtrar por departamento..."
              searchPlaceholder="Pesquisar..."
              emptyText="Nenhum departamento encontrado."
            />
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Departamento</TableHead>
                <TableHead>Produto</TableHead>
                <TableHead className="text-center">
                  <div className="flex items-center justify-center gap-1">
                    <TrendingDown className="h-4 w-4 text-destructive" />
                    Mínimo
                  </div>
                </TableHead>
                <TableHead className="text-center">
                  <div className="flex items-center justify-center gap-1">
                    <TrendingUp className="h-4 w-4 text-success" />
                    Máximo
                  </div>
                </TableHead>
                <TableHead className="text-right">Acções</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell><Skeleton className="h-6 w-32" /></TableCell>
                    <TableCell><Skeleton className="h-6 w-40" /></TableCell>
                    <TableCell><Skeleton className="h-6 w-16 mx-auto" /></TableCell>
                    <TableCell><Skeleton className="h-6 w-16 mx-auto" /></TableCell>
                    <TableCell><Skeleton className="h-6 w-20 ml-auto" /></TableCell>
                  </TableRow>
                ))
              ) : filteredSettings.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-32 text-center text-muted-foreground">
                    {searchQuery || filterDepartment 
                      ? 'Nenhuma configuração encontrada.' 
                      : 'Nenhuma configuração cadastrada. Clique em "Nova Configuração" para começar.'}
                  </TableCell>
                </TableRow>
              ) : (
                filteredSettings.map((setting) => (
                  <TableRow key={setting.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-muted-foreground" />
                        <span className="font-medium">{setting.department_name}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Package className="h-4 w-4 text-muted-foreground" />
                        {setting.product_name}
                      </div>
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant="outline" className="border-destructive text-destructive">
                        {setting.stock_minimum}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant="outline" className="border-success text-success">
                        {setting.stock_maximum}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openEditDialog(setting)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openDeleteDialog(setting)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Form Dialog */}
      <Dialog open={isFormDialogOpen} onOpenChange={setIsFormDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingSetting ? 'Editar Configuração' : 'Nova Configuração'}
            </DialogTitle>
            <DialogDescription>
              Defina os limites de stock mínimo e máximo para um produto num departamento específico.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Departamento *</Label>
              <Combobox
                options={departmentOptions}
                value={formData.department_id}
                onValueChange={(val) => setFormData(prev => ({ ...prev, department_id: val }))}
                placeholder="Seleccione o departamento..."
                disabled={!!editingSetting}
              />
              {errors.department_id && (
                <p className="text-sm text-destructive">{errors.department_id}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Produto *</Label>
              <Combobox
                options={productOptions}
                value={formData.product_id}
                onValueChange={(val) => setFormData(prev => ({ ...prev, product_id: val }))}
                placeholder="Seleccione o produto..."
                disabled={!!editingSetting}
              />
              {errors.product_id && (
                <p className="text-sm text-destructive">{errors.product_id}</p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Stock Mínimo *</Label>
                <Input
                  type="number"
                  min="0"
                  value={formData.stock_minimum}
                  onChange={(e) => setFormData(prev => ({ ...prev, stock_minimum: e.target.value }))}
                  placeholder="Ex: 10"
                />
                {errors.stock_minimum && (
                  <p className="text-sm text-destructive">{errors.stock_minimum}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Stock Máximo *</Label>
                <Input
                  type="number"
                  min="1"
                  value={formData.stock_maximum}
                  onChange={(e) => setFormData(prev => ({ ...prev, stock_maximum: e.target.value }))}
                  placeholder="Ex: 100"
                />
                {errors.stock_maximum && (
                  <p className="text-sm text-destructive">{errors.stock_maximum}</p>
                )}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsFormDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSubmit} disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {editingSetting ? 'Guardar' : 'Criar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Dialog */}
      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover Configuração</AlertDialogTitle>
            <AlertDialogDescription>
              Tem a certeza que deseja remover os limites de stock de{' '}
              <strong>{deletingSetting?.product_name}</strong> em{' '}
              <strong>{deletingSetting?.department_name}</strong>?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={isSubmitting}
            >
              {isSubmitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
