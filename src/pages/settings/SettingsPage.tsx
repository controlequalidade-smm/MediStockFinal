// ============================================
// MediStock - Settings Page
// ============================================

import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { APP_DESCRIPTION, APP_DEVELOPER, APP_OWNER, APP_VERSION, APP_YEAR } from '@/lib/appInfo';
import { 
  Settings, 
  Bell, 
  Shield, 
  Database, 
  Palette,
  Save,
  User,
  Building2,
  Clock,
  Info,
  Code,
} from 'lucide-react';

export default function SettingsPage() {
  const { user } = useAuth();
  
  // Notification settings
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [stockAlerts, setStockAlerts] = useState(true);
  const [requisitionAlerts, setRequisitionAlerts] = useState(true);
  const [transferAlerts, setTransferAlerts] = useState(true);
  
  // System settings
  const [defaultDaysConsumption, setDefaultDaysConsumption] = useState('30');
  const [autoApproveThreshold, setAutoApproveThreshold] = useState('');
  const [sessionTimeout, setSessionTimeout] = useState('30');
  
  // Display settings
  const [itemsPerPage, setItemsPerPage] = useState('10');
  const [dateFormat, setDateFormat] = useState('dd/MM/yyyy');
  const [language, setLanguage] = useState('pt');

  const handleSaveNotifications = () => {
    toast.success('Configurações de notificações guardadas');
  };

  const handleSaveSystem = () => {
    toast.success('Configurações do sistema guardadas');
  };

  const handleSaveDisplay = () => {
    toast.success('Configurações de exibição guardadas');
  };

  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  // Get department display
  const departmentDisplay = user?.primary_department_name || 
    (user?.primary_department_id ? `Dept ${user.primary_department_id.slice(0, 8)}` : 'Todos');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <Settings className="h-6 w-6" />
          Configurações
        </h1>
        <p className="text-muted-foreground mt-1">
          Gerir configurações do sistema e preferências pessoais
        </p>
      </div>

      <Tabs defaultValue="notifications" className="space-y-6">
        <TabsList className="grid w-full grid-cols-5 lg:w-auto lg:inline-grid">
          <TabsTrigger value="notifications" className="gap-2">
            <Bell className="h-4 w-4" />
            <span className="hidden sm:inline">Notificações</span>
          </TabsTrigger>
          <TabsTrigger value="system" className="gap-2">
            <Database className="h-4 w-4" />
            <span className="hidden sm:inline">Sistema</span>
          </TabsTrigger>
          <TabsTrigger value="display" className="gap-2">
            <Palette className="h-4 w-4" />
            <span className="hidden sm:inline">Exibição</span>
          </TabsTrigger>
          <TabsTrigger value="profile" className="gap-2">
            <User className="h-4 w-4" />
            <span className="hidden sm:inline">Perfil</span>
          </TabsTrigger>
          <TabsTrigger value="about" className="gap-2">
            <Info className="h-4 w-4" />
            <span className="hidden sm:inline">Sobre</span>
          </TabsTrigger>
        </TabsList>

        {/* Notifications Tab */}
        <TabsContent value="notifications">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell className="h-5 w-5" />
                Notificações
              </CardTitle>
              <CardDescription>
                Configure como e quando receber notificações do sistema
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Notificações por Email</Label>
                  <p className="text-sm text-muted-foreground">
                    Receber resumo diário por email
                  </p>
                </div>
                <Switch 
                  checked={emailNotifications} 
                  onCheckedChange={setEmailNotifications} 
                />
              </div>
              
              <Separator />
              
              <div className="space-y-4">
                <h4 className="text-sm font-medium">Tipos de Alertas</h4>
                
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>Alertas de Stock Mínimo</Label>
                    <p className="text-sm text-muted-foreground">
                      Notificar quando stock atingir nível mínimo
                    </p>
                  </div>
                  <Switch 
                    checked={stockAlerts} 
                    onCheckedChange={setStockAlerts} 
                  />
                </div>
                
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>Alertas de Requisições</Label>
                    <p className="text-sm text-muted-foreground">
                      Notificar sobre novas requisições e aprovações
                    </p>
                  </div>
                  <Switch 
                    checked={requisitionAlerts} 
                    onCheckedChange={setRequisitionAlerts} 
                  />
                </div>
                
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>Alertas de Transferências</Label>
                    <p className="text-sm text-muted-foreground">
                      Notificar sobre transferências pendentes
                    </p>
                  </div>
                  <Switch 
                    checked={transferAlerts} 
                    onCheckedChange={setTransferAlerts} 
                  />
                </div>
              </div>
              
              <div className="flex justify-end">
                <Button onClick={handleSaveNotifications}>
                  <Save className="h-4 w-4 mr-2" />
                  Guardar Alterações
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* System Tab */}
        <TabsContent value="system">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Database className="h-5 w-5" />
                Configurações do Sistema
                {!isAdmin && (
                  <Badge variant="secondary">Apenas Visualização</Badge>
                )}
              </CardTitle>
              <CardDescription>
                Parâmetros globais do sistema MediStock
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="consumption-days">
                    Período Padrão de Consumo (dias)
                  </Label>
                  <Select 
                    value={defaultDaysConsumption} 
                    onValueChange={setDefaultDaysConsumption}
                    disabled={!isAdmin}
                  >
                    <SelectTrigger id="consumption-days">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="30">30 dias</SelectItem>
                      <SelectItem value="60">60 dias</SelectItem>
                      <SelectItem value="90">90 dias</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Período usado para calcular consumo médio nas requisições
                  </p>
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="auto-approve">
                    Limite Auto-Aprovação (unidades)
                  </Label>
                  <Input 
                    id="auto-approve"
                    type="number"
                    placeholder="Desativado"
                    value={autoApproveThreshold}
                    onChange={(e) => setAutoApproveThreshold(e.target.value)}
                    disabled={!isAdmin}
                  />
                  <p className="text-xs text-muted-foreground">
                    Requisições abaixo deste valor são aprovadas automaticamente
                  </p>
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="session-timeout">
                    Timeout da Sessão (minutos)
                  </Label>
                  <Select 
                    value={sessionTimeout} 
                    onValueChange={setSessionTimeout}
                    disabled={!isAdmin}
                  >
                    <SelectTrigger id="session-timeout">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="15">15 minutos</SelectItem>
                      <SelectItem value="30">30 minutos</SelectItem>
                      <SelectItem value="60">1 hora</SelectItem>
                      <SelectItem value="120">2 horas</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              
              <Separator />
              
              <div className="space-y-4">
                <h4 className="text-sm font-medium flex items-center gap-2">
                  <Shield className="h-4 w-4" />
                  Segurança
                </h4>
                
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="p-4 border rounded-lg bg-muted/50">
                    <div className="flex items-center gap-2 mb-2">
                      <Clock className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm font-medium">Última Sincronização</span>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {new Date().toLocaleString('pt-PT')}
                    </p>
                  </div>
                  
                  <div className="p-4 border rounded-lg bg-muted/50">
                    <div className="flex items-center gap-2 mb-2">
                      <Building2 className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm font-medium">Organização</span>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {APP_OWNER}
                    </p>
                  </div>
                </div>
              </div>
              
              {isAdmin && (
                <div className="flex justify-end">
                  <Button onClick={handleSaveSystem}>
                    <Save className="h-4 w-4 mr-2" />
                    Guardar Alterações
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Display Tab */}
        <TabsContent value="display">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Palette className="h-5 w-5" />
                Preferências de Exibição
              </CardTitle>
              <CardDescription>
                Personalize a aparência e formato de dados
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="items-page">Itens por Página</Label>
                  <Select 
                    value={itemsPerPage} 
                    onValueChange={setItemsPerPage}
                  >
                    <SelectTrigger id="items-page">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="10">10 itens</SelectItem>
                      <SelectItem value="25">25 itens</SelectItem>
                      <SelectItem value="50">50 itens</SelectItem>
                      <SelectItem value="100">100 itens</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="date-format">Formato de Data</Label>
                  <Select 
                    value={dateFormat} 
                    onValueChange={setDateFormat}
                  >
                    <SelectTrigger id="date-format">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="dd/MM/yyyy">DD/MM/AAAA</SelectItem>
                      <SelectItem value="MM/dd/yyyy">MM/DD/AAAA</SelectItem>
                      <SelectItem value="yyyy-MM-dd">AAAA-MM-DD</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="language">Idioma</Label>
                  <Select 
                    value={language} 
                    onValueChange={setLanguage}
                  >
                    <SelectTrigger id="language">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pt">Português</SelectItem>
                      <SelectItem value="en">English</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              
              <div className="flex justify-end">
                <Button onClick={handleSaveDisplay}>
                  <Save className="h-4 w-4 mr-2" />
                  Guardar Alterações
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Profile Tab */}
        <TabsContent value="profile">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <User className="h-5 w-5" />
                Meu Perfil
              </CardTitle>
              <CardDescription>
                Informações da sua conta
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>Nome</Label>
                  <Input value={user?.name || ''} disabled />
                </div>
                
                <div className="space-y-2">
                  <Label>Email</Label>
                  <Input value={user?.email || ''} disabled />
                </div>
                
                <div className="space-y-2">
                  <Label>Função</Label>
                  <Input 
                    value={
                      user?.role === 'super_admin' ? 'Super Administrador' :
                      user?.role === 'admin' ? 'Administrador' :
                      user?.role === 'manager' ? 'Gestor' :
                      user?.role === 'pharmacy_manager' ? 'Gestor de Farmácia' :
                      user?.role === 'pharmacy_technician' ? 'Técnico Farmácia' :
                      user?.role === 'department_technician' ? 'Técnico Departamento' :
                      user?.role || ''
                    } 
                    disabled 
                  />
                </div>
                
                <div className="space-y-2">
                  <Label>Departamento</Label>
                  <Input value={departmentDisplay} disabled />
                </div>
              </div>
              
              <Separator />
              
              <div className="space-y-4">
                <h4 className="text-sm font-medium">Segurança da Conta</h4>
                <Button variant="outline">
                  Alterar Palavra-passe
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* About Tab */}
        <TabsContent value="about">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Info className="h-5 w-5" />
                Sobre o Sistema
              </CardTitle>
              <CardDescription>
                Informações sobre o MediStock
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex flex-col items-center text-center py-6">
                <div className="p-4 bg-primary/10 rounded-full mb-4">
                  <Code className="h-8 w-8 text-primary" />
                </div>
                <h2 className="text-2xl font-bold">MediStock</h2>
                <p className="text-muted-foreground">{APP_DESCRIPTION}</p>
                <Badge className="mt-2">Versão {APP_VERSION}</Badge>
              </div>
              
              <Separator />
              
              <div className="space-y-4">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Proprietário</span>
                  <span className="font-medium">{APP_OWNER}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Desenvolvido por</span>
                  <span className="font-medium">{APP_DEVELOPER}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Descrição</span>
                  <span className="font-medium">{APP_DESCRIPTION}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Versão</span>
                  <span className="font-medium">{APP_VERSION}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Ano</span>
                  <span className="font-medium">{APP_YEAR}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Licença</span>
                  <span className="font-medium">Proprietária</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Suporte</span>
                  <span className="font-medium">controle.qualidade@sociedademedica.co.mz</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
