// ============================================
// MediStock - Página de Entradas de Stock
// FONTE ÚNICA DE VERDADE: Supabase
// ============================================

import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { MovementType } from '@/types';
import { 
  registerPurchaseAsync, 
  createMovementAsync,
  getProductsAsync,
  getBatchesAsync,
  getDepartmentsAsync,
  getSuppliersAsync,
} from '@/lib/stockStore';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Combobox, ComboboxOption } from '@/components/ui/combobox';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import {
  TrendingUp,
  Package,
  Hash,
  Save,
  ArrowLeft,
  Loader2,
  AlertCircle,
  Building2,
  DollarSign,
} from 'lucide-react';
import { canAdjustStock, canCreateBatch } from '@/lib/permissions';

interface Product {
  id: string;
  name: string;
  code: string;
  unit_of_measure: string;
}

interface Batch {
  id: string;
  batch_number: string;
  product_id: string;
  expiry_date: string | null;
}

interface Supplier {
  id: string;
  name: string;
  contact_name: string | null;
}

interface Department {
  id: string;
  name: string;
}

const ENTRY_TYPES: { value: MovementType; label: string; description: string; requiresSupplier: boolean }[] = [
  { value: 'purchase', label: 'Compra', description: 'Entrada por compra a fornecedor', requiresSupplier: true },
  { value: 'return', label: 'Devolução', description: 'Devolução de departamento', requiresSupplier: false },
  { value: 'adjustment_positive', label: 'Ajuste Positivo', description: 'Correcção de inventário', requiresSupplier: false },
];

export default function StockEntryPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const isManager = user?.role === 'manager';
  const isDepartmentTechnician = user?.role === 'department_technician';
  const allowAdjustStock = canAdjustStock(user?.role);
  const allowCreateBatch = canCreateBatch(user?.role);

  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createNewBatch, setCreateNewBatch] = useState(false);
  
  // Data from Supabase
  const [products, setProducts] = useState<Product[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  
  const [formData, setFormData] = useState({
    type: '' as MovementType | '',
    product_id: '',
    batch_id: '',
    new_batch_number: '',
    new_expiry_date: '',
    quantity: '',
    unit_cost: '',
    supplier_id: '',
    department_id: '',
    notes: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Load data from Supabase
  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true);
      setError(null);
      
      try {
        const [productsData, suppliersData, departmentsData] = await Promise.all([
          getProductsAsync(),
          getSuppliersAsync(),
          getDepartmentsAsync(),
        ]);
        
        setProducts(productsData.map(p => ({
          id: p.id,
          name: p.name,
          code: p.code,
          unit_of_measure: p.unit_of_measure,
        })));
        setSuppliers(suppliersData);
        setDepartments(departmentsData);
        
        // Default department
        if (isDepartmentTechnician && user?.primary_department_id) {
          setFormData(prev => ({ ...prev, department_id: user.primary_department_id }));
        } else if (departmentsData.length > 0) {
          setFormData(prev => ({ ...prev, department_id: departmentsData[0].id }));
        }
      } catch (err) {
        console.error('Error loading data:', err);
        setError('Não foi possível carregar os dados. Verifique a conexão.');
      } finally {
        setIsLoading(false);
      }
    };
    
    loadData();
  }, []);

  // Load batches when product changes
  useEffect(() => {
    const loadBatches = async () => {
      if (!formData.product_id) {
        setBatches([]);
        return;
      }
      
      try {
        const batchesData = await getBatchesAsync(formData.product_id);
        setBatches(batchesData.map(b => ({
          id: b.id,
          batch_number: b.batch_number,
          product_id: b.product_id,
          expiry_date: b.expiry_date,
        })));
      } catch (err) {
        console.error('Error loading batches:', err);
      }
    };
    
    loadBatches();
  }, [formData.product_id]);

  useEffect(() => {
    if (!allowCreateBatch && createNewBatch) {
      setCreateNewBatch(false);
    }
  }, [allowCreateBatch, createNewBatch]);

  const _selectedProduct = products.find(p => p.id === formData.product_id);
  const availableEntryTypes = ENTRY_TYPES.filter((entryType) =>
    entryType.value === 'adjustment_positive' ? allowAdjustStock : true
  );
  const selectedEntryType = availableEntryTypes.find(t => t.value === formData.type);

  // Combobox options
  const entryTypeOptions: ComboboxOption[] = availableEntryTypes.map(type => ({
    value: type.value,
    label: type.label,
    description: type.description,
  }));

  const productOptions: ComboboxOption[] = products.map(product => ({
    value: product.id,
    label: product.name,
    description: `${product.code} • ${product.unit_of_measure}`,
    icon: <Package className="h-4 w-4 text-muted-foreground" />,
  }));

  const batchOptions: ComboboxOption[] = batches.map(batch => ({
    value: batch.id,
    label: batch.batch_number,
    description: batch.expiry_date ? `Val: ${batch.expiry_date}` : 'Sem validade',
    icon: <Hash className="h-4 w-4 text-muted-foreground" />,
  }));

  const supplierOptions: ComboboxOption[] = suppliers.map(supplier => ({
    value: supplier.id,
    label: supplier.name,
    description: supplier.contact_name || undefined,
    icon: <Building2 className="h-4 w-4 text-muted-foreground" />,
  }));

  const departmentOptions: ComboboxOption[] = departments.map(dept => ({
    value: dept.id,
    label: dept.name,
  }));

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.type || !availableEntryTypes.some((entryType) => entryType.value === formData.type)) {
      newErrors.type = 'Seleccione o tipo de entrada';
    }
    if (!formData.product_id) {
      newErrors.product_id = 'Seleccione o produto';
    }
    
    if (createNewBatch) {
      if (!formData.new_batch_number.trim()) {
        newErrors.new_batch_number = 'Digite o número do lote';
      }
    } else {
      if (!formData.batch_id) {
        newErrors.batch_id = 'Seleccione o lote ou crie um novo';
      }
    }

    if (!formData.quantity || parseInt(formData.quantity) <= 0) {
      newErrors.quantity = 'Quantidade deve ser maior que zero';
    }
    
    if (!formData.unit_cost || parseFloat(formData.unit_cost) <= 0) {
      newErrors.unit_cost = 'Preço deve ser maior que zero';
    }

    if (selectedEntryType?.requiresSupplier && !formData.supplier_id) {
      newErrors.supplier_id = 'Seleccione o fornecedor';
    }

    if (!formData.department_id) {
      newErrors.department_id = 'Seleccione o departamento';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm() || !user) {
      return;
    }

    setIsSubmitting(true);

    try {
      if (formData.type === 'purchase') {
        const result = await registerPurchaseAsync({
          product_id: formData.product_id,
          batch_id: createNewBatch ? undefined : formData.batch_id,
          new_batch: createNewBatch ? {
            batch_number: formData.new_batch_number,
            expiry_date: formData.new_expiry_date || undefined,
          } : undefined,
          quantity: parseInt(formData.quantity),
          unit_cost: parseFloat(formData.unit_cost),
          supplier_id: formData.supplier_id || undefined,
          department_id: formData.department_id,
          user_id: user.id,
          notes: formData.notes || undefined,
        });

        toast({
          title: 'Compra registada com sucesso',
          description: `${formData.quantity} unidades adicionadas ao lote ${result.batch.batch_number}.`,
        });
      } else {
        if (!formData.batch_id) {
          throw new Error('Para devoluções e ajustes, seleccione um lote existente');
        }

        await createMovementAsync({
          type: formData.type as MovementType,
          batch_id: formData.batch_id,
          product_id: formData.product_id,
          quantity: parseInt(formData.quantity),
          unit_cost: parseFloat(formData.unit_cost),
          department_id: formData.department_id,
          user_id: user.id,
          notes: formData.notes || undefined,
        });

        toast({
          title: 'Entrada registada com sucesso',
          description: `${formData.quantity} unidades adicionadas.`,
        });
      }

      navigate('/movements');
    } catch (err) {
      console.error('Error registering entry:', err);
      toast({
        title: 'Erro',
        description: err instanceof Error ? err.message : 'Não foi possível registar a entrada.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => {
      const updates: Record<string, string> = { [field]: value };
      
      if (field === 'product_id') {
        updates.batch_id = '';
      }
      
      return { ...prev, ...updates };
    });
    
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  const totalValue = formData.quantity && formData.unit_cost
    ? parseInt(formData.quantity) * parseFloat(formData.unit_cost)
    : 0;

  if (isLoading) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <Skeleton className="h-8 w-64" />
        <Card>
          <CardContent className="p-6 space-y-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isManager) {
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            O perfil Gestor é apenas de leitura e não pode registar entradas de stock.
          </AlertDescription>
        </Alert>
        <Button variant="outline" onClick={() => navigate(-1)}>
          <ArrowLeft className="h-5 w-5 mr-2" />
          Voltar
        </Button>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
        <Button variant="outline" onClick={() => navigate(-1)}>
          <ArrowLeft className="h-5 w-5 mr-2" />
          Voltar
        </Button>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <TrendingUp className="h-6 w-6 text-success" />
            Registar Entrada de Stock
          </h1>
          <p className="text-muted-foreground">
            Compras, devoluções ou ajustes positivos
          </p>
        </div>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit}>
        <Card>
          <CardHeader>
            <CardTitle>Dados da Entrada</CardTitle>
            <CardDescription>
              Preencha todos os campos obrigatórios (*) para registar a entrada
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Row 1: Entry Type & Department */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="type">Tipo de Entrada *</Label>
                <Combobox
                  options={entryTypeOptions}
                  value={formData.type}
                  onValueChange={(value) => handleInputChange('type', value)}
                  placeholder="Seleccionar tipo..."
                  searchPlaceholder="Pesquisar..."
                  emptyText="Nenhum tipo encontrado."
                  error={!!errors.type}
                />
                {errors.type && (
                  <p className="text-sm text-destructive">{errors.type}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="department_id">Departamento Destino *</Label>
                <Combobox
                  options={departmentOptions}
                  value={formData.department_id}
                  onValueChange={(value) => handleInputChange('department_id', value)}
                  placeholder="Seleccionar departamento..."
                  searchPlaceholder="Pesquisar..."
                  emptyText="Nenhum departamento encontrado."
                  disabled={isDepartmentTechnician}
                  error={!!errors.department_id}
                />
                {errors.department_id && (
                  <p className="text-sm text-destructive">{errors.department_id}</p>
                )}
              </div>
            </div>

            {/* Product */}
            <div className="space-y-2">
              <Label htmlFor="product_id">Produto *</Label>
              <Combobox
                options={productOptions}
                value={formData.product_id}
                onValueChange={(value) => handleInputChange('product_id', value)}
                placeholder="Pesquisar produto..."
                searchPlaceholder="Digite para pesquisar..."
                emptyText="Nenhum produto encontrado."
                error={!!errors.product_id}
              />
              {errors.product_id && (
                <p className="text-sm text-destructive">{errors.product_id}</p>
              )}
            </div>

            {/* Supplier (only for purchases) */}
            {selectedEntryType?.requiresSupplier && (
              <div className="space-y-2">
                <Label htmlFor="supplier_id">Fornecedor *</Label>
                <Combobox
                  options={supplierOptions}
                  value={formData.supplier_id}
                  onValueChange={(value) => handleInputChange('supplier_id', value)}
                  placeholder="Pesquisar fornecedor..."
                  searchPlaceholder="Digite para pesquisar..."
                  emptyText="Nenhum fornecedor encontrado."
                  error={!!errors.supplier_id}
                />
                {errors.supplier_id && (
                  <p className="text-sm text-destructive">{errors.supplier_id}</p>
                )}
              </div>
            )}

            {/* Batch selection */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Label>Lote</Label>
                <div className="flex items-center gap-2">
                  <Switch
                    id="createNewBatch"
                    checked={createNewBatch}
                    onCheckedChange={setCreateNewBatch}
                    disabled={!allowCreateBatch}
                  />
                  <Label htmlFor="createNewBatch" className="text-sm text-muted-foreground">
                    Criar novo lote
                  </Label>
                </div>
              </div>

              {createNewBatch ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="new_batch_number">Número do Lote *</Label>
                    <Input
                      id="new_batch_number"
                      placeholder="Ex: LOT-2024-001"
                      value={formData.new_batch_number}
                      onChange={(e) => handleInputChange('new_batch_number', e.target.value)}
                      className={errors.new_batch_number ? 'border-destructive' : ''}
                    />
                    {errors.new_batch_number && (
                      <p className="text-sm text-destructive">{errors.new_batch_number}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="new_expiry_date">Data de Validade</Label>
                    <Input
                      id="new_expiry_date"
                      type="date"
                      value={formData.new_expiry_date}
                      onChange={(e) => handleInputChange('new_expiry_date', e.target.value)}
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <Combobox
                    options={batchOptions}
                    value={formData.batch_id}
                    onValueChange={(value) => handleInputChange('batch_id', value)}
                    placeholder={formData.product_id ? "Seleccionar lote..." : "Primeiro seleccione produto"}
                    searchPlaceholder="Pesquisar..."
                    emptyText="Nenhum lote encontrado."
                    disabled={!formData.product_id}
                    error={!!errors.batch_id}
                  />
                  {errors.batch_id && (
                    <p className="text-sm text-destructive">{errors.batch_id}</p>
                  )}
                </div>
              )}
            </div>

            {/* Quantity and Price */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="quantity">Quantidade *</Label>
                <Input
                  id="quantity"
                  type="number"
                  min="1"
                  placeholder="Digite a quantidade"
                  value={formData.quantity}
                  onChange={(e) => handleInputChange('quantity', e.target.value)}
                  className={errors.quantity ? 'border-destructive' : ''}
                />
                {errors.quantity && (
                  <p className="text-sm text-destructive">{errors.quantity}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="unit_cost">Preço Unitário (MZN) *</Label>
                <div className="relative">
                  <DollarSign className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="unit_cost"
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="0.00"
                    value={formData.unit_cost}
                    onChange={(e) => handleInputChange('unit_cost', e.target.value)}
                    className={`pl-9 ${errors.unit_cost ? 'border-destructive' : ''}`}
                  />
                </div>
                {errors.unit_cost && (
                  <p className="text-sm text-destructive">{errors.unit_cost}</p>
                )}
              </div>
            </div>

            {/* Total */}
            {totalValue > 0 && (
              <div className="p-4 bg-muted rounded-lg">
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Valor Total:</span>
                  <span className="text-xl font-bold">
                    {totalValue.toLocaleString('pt-MZ', { style: 'currency', currency: 'MZN' })}
                  </span>
                </div>
              </div>
            )}

            {/* Notes */}
            <div className="space-y-2">
              <Label htmlFor="notes">Notas</Label>
              <Textarea
                id="notes"
                placeholder="Observações adicionais..."
                value={formData.notes}
                onChange={(e) => handleInputChange('notes', e.target.value)}
                rows={3}
              />
            </div>

            {/* Actions */}
            <div className="flex gap-4 pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate(-1)}
                disabled={isSubmitting}
                className="flex-1"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="flex-1 gap-2"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    A processar...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    Registar Entrada
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
