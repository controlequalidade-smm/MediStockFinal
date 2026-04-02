// ============================================
// MediStock - Página de Gestão de Utilizadores
// Integrado com Supabase (auth.users + profiles + user_roles)
// ============================================

import { useState, useEffect } from 'react';
import { Plus, Search, Edit, Users, Shield, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Combobox } from '@/components/ui/combobox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { toast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { canManageUsers } from '@/lib/permissions';

interface UserProfile {
  id: string;
  user_id: string;
  full_name: string | null;
  created_at: string;
  updated_at: string;
  role?: string;
}

type AppRole = 'super_admin' | 'director' | 'admin' | 'manager' | 'pharmacy_manager' | 'pharmacy_technician' | 'department_technician' | 'user';

const roleLabels: Record<AppRole, string> = {
  super_admin: 'Super Admin',
  director: 'Director',
  admin: 'Administrador',
  manager: 'Gestor (Leitura)',
  pharmacy_manager: 'Gestor de Farmácia',
  pharmacy_technician: 'Técnico de Farmácia',
  department_technician: 'Técnico de Departamento',
  user: 'Utilizador (Legado)',
};

const roleOptions = [
  { value: 'super_admin', label: 'Super Admin' },
  { value: 'director', label: 'Director (Leitura Global)' },
  { value: 'admin', label: 'Administrador' },
  { value: 'manager', label: 'Gestor (Leitura)' },
  { value: 'pharmacy_manager', label: 'Gestor de Farmácia' },
  { value: 'pharmacy_technician', label: 'Técnico de Farmácia' },
  { value: 'department_technician', label: 'Técnico de Departamento' },
];

export default function UsersPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [selectedRole, setSelectedRole] = useState<string>('department_technician');

  const canManage = canManageUsers(user?.role);
  const canView = canManage;

  useEffect(() => { loadUsers(); }, []);

  async function loadUsers() {
    setIsLoading(true);
    try {
      const { data: profiles, error: profError } = await supabase.from('profiles').select('*').order('full_name');
      if (profError) throw profError;

      const { data: roles, error: roleError } = await supabase.from('user_roles').select('user_id, role');
      if (roleError) throw roleError;

      const roleMap = new Map(roles?.map(r => [r.user_id, r.role]) || []);
      const usersWithRoles = (profiles || []).map(p => ({ ...p, role: roleMap.get(p.user_id) || 'user' }));
      setUsers(usersWithRoles);
    } catch (error) {
      console.error('Error loading users:', error);
      toast({ title: 'Erro', description: 'Não foi possível carregar os utilizadores.', variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  }

  if (!canView) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Card className="max-w-md"><CardContent className="pt-6 text-center">
          <AlertTriangle className="h-12 w-12 text-destructive mx-auto mb-4" />
          <h2 className="text-xl font-semibold mb-2">Acesso Restrito</h2>
          <p className="text-muted-foreground">Esta página é acessível apenas a super administradores.</p>
        </CardContent></Card>
      </div>
    );
  }

  const filteredUsers = users.filter((u) => u.full_name?.toLowerCase().includes(searchTerm.toLowerCase()));

  const handleEditRole = (user: UserProfile) => {
    setSelectedUser(user);
    setSelectedRole(user.role || 'department_technician');
    setIsDialogOpen(true);
  };

  const handleSaveRole = async () => {
    if (!selectedUser) return;
    try {
      // Update or insert role
      const { error } = await supabase.from('user_roles').upsert({ user_id: selectedUser.user_id, role: selectedRole as AppRole }, { onConflict: 'user_id' });
      if (error) throw error;

      setUsers(users.map(u => u.id === selectedUser.id ? { ...u, role: selectedRole } : u));
      toast({ title: 'Perfil actualizado', description: `O perfil foi alterado para ${roleLabels[selectedRole as AppRole]}.` });
      setIsDialogOpen(false);
    } catch (error) {
      toast({ title: 'Erro', description: 'Não foi possível alterar o perfil.', variant: 'destructive' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div><h1 className="text-2xl font-bold">Utilizadores</h1><p className="text-muted-foreground">Gestão de utilizadores e permissões</p></div>
      </div>
      <Card><CardContent className="pt-6"><div className="relative max-w-md"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input placeholder="Pesquisar..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="pl-9" /></div></CardContent></Card>
      <Card><CardHeader><CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" />Utilizadores ({users.length})</CardTitle></CardHeader>
        <CardContent><Table><TableHeader><TableRow><TableHead>Nome</TableHead><TableHead>Perfil</TableHead><TableHead>Criado em</TableHead>{canManage && <TableHead className="text-right">Acções</TableHead>}</TableRow></TableHeader>
          <TableBody>{isLoading ? <TableRow><TableCell colSpan={canManage ? 4 : 3} className="text-center py-8">A carregar...</TableCell></TableRow> :
            filteredUsers.length === 0 ? <TableRow><TableCell colSpan={canManage ? 4 : 3} className="text-center py-8 text-muted-foreground">Nenhum utilizador</TableCell></TableRow> :
            filteredUsers.map((u) => <TableRow key={u.id}><TableCell className="font-medium">{u.full_name || 'Sem nome'}</TableCell>
              <TableCell><Badge variant="outline" className="gap-1"><Shield className="h-3 w-3" />{roleLabels[(u.role as AppRole) || 'user']}</Badge></TableCell>
              <TableCell>{new Date(u.created_at).toLocaleDateString('pt-MZ')}</TableCell>
              {canManage && <TableCell className="text-right"><Button variant="ghost" size="icon" onClick={() => handleEditRole(u)}><Edit className="h-4 w-4" /></Button></TableCell>}</TableRow>)}</TableBody></Table></CardContent></Card>
      {canManage && <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}><DialogContent><DialogHeader><DialogTitle>Alterar Perfil</DialogTitle></DialogHeader>
        <div className="py-4"><Label>Perfil</Label><Combobox options={roleOptions} value={selectedRole} onValueChange={setSelectedRole} placeholder="Seleccione..." /></div>
        <DialogFooter><Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancelar</Button><Button onClick={handleSaveRole}>Guardar</Button></DialogFooter></DialogContent></Dialog>}
    </div>
  );
}
