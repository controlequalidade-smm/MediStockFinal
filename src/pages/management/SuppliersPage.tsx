// ============================================
// MediStock - Página de Gestão de Fornecedores
// Integrado com Supabase
// ============================================

import { useState, useEffect } from 'react';
import { Plus, Search, Edit, Trash2, Building2, Phone, Mail, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';

interface Supplier {
  id: string;
  name: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  created_at: string;
  updated_at: string;
}

interface SupplierFormData {
  name: string;
  contact_name: string;
  phone: string;
  email: string;
  address: string;
}

const initialFormData: SupplierFormData = { name: '', contact_name: '', phone: '', email: '', address: '' };

export default function SuppliersPage() {
  const { toast } = useToast();
  const { hasRole } = useAuth();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const canManage = hasRole(['super_admin', 'admin', 'pharmacy_manager']);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [isFormDialogOpen, setIsFormDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [deletingSupplier, setDeletingSupplier] = useState<Supplier | null>(null);
  const [formData, setFormData] = useState<SupplierFormData>(initialFormData);

  const loadSuppliers = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.from('suppliers').select('*').order('name');
      if (error) throw error;
      setSuppliers(data || []);
    } catch (error) {
      toast({ title: 'Erro', description: 'Não foi possível carregar os fornecedores.', variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { loadSuppliers(); }, []);

  const filteredSuppliers = suppliers.filter(s => s.name.toLowerCase().includes(searchQuery.toLowerCase()) || s.contact_name?.toLowerCase().includes(searchQuery.toLowerCase()));

  const openCreateDialog = () => { setEditingSupplier(null); setFormData(initialFormData); setIsFormDialogOpen(true); };
  const openEditDialog = (supplier: Supplier) => { setEditingSupplier(supplier); setFormData({ name: supplier.name, contact_name: supplier.contact_name || '', phone: supplier.phone || '', email: supplier.email || '', address: supplier.address || '' }); setIsFormDialogOpen(true); };
  const openDeleteDialog = (supplier: Supplier) => { setDeletingSupplier(supplier); setIsDeleteDialogOpen(true); };

  const handleSubmit = async () => {
    try {
      if (editingSupplier) {
        const { data, error } = await supabase.from('suppliers').update({ name: formData.name, contact_name: formData.contact_name || null, phone: formData.phone || null, email: formData.email || null, address: formData.address || null }).eq('id', editingSupplier.id).select().single();
        if (error) throw error;
        setSuppliers(prev => prev.map(s => s.id === editingSupplier.id ? data : s));
        toast({ title: 'Fornecedor actualizado', description: `${formData.name} foi actualizado.` });
      } else {
        const { data, error } = await supabase.from('suppliers').insert({ name: formData.name, contact_name: formData.contact_name || null, phone: formData.phone || null, email: formData.email || null, address: formData.address || null }).select().single();
        if (error) throw error;
        setSuppliers(prev => [data, ...prev]);
        toast({ title: 'Fornecedor criado', description: `${formData.name} foi adicionado.` });
      }
      setIsFormDialogOpen(false);
    } catch (error) {
      toast({ title: 'Erro', description: 'Não foi possível guardar o fornecedor.', variant: 'destructive' });
    }
  };

  const handleDelete = async () => {
    if (!deletingSupplier) return;
    try {
      const { error } = await supabase.from('suppliers').delete().eq('id', deletingSupplier.id);
      if (error) throw error;
      setSuppliers(prev => prev.filter(s => s.id !== deletingSupplier.id));
      toast({ title: 'Fornecedor removido', description: `${deletingSupplier.name} foi removido.` });
      setIsDeleteDialogOpen(false);
    } catch (error) {
      toast({ title: 'Erro', description: 'Não foi possível remover o fornecedor.', variant: 'destructive' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div><h1 className="text-2xl font-bold flex items-center gap-2"><Building2 className="h-6 w-6" />Fornecedores</h1><p className="text-muted-foreground">Gerir fornecedores</p></div>
        <div className="flex gap-2">
          <Button onClick={loadSuppliers} variant="outline" size="icon"><RefreshCw className="h-4 w-4" /></Button>
          {canManage && <Button onClick={openCreateDialog} className="gap-2"><Plus className="h-4 w-4" />Novo</Button>}
        </div>
      </div>
      <Card><CardContent className="pt-6"><div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input placeholder="Pesquisar..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="pl-10" /></div></CardContent></Card>
      <Card><CardContent className="p-0"><Table><TableHeader><TableRow><TableHead>Nome</TableHead><TableHead>Contacto</TableHead><TableHead>Telefone</TableHead><TableHead>Email</TableHead>{canManage && <TableHead className="text-right">Acções</TableHead>}</TableRow></TableHeader>
        <TableBody>{isLoading ? <TableRow><TableCell colSpan={5} className="text-center py-8">A carregar...</TableCell></TableRow> : filteredSuppliers.length === 0 ? <TableRow><TableCell colSpan={5} className="text-center py-8 text-muted-foreground">Nenhum fornecedor</TableCell></TableRow> :
          filteredSuppliers.map((s) => <TableRow key={s.id}><TableCell className="font-medium">{s.name}</TableCell><TableCell>{s.contact_name || '-'}</TableCell><TableCell>{s.phone || '-'}</TableCell><TableCell>{s.email || '-'}</TableCell>
            {canManage && <TableCell className="text-right"><div className="flex justify-end gap-1"><Button variant="ghost" size="icon" onClick={() => openEditDialog(s)}><Edit className="h-4 w-4" /></Button><Button variant="ghost" size="icon" onClick={() => openDeleteDialog(s)}><Trash2 className="h-4 w-4 text-destructive" /></Button></div></TableCell>}</TableRow>)}</TableBody></Table></CardContent></Card>
      <Dialog open={isFormDialogOpen} onOpenChange={setIsFormDialogOpen}><DialogContent><DialogHeader><DialogTitle>{editingSupplier ? 'Editar' : 'Novo'} Fornecedor</DialogTitle></DialogHeader>
        <div className="space-y-4 py-4"><div className="space-y-2"><Label>Nome *</Label><Input value={formData.name} onChange={(e) => setFormData({...formData, name: e.target.value})} /></div>
          <div className="space-y-2"><Label>Contacto</Label><Input value={formData.contact_name} onChange={(e) => setFormData({...formData, contact_name: e.target.value})} /></div>
          <div className="grid grid-cols-2 gap-4"><div className="space-y-2"><Label>Telefone</Label><Input value={formData.phone} onChange={(e) => setFormData({...formData, phone: e.target.value})} /></div>
            <div className="space-y-2"><Label>Email</Label><Input type="email" value={formData.email} onChange={(e) => setFormData({...formData, email: e.target.value})} /></div></div>
          <div className="space-y-2"><Label>Morada</Label><Textarea value={formData.address} onChange={(e) => setFormData({...formData, address: e.target.value})} rows={2} /></div></div>
        <DialogFooter><Button variant="outline" onClick={() => setIsFormDialogOpen(false)}>Cancelar</Button><Button onClick={handleSubmit}>{editingSupplier ? 'Guardar' : 'Criar'}</Button></DialogFooter></DialogContent></Dialog>
      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Remover Fornecedor</AlertDialogTitle><AlertDialogDescription>Remover "{deletingSupplier?.name}"?</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground">Remover</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </div>
  );
}
