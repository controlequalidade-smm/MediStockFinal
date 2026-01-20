// ============================================
// MediStock - Página de Backup & Restauro
// ============================================

import { useState, useRef } from 'react';
import { 
  Download, 
  Upload, 
  AlertTriangle, 
  CheckCircle2, 
  Database, 
  Calendar,
  User,
  FileJson,
  Shield,
  Info
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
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
import { toast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { 
  createBackup, 
  validateBackupFile, 
  restoreBackup, 
  generateBackupFilename,
  BackupData 
} from '@/lib/backupStore';

export default function BackupPage() {
  const { hasRole, user } = useAuth();
  const [isRestoreDialogOpen, setIsRestoreDialogOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [understoodCheck, setUnderstoodCheck] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [backupPreview, setBackupPreview] = useState<BackupData | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const canManage = hasRole(['super_admin', 'admin']);

  // Se não tem permissão, mostra mensagem
  if (!canManage) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Card className="max-w-md">
          <CardContent className="pt-6 text-center">
            <AlertTriangle className="h-12 w-12 text-destructive mx-auto mb-4" />
            <h2 className="text-xl font-semibold mb-2">Acesso Restrito</h2>
            <p className="text-muted-foreground">
              Esta página é acessível apenas a administradores.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const handleCreateBackup = async () => {
    if (!user) return;
    
    setIsProcessing(true);
    
    try {
      const backup = await createBackup(user.id, user.name);
      
      // Converter para JSON e criar download
      const jsonString = JSON.stringify(backup, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      
      const a = document.createElement('a');
      a.href = url;
      a.download = generateBackupFilename();
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      const totalRecords = Object.values(backup.record_counts).reduce((sum, count) => sum + count, 0);
      
      toast({
        title: 'Backup criado com sucesso',
        description: `${totalRecords} registos exportados.`,
      });
    } catch (error) {
      toast({
        title: 'Erro ao criar backup',
        description: 'Ocorreu um erro ao criar o backup.',
        variant: 'destructive',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSelectedFile(file);
    setConfirmText('');
    setUnderstoodCheck(false);

    try {
      const text = await file.text();
      const data = JSON.parse(text);
      
      const validation = validateBackupFile(data);
      if (!validation.valid) {
        toast({
          title: 'Ficheiro inválido',
          description: validation.error,
          variant: 'destructive',
        });
        setSelectedFile(null);
        setBackupPreview(null);
        return;
      }

      setBackupPreview(data as BackupData);
      setIsRestoreDialogOpen(true);
    } catch {
      toast({
        title: 'Erro ao ler ficheiro',
        description: 'O ficheiro não é um JSON válido.',
        variant: 'destructive',
      });
      setSelectedFile(null);
      setBackupPreview(null);
    }

    // Reset input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRestore = async () => {
    if (!user || !backupPreview) return;
    
    setIsProcessing(true);
    
    try {
      const result = await restoreBackup(backupPreview, user.id, user.name);
      
      if (result.success) {
        const totalRecords = Object.values(result.recordCounts).reduce((sum, count) => sum + count, 0);
        
        toast({
          title: 'Restauro concluído',
          description: `${totalRecords} registos restaurados com sucesso.`,
        });
        
        setIsRestoreDialogOpen(false);
        setSelectedFile(null);
        setBackupPreview(null);
        setConfirmText('');
        setUnderstoodCheck(false);
      }
    } catch (error) {
      toast({
        title: 'Erro no restauro',
        description: 'Ocorreu um erro ao restaurar os dados.',
        variant: 'destructive',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const canConfirmRestore = 
    confirmText.toLowerCase() === 'i understand this will overwrite data' && 
    understoodCheck;

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString('pt-PT', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">Backup & Restauro</h1>
        <p className="text-muted-foreground">Exportar e importar dados do sistema</p>
      </div>

      {/* Info Card */}
      <Card className="border-blue-200 bg-blue-50/50">
        <CardContent className="pt-4">
          <div className="flex gap-3">
            <Info className="h-5 w-5 text-blue-600 mt-0.5 shrink-0" />
            <div className="text-sm text-blue-800">
              <p className="font-medium mb-1">Informação importante</p>
              <ul className="list-disc list-inside space-y-1 text-blue-700">
                <li>O backup exporta todos os dados de negócio para um ficheiro JSON</li>
                <li>O restauro substitui <strong>completamente</strong> os dados actuais</li>
                <li>Recomenda-se criar um backup antes de qualquer restauro</li>
                <li>Todas as operações são registadas para auditoria</li>
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Backup Section */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Download className="h-5 w-5" />
              Criar Backup
            </CardTitle>
            <CardDescription>
              Exportar todos os dados do sistema para um ficheiro JSON
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Database className="h-4 w-4" />
                <span>Dados incluídos:</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <Badge variant="outline">Utilizadores</Badge>
                <Badge variant="outline">Departamentos</Badge>
                <Badge variant="outline">Produtos</Badge>
                <Badge variant="outline">Lotes</Badge>
                <Badge variant="outline">Movimentos</Badge>
                <Badge variant="outline">Transferências</Badge>
                <Badge variant="outline">Requisições</Badge>
                <Badge variant="outline">Logs de Eventos</Badge>
              </div>
            </div>

            <Separator />

            <Button 
              onClick={handleCreateBackup} 
              className="w-full gap-2"
              disabled={isProcessing}
            >
              <Download className="h-4 w-4" />
              {isProcessing ? 'A criar backup...' : 'Criar Backup'}
            </Button>
          </CardContent>
        </Card>

        {/* Restore Section */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Upload className="h-5 w-5" />
              Restaurar Backup
            </CardTitle>
            <CardDescription>
              Importar dados de um ficheiro de backup existente
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="p-4 border-2 border-dashed rounded-lg text-center">
              <FileJson className="h-10 w-10 text-muted-foreground mx-auto mb-2" />
              <p className="text-sm text-muted-foreground mb-3">
                Seleccione um ficheiro de backup (.json)
              </p>
              <Input
                ref={fileInputRef}
                type="file"
                accept=".json"
                onChange={handleFileSelect}
                className="max-w-[250px] mx-auto"
              />
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-md">
              <div className="flex gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
                <p className="text-sm text-amber-800">
                  <strong>Atenção:</strong> O restauro irá substituir todos os dados actuais. 
                  Esta acção não pode ser desfeita.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Restore Confirmation Dialog */}
      <AlertDialog open={isRestoreDialogOpen} onOpenChange={setIsRestoreDialogOpen}>
        <AlertDialogContent className="max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Confirmar Restauro de Dados
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-4">
                <p>
                  Esta acção irá <strong>substituir completamente</strong> todos os dados actuais do sistema.
                </p>

                {backupPreview && (
                  <div className="bg-muted p-4 rounded-lg space-y-3">
                    <div className="flex items-center gap-2 text-sm">
                      <Calendar className="h-4 w-4" />
                      <span>Criado: {formatDate(backupPreview.created_at)}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                      <User className="h-4 w-4" />
                      <span>Por: {backupPreview.created_by.name}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                      <Shield className="h-4 w-4" />
                      <span>Versão: {backupPreview.version}</span>
                    </div>
                    <Separator />
                    <div className="text-sm">
                      <p className="font-medium mb-2">Registos a restaurar:</p>
                      <div className="grid grid-cols-2 gap-1 text-muted-foreground">
                        <span>Utilizadores: {backupPreview.record_counts.users}</span>
                        <span>Departamentos: {backupPreview.record_counts.departments}</span>
                        <span>Produtos: {backupPreview.record_counts.products}</span>
                        <span>Lotes: {backupPreview.record_counts.batches}</span>
                        <span>Movimentos: {backupPreview.record_counts.movements}</span>
                        <span>Transferências: {backupPreview.record_counts.transfers}</span>
                        <span>Requisições: {backupPreview.record_counts.requisitions}</span>
                        <span>Eventos: {backupPreview.record_counts.event_logs}</span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-3 pt-2">
                  <div className="flex items-start gap-2">
                    <Checkbox
                      id="understand"
                      checked={understoodCheck}
                      onCheckedChange={(checked) => setUnderstoodCheck(checked === true)}
                    />
                    <Label htmlFor="understand" className="text-sm leading-tight cursor-pointer">
                      Eu entendo que todos os dados actuais serão permanentemente substituídos
                    </Label>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="confirm-text" className="text-sm">
                      Digite: <code className="bg-muted px-1 rounded">I understand this will overwrite data</code>
                    </Label>
                    <Input
                      id="confirm-text"
                      value={confirmText}
                      onChange={(e) => setConfirmText(e.target.value)}
                      placeholder="Digite a frase de confirmação"
                    />
                  </div>
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => {
              setSelectedFile(null);
              setBackupPreview(null);
              setConfirmText('');
              setUnderstoodCheck(false);
            }}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleRestore}
              disabled={!canConfirmRestore || isProcessing}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isProcessing ? 'A restaurar...' : 'Executar Restauro'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
