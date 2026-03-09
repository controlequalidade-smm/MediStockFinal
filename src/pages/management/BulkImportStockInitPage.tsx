import { useEffect, useMemo, useState } from 'react';
import { Upload, FileDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import {
  createImportJob,
  fetchImportRows,
  fetchImportStatus,
  parseCsvFile,
  processImportJob,
  type JobRowResult,
  type JobStatus,
  type ParseResult,
} from '@/lib/importStockInitStore';

const allowedTypes = ['purchase', 'return', 'adjustment_positive'];

const buildErrorCsv = (rows: JobRowResult[]) => {
  const headers = ['row_index', 'status', 'error_code', 'error_message'];
  const lines = [headers.join(',')];
  rows.forEach((row) => {
    const values = [
      row.row_index.toString(),
      row.status,
      row.error_code ?? '',
      row.error_message ?? '',
    ].map((value) => `"${String(value).replace(/"/g, '""')}"`);
    lines.push(values.join(','));
  });
  return lines.join('\n');
};

const downloadCsv = (filename: string, content: string) => {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const getErrorMessage = (error: unknown, fallback: string) => {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (typeof error === 'string') {
    return error;
  }
  return fallback;
};

export default function BulkImportStockInitPage() {
  const { hasRole } = useAuth();
  const { toast } = useToast();
  const canManage = useMemo(() => hasRole(['admin', 'super_admin']), [hasRole]);

  const [isDragging, setIsDragging] = useState(false);
  const [parseResult, setParseResult] = useState<ParseResult | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<JobStatus | null>(null);
  const [jobRows, setJobRows] = useState<JobRowResult[]>([]);
  const [isPolling, setIsPolling] = useState(false);

  useEffect(() => {
    if (!jobId || !isPolling) return;
    const timer = setInterval(async () => {
      try {
        const status = await fetchImportStatus(jobId);
        setJobStatus(status);
        if (status.pending_rows === 0 || ['completed', 'done', 'finished'].includes(status.status)) {
          setIsPolling(false);
          const rows = await fetchImportRows(jobId);
          setJobRows(rows);
        }
      } catch (error: unknown) {
        setIsPolling(false);
        toast({
          title: 'Erro ao atualizar status',
          description: getErrorMessage(error, 'Não foi possível consultar o status'),
          variant: 'destructive',
        });
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [jobId, isPolling, toast]);

  const handleFile = async (file: File) => {
    setIsParsing(true);
    try {
      const result = await parseCsvFile(file);
      setParseResult(result);
      setJobId(null);
      setJobStatus(null);
      setJobRows([]);
      if (result.errors.length > 0) {
        toast({
          title: 'Erros de validação',
          description: 'Corrige os erros antes de submeter.',
          variant: 'destructive',
        });
      }
    } catch (error: unknown) {
      toast({
        title: 'Falha ao ler o CSV',
        description: getErrorMessage(error, 'Não foi possível processar o ficheiro'),
        variant: 'destructive',
      });
    } finally {
      setIsParsing(false);
    }
  };

  const handleSubmit = async () => {
    if (!parseResult || parseResult.rows.length === 0 || parseResult.errors.length > 0) return;
    setIsSubmitting(true);
    try {
      const createdJobId = await createImportJob(parseResult.fileHash, parseResult.filename, parseResult.rows);
      setJobId(createdJobId);
      await processImportJob(createdJobId);
      setIsPolling(true);
      toast({
        title: 'Import iniciado',
        description: 'O processamento começou. Acompanhe o status abaixo.',
      });
    } catch (error: unknown) {
      toast({
        title: 'Erro ao iniciar importação',
        description: getErrorMessage(error, 'Não foi possível criar o job'),
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!canManage) {
    return (
      <div className="p-6">
        <Card>
          <CardHeader>
            <CardTitle>Acesso restrito</CardTitle>
            <CardDescription>Esta área é exclusiva para administradores.</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const hasErrors = parseResult?.errors?.length ? true : false;
  const previewRows = parseResult?.preview ?? [];

  return (
    <div className="p-6 space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Importação em Massa (Stock Inicial)</CardTitle>
          <CardDescription>
            CSV com cabeçalho e separador por vírgula. Tipos aceites: {allowedTypes.join(', ')}.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div
            className={`border-2 border-dashed rounded-md p-6 text-center transition ${
              isDragging ? 'border-primary bg-primary/5' : 'border-muted'
            }`}
            onDragOver={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setIsDragging(false);
              const droppedFile = event.dataTransfer.files?.[0];
              if (droppedFile) {
                handleFile(droppedFile);
              }
            }}
          >
            <div className="flex flex-col items-center gap-3">
              <Upload className="h-8 w-8 text-muted-foreground" />
              <div className="text-sm text-muted-foreground">
                Arrasta o CSV ou usa o botão para selecionar
              </div>
              <Input
                type="file"
                accept=".csv"
                onChange={(event) => {
                  const selected = event.target.files?.[0];
                  if (selected) {
                    handleFile(selected);
                  }
                }}
              />
            </div>
          </div>

          {parseResult && (
            <div className="text-sm text-muted-foreground">
              {parseResult.filename} • {parseResult.rows.length} linhas • hash {parseResult.fileHash.slice(0, 12)}…
            </div>
          )}

          {hasErrors && (
            <Alert variant="destructive">
              <AlertTitle>Erros encontrados</AlertTitle>
              <AlertDescription>
                {parseResult?.errors.slice(0, 10).map((error) => (
                  <div key={`${error.rowIndex}-${error.field}`}>
                    Linha {error.rowIndex}: {error.field} — {error.message}
                  </div>
                ))}
                {parseResult && parseResult.errors.length > 10 && (
                  <div>+{parseResult.errors.length - 10} erros adicionais</div>
                )}
              </AlertDescription>
            </Alert>
          )}

          <Button
            onClick={handleSubmit}
            disabled={!parseResult || parseResult.rows.length === 0 || hasErrors || isParsing || isSubmitting}
          >
            {isSubmitting ? 'A iniciar...' : 'Criar e Processar'}
          </Button>
        </CardContent>
      </Card>

      {previewRows.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Preview (20 primeiras linhas)</CardTitle>
          </CardHeader>
          <CardContent className="overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Linha</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Departamento</TableHead>
                  <TableHead>SKU</TableHead>
                  <TableHead>Produto</TableHead>
                  <TableHead>Categoria</TableHead>
                  <TableHead>Lote</TableHead>
                  <TableHead>Expiry</TableHead>
                  <TableHead>Qtd</TableHead>
                  <TableHead>Preço</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {previewRows.map((row) => (
                  <TableRow key={row.rowIndex}>
                    <TableCell>{row.rowIndex}</TableCell>
                    <TableCell>{row.tipoEntrada}</TableCell>
                    <TableCell>{row.departamento}</TableCell>
                    <TableCell>{row.sku}</TableCell>
                    <TableCell>{row.produto}</TableCell>
                    <TableCell>{row.categoria}</TableCell>
                    <TableCell>{row.lote}</TableCell>
                    <TableCell>{row.expiryDate}</TableCell>
                    <TableCell>{row.quantidade}</TableCell>
                    <TableCell>{row.precoUnitario}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {jobStatus && (
        <Card>
          <CardHeader>
            <CardTitle>Status do processamento</CardTitle>
            <CardDescription>
              {jobStatus.status} • Aplicadas {jobStatus.applied_rows} • Falhadas {jobStatus.failed_rows} • Pendentes{' '}
              {jobStatus.pending_rows}
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {jobRows.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>Resultados por linha</CardTitle>
              <CardDescription>{jobRows.length} linhas processadas</CardDescription>
            </div>
            <Button
              variant="outline"
              onClick={() => {
                const failed = jobRows.filter((row) => row.status === 'failed');
                if (failed.length === 0) {
                  toast({ title: 'Sem erros para exportar' });
                  return;
                }
                downloadCsv('import_stock_init_errors.csv', buildErrorCsv(failed));
              }}
            >
              <FileDown className="h-4 w-4 mr-2" />
              Download CSV de erros
            </Button>
          </CardHeader>
          <CardContent className="overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Linha</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Código</TableHead>
                  <TableHead>Mensagem</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {jobRows.map((row) => (
                  <TableRow key={row.row_index}>
                    <TableCell>{row.row_index}</TableCell>
                    <TableCell>{row.status}</TableCell>
                    <TableCell>{row.error_code ?? '-'}</TableCell>
                    <TableCell>{row.error_message ?? '-'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
