// ============================================
// MediStock - Página de Gestão de Produtos
// Integrado com Supabase
// ============================================

import { useState, useEffect } from 'react';
import { Plus, Search, Edit, Trash2, Package } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Combobox } from '@/components/ui/combobox';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { canCreateProduct, canDeleteProduct, canEditProduct } from '@/lib/permissions';

interface Product {
  id: string;
  name: string;
  sku: string | null;
  description: string | null;
  category_id: string | null;
  supplier_id: string | null;
  unit: string | null;
  unit_price: number | null;
  min_stock: number | null;
  max_stock: number | null;
  current_stock: number | null;
  created_at: string;
  updated_at: string;
  categories?: { name: string } | null;
}

interface Category {
  id: string;
  name: string;
}

interface ProductFormData {
  name: string;
  sku: string;
  description: string;
  category_id: string;
  unit: string;
}

const emptyForm: ProductFormData = {
  name: '',
  sku: '',
  description: '',
  category_id: '',
  unit: 'un',
};

const unitsOfMeasure = ['un', 'cx', 'fr', 'amp', 'cp', 'ml', 'L', 'kg', 'g'];

export default function ProductsPage() {
  const { user } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [formData, setFormData] = useState<ProductFormData>(emptyForm);

  const role = user?.role;
  const canCreate = canCreateProduct(role);
  const canEditMetadata = canEditProduct(role);
  const canDelete = canDeleteProduct(role);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setIsLoading(true);
    try {
      const [prodRes, catRes] = await Promise.all([
        supabase.from('products').select('*, categories(name)').order('name'),
        supabase.from('categories').select('id, name').order('name'),
      ]);
      if (prodRes.error) throw prodRes.error;
      if (catRes.error) throw catRes.error;
      setProducts(prodRes.data || []);
      setCategories(catRes.data || []);
    } catch (error) {
      console.error('Error loading products:', error);
      toast({ title: 'Erro', description: 'Não foi possível carregar os produtos.', variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  }

  const categoryOptions = categories.map((c) => ({ value: c.id, label: c.name }));
  const unitOptions = unitsOfMeasure.map((u) => ({ value: u, label: u }));

  const filteredProducts = products.filter((p) => {
    const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.sku?.toLowerCase().includes(searchTerm.toLowerCase()) ?? false);
    const matchesCategory = !categoryFilter || p.category_id === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  const handleCreate = () => { setSelectedProduct(null); setFormData(emptyForm); setIsDialogOpen(true); };
  const handleEdit = (product: Product) => {
    if (!canEditMetadata) {
      toast({ title: 'Acesso negado', description: 'Apenas Super Admin pode editar metadados do produto.', variant: 'destructive' });
      return;
    }
    setSelectedProduct(product);
    setFormData({ name: product.name, sku: product.sku || '', description: product.description || '', category_id: product.category_id || '', unit: product.unit || 'un' });
    setIsDialogOpen(true);
  };
  const handleDelete = (product: Product) => { setSelectedProduct(product); setIsDeleteDialogOpen(true); };

  const confirmDelete = async () => {
    if (!selectedProduct) return;
    if (!canDelete) {
      toast({ title: 'Acesso negado', description: 'Apenas Super Admin pode remover produtos.', variant: 'destructive' });
      return;
    }
    try {
      const { error } = await supabase.from('products').delete().eq('id', selectedProduct.id);
      if (error) throw error;
      setProducts(products.filter((p) => p.id !== selectedProduct.id));
      toast({ title: 'Produto removido', description: `${selectedProduct.name} foi removido.` });
    } catch (error) {
      toast({ title: 'Erro', description: 'Não foi possível remover o produto.', variant: 'destructive' });
    } finally {
      setIsDeleteDialogOpen(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (selectedProduct) {
        if (!canEditMetadata) {
          toast({ title: 'Acesso negado', description: 'Apenas Super Admin pode editar metadados do produto.', variant: 'destructive' });
          return;
        }
        const { error } = await supabase.rpc('rpc_superadmin_update_product_metadata', {
          _product_id: selectedProduct.id,
          _name: formData.name,
          _description: formData.description || null,
          _unit_of_measure: formData.unit,
          _category_id: formData.category_id || null,
          _sku: formData.sku.trim() ? formData.sku.trim() : null,
        });
        if (error) throw error;
        const { data, error: refetchError } = await supabase
          .from('products')
          .select('*, categories(name)')
          .eq('id', selectedProduct.id)
          .single();
        if (refetchError) throw refetchError;
        setProducts(products.map((p) => p.id === selectedProduct.id ? data : p));
        toast({ title: 'Produto actualizado', description: `${formData.name} foi actualizado.` });
      } else {
        const { data, error } = await supabase.from('products').insert({
          name: formData.name, sku: formData.sku || null, description: formData.description || null,
          category_id: formData.category_id || null, unit: formData.unit,
        }).select('*, categories(name)').single();
        if (error) throw error;
        setProducts([...products, data]);
        toast({ title: 'Produto criado', description: `${formData.name} foi adicionado.` });
      }
      setIsDialogOpen(false);
    } catch (error) {
      if (selectedProduct) {
        toast({ title: 'Erro', description: 'Apenas Super Admin pode editar metadados do produto.', variant: 'destructive' });
      } else {
        toast({ title: 'Erro', description: 'Não foi possível guardar o produto.', variant: 'destructive' });
      }
    }
  };

  const tableColSpan = (canEditMetadata || canDelete) ? 6 : 5;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div><h1 className="text-2xl font-bold">Produtos</h1><p className="text-muted-foreground">Gestão do catálogo</p></div>
        {canCreate && <Button onClick={handleCreate} className="gap-2"><Plus className="h-4 w-4" />Novo Produto</Button>}
      </div>
      <Card><CardContent className="pt-6">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex-1 relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Pesquisar..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="pl-9" /></div>
          <div className="w-full sm:w-64"><Combobox options={[{ value: '', label: 'Todas' }, ...categoryOptions]} value={categoryFilter} onValueChange={setCategoryFilter} placeholder="Categoria" /></div>
        </div>
      </CardContent></Card>
      <Card><CardHeader><CardTitle className="flex items-center gap-2"><Package className="h-5 w-5" />Produtos ({filteredProducts.length})</CardTitle></CardHeader>
        <CardContent><Table><TableHeader><TableRow><TableHead>SKU</TableHead><TableHead>Nome</TableHead><TableHead>Categoria</TableHead><TableHead>Unidade</TableHead><TableHead>Stock</TableHead>{(canEditMetadata || canDelete) && <TableHead className="text-right">Acções</TableHead>}</TableRow></TableHeader>
          <TableBody>{isLoading ? <TableRow><TableCell colSpan={tableColSpan} className="text-center py-8">A carregar...</TableCell></TableRow> :
            filteredProducts.length === 0 ? <TableRow><TableCell colSpan={tableColSpan} className="text-center py-8 text-muted-foreground">Nenhum produto</TableCell></TableRow> :
            filteredProducts.map((p) => <TableRow key={p.id}><TableCell className="font-mono text-sm">{p.sku || '-'}</TableCell><TableCell className="font-medium">{p.name}</TableCell>
              <TableCell>{p.categories?.name || '-'}</TableCell><TableCell>{p.unit}</TableCell><TableCell>{p.current_stock ?? 0}</TableCell>
              {(canEditMetadata || canDelete) && <TableCell className="text-right"><div className="flex justify-end gap-1">{canEditMetadata && <Button variant="ghost" size="icon" onClick={() => handleEdit(p)}><Edit className="h-4 w-4" /></Button>}
                {canDelete && <Button variant="ghost" size="icon" onClick={() => handleDelete(p)}><Trash2 className="h-4 w-4 text-destructive" /></Button>}</div></TableCell>}</TableRow>)}</TableBody></Table></CardContent></Card>
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}><DialogContent><DialogHeader><DialogTitle>{selectedProduct ? 'Editar' : 'Novo'} Produto</DialogTitle></DialogHeader>
        <form onSubmit={handleSubmit}><div className="grid gap-4 py-4">
          <div className="grid grid-cols-2 gap-4"><div className="space-y-2"><Label>SKU</Label><Input value={formData.sku} onChange={(e) => setFormData({...formData, sku: e.target.value})} /></div>
            <div className="space-y-2"><Label>Unidade</Label><Combobox options={unitOptions} value={formData.unit} onValueChange={(v) => setFormData({...formData, unit: v})} /></div></div>
          <div className="space-y-2"><Label>Nome *</Label><Input value={formData.name} onChange={(e) => setFormData({...formData, name: e.target.value})} required /></div>
          <div className="space-y-2"><Label>Categoria</Label><Combobox options={categoryOptions} value={formData.category_id} onValueChange={(v) => setFormData({...formData, category_id: v})} /></div>
          <div className="space-y-2"><Label>Descrição</Label><Textarea value={formData.description} onChange={(e) => setFormData({...formData, description: e.target.value})} rows={2} /></div>
        </div><DialogFooter><Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)}>Cancelar</Button><Button type="submit">{selectedProduct ? 'Guardar' : 'Criar'}</Button></DialogFooter></form></DialogContent></Dialog>
      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Remover Produto</AlertDialogTitle>
        <AlertDialogDescription>Remover "{selectedProduct?.name}"?</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel>
        <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground">Remover</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </div>
  );
}
