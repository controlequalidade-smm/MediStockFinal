// ============================================
// MediStock - Página de Saídas de Stock
// FONTE ÚNICA DE VERDADE: Supabase
// ============================================

import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { MovementType, Batch } from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import { 
  createMovementAsync,
  getProductsAsync,
  getBatchesAsync,
  getDepartmentsAsync,
} from '@/lib/stockStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Combobox, ComboboxOption } from '@/components/ui/combobox';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import {
  TrendingDown,
  Package,
  Hash,
  Save,
  ArrowLeft,
  Loader2,
  AlertTriangle,
  AlertCircle,
} from 'lucide-react';
import { canAdjustStock } from '@/lib/permissions';

interface Product {
  id: string;
  name: string;
  code: string;
}

interface Department {
  id: string;
  name: string;
}

const EXIT_TYPES: { value: MovementType; label: string; description: string }[] = [
  { value: 'consumption', label: 'Consumo', description: 'Consumo interno do departamento' },
  { value: 'breakage', label: 'Quebra', description: 'Produto danificado ou expirado' },
  { value: 'adjustment_negative', label: 'Ajuste Negativo', description: 'Correcção de inventário' },
];

export default function StockExitPage() {
  const navigate = useNavigate();
  const { user, hasRole } = useAuth();
  const { toast } = useToast();
  const isManager = user?.role === 'manager';
  const isDepartmentTechnician = user?.role === 'department_technician';
  const allowAdjustStock = canAdjustStock(user?.role);
  
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Data from Supabase
  const [products, setProducts] = useState<Product[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  
  const [formData, setFormData] = useState({
    type: '' as MovementType | '',
    product_id: '',
    batch_id: '',
    quantity: '',
    department_id: '',
    notes: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Determine user's department
  const isAdmin = hasRole(['super_admin', 'admin']);
  const userDepartmentId = user?.primary_department_id || (user?.department_ids?.[0]) || null;
  
  // Load data from Supabase
  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true);
      setError(null);
      
      try {
        const [productsData, departmentsData] = await Promise.all([
          getProductsAsync(),
          getDepartmentsAsync(),
        ]);
        
        setProducts(productsData.map(p => ({
          id: p.id,
          name: p.name,
          code: p.code,
        })));
        setDepartments(departmentsData);
        
        // Set default department
        if (isDepartmentTechnician && userDepartmentId) {
          setFormData(prev => ({ ...prev, department_id: userDepartmentId }));
        } else if (!isAdmin && userDepartmentId) {
          setFormData(prev => ({ ...prev, department_id: userDepartmentId }));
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
  }, [isAdmin, userDepartmentId]);

  // Load batches when product changes
  useEffect(() => {
    const loadBatches = async () => {
      if (!formData.product_id) {
        setBatches([]);
        return;
      }
      
      try {
        const batchesData = await getBatchesAsync(formData.product_id);
        setBatches(batchesData.filter(b => b.quantity > 0));
      } catch (err) {
        console.error('Error loading batches:', err);
      }
    };
    
    loadBatches();
  }, [formData.product_id]);

  const selectedBatch = batches.find(b => b.id === formData.batch_id);
  const requestedQuantity = parseInt(formData.quantity) || 0;
  const exceedsStock = selectedBatch && requestedQuantity > selectedBatch.quantity;

  // Combobox options
  const availableExitTypes = EXIT_TYPES.filter((exitType) =>
    exitType.value === 'adjustment_negative' ? allowAdjustStock : true
  );

  const exitTypeOptions: ComboboxOption[] = availableExitTypes.map(type => ({
    value: type.value,
    label: type.label,
    description: type.description,
  }));

  const productOptions: ComboboxOption[] = products.map(product => ({
    value: product.id,
    label: product.name,
    description: product.code,
    icon: <Package className="h-4 w-4 text-muted-foreground" />,
  }));

  const batchOptions: ComboboxOption[] = batches.map(batch => ({
    value: batch.id,
    label: `${batch.batch_number} - ${batch.product_name || ''}`,
    description: `Stock: ${batch.quantity}`,
    icon: <Hash className="h-4 w-4 text-muted-foreground" />,
  }));

  const departmentOptions: ComboboxOption[] = departments.map(dept => ({
    value: dept.id,
    label: dept.name,
  }));

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.type || !availableExitTypes.some((exitType) => exitType.value === formData.type)) {
      newErrors.type = 'Seleccione o tipo de saída';
    }
    if (!formData.product_id) {
      newErrors.product_id = 'Seleccione o produto';
    }
    if (!formData.batch_id) {
      newErrors.batch_id = 'Seleccione o lote';
    }
    if (!formData.quantity || requestedQuantity <= 0) {
      newErrors.quantity = 'Quantidade deve ser maior que zero';
    }
    if (exceedsStock) {
      newErrors.quantity = `Quantidade excede o stock disponível (${selectedBatch?.quantity})`;
    }
    if (!formData.notes?.trim()) {
      newErrors.notes = 'Motivo da saída é obrigatório';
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
      await createMovementAsync({
        type: formData.type as MovementType,
        batch_id: formData.batch_id,
        product_id: formData.product_id,
        quantity: requestedQuantity,
        unit_cost: selectedBatch?.unit_cost || 0,
        department_id: formData.department_id,
        user_id: user.id,
        notes: formData.notes,
      });

      toast({
        title: 'Saída registada',
        description: `Foram removidas ${formData.quantity} unidades.`,
      });

      navigate('/movements');
    } catch (err) {
      console.error('Error registering exit:', err);
      toast({
        title: 'Erro',
        description: 'Não foi possível registar a saída. Tente novamente.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => ({
      ...prev,
      [field]: value,
      ...(field === 'product_id' ? { batch_id: '' } : {}),
    }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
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
      <div className="max-w-2xl mx-auto space-y-6">
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            O perfil Gestor é apenas de leitura e não pode registar saídas de stock.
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
      <div className="max-w-2xl mx-auto space-y-6">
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

  if (!isAdmin && !userDepartmentId) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Acesso Negado</AlertTitle>
          <AlertDescription>
            Não tem um departamento atribuído. Contacte o administrador.
          </AlertDescription>
        </Alert>
        <Button variant="outline" onClick={() => navigate(-1)}>
          <ArrowLeft className="h-5 w-5 mr-2" />
          Voltar
        </Button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <TrendingDown className="h-6 w-6 text-destructive" />
            Registar Saída de Stock
          </h1>
          <p className="text-muted-foreground">
            Consumo, quebras ou ajustes negativos
          </p>
        </div>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit}>
        <Card>
          <CardHeader>
            <CardTitle>Dados da Saída</CardTitle>
            <CardDescription>
              Preencha todos os campos obrigatórios. O motivo é sempre necessário.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Exit Type */}
            <div className="space-y-2">
              <Label htmlFor="type">Tipo de Saída *</Label>
              <Combobox
                options={exitTypeOptions}
                value={formData.type}
                onValueChange={(value) => handleInputChange('type', value)}
                placeholder="Pesquisar tipo de saída..."
                searchPlaceholder="Pesquisar..."
                emptyText="Nenhum tipo encontrado."
                error={!!errors.type}
              />
              {errors.type && (
                <p className="text-sm text-destructive">{errors.type}</p>
              )}
            </div>

            {/* Department */}
            <div className="space-y-2">
              <Label htmlFor="department_id">Departamento *</Label>
              <Combobox
                options={departmentOptions}
                value={formData.department_id}
                onValueChange={(value) => handleInputChange('department_id', value)}
                placeholder="Seleccionar departamento..."
                searchPlaceholder="Pesquisar..."
                emptyText="Nenhum departamento encontrado."
                disabled={!isAdmin || isDepartmentTechnician}
                error={!!errors.department_id}
              />
              {errors.department_id && (
                <p className="text-sm text-destructive">{errors.department_id}</p>
              )}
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

            {/* Batch */}
            <div className="space-y-2">
              <Label htmlFor="batch_id">Lote *</Label>
              <Combobox
                options={batchOptions}
                value={formData.batch_id}
                onValueChange={(value) => handleInputChange('batch_id', value)}
                placeholder={formData.product_id ? "Pesquisar lote..." : "Seleccione primeiro um produto"}
                searchPlaceholder="Digite para pesquisar..."
                emptyText="Nenhum lote com stock disponível."
                disabled={!formData.product_id}
                error={!!errors.batch_id}
              />
              {errors.batch_id && (
                <p className="text-sm text-destructive">{errors.batch_id}</p>
              )}
            </div>

            {/* Selected batch info */}
            {selectedBatch && (
              <Alert variant={exceedsStock ? 'destructive' : 'default'}>
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>Lote {selectedBatch.batch_number}</AlertTitle>
                <AlertDescription>
                  Stock disponível: <strong>{selectedBatch.quantity}</strong> unidades
                  <br />
                  {selectedBatch.expiry_date && (
                    <>Validade: <strong>{selectedBatch.expiry_date}</strong></>
                  )}
                  {exceedsStock && (
                    <p className="mt-2 font-semibold">
                      ⚠️ A quantidade solicitada excede o stock disponível!
                    </p>
                  )}
                </AlertDescription>
              </Alert>
            )}

            {/* Quantity */}
            <div className="space-y-2">
              <Label htmlFor="quantity">Quantidade *</Label>
              <Input
                id="quantity"
                type="number"
                min="1"
                max={selectedBatch?.quantity}
                placeholder="Digite a quantidade"
                value={formData.quantity}
                onChange={(e) => handleInputChange('quantity', e.target.value)}
                className={errors.quantity ? 'border-destructive' : ''}
              />
              {errors.quantity && (
                <p className="text-sm text-destructive">{errors.quantity}</p>
              )}
              {selectedBatch && !exceedsStock && requestedQuantity > 0 && (
                <p className="text-sm text-muted-foreground">
                  Após saída: {selectedBatch.quantity - requestedQuantity} unidades
                </p>
              )}
            </div>

            {/* Notes (Required for exits) */}
            <div className="space-y-2">
              <Label htmlFor="notes">Motivo da Saída *</Label>
              <Textarea
                id="notes"
                placeholder="Ex: Consumo para paciente, produto danificado na embalagem..."
                value={formData.notes}
                onChange={(e) => handleInputChange('notes', e.target.value)}
                rows={3}
                className={errors.notes ? 'border-destructive' : ''}
              />
              {errors.notes && (
                <p className="text-sm text-destructive">{errors.notes}</p>
              )}
              <p className="text-xs text-muted-foreground">
                O motivo é obrigatório para todas as saídas de stock.
              </p>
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
                disabled={isSubmitting || !!exceedsStock}
                variant="destructive"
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
                    Registar Saída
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
