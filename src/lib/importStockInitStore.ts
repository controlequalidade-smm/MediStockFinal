import { supabase } from '@/integrations/supabase/client';

export type ImportRow = {
  'Tipo de Entrada': string;
  'Departamento Destino': string;
  'SKU': string;
  'unidade': string;
  'Produto': string;
  'Categoria': string;
  'Descricao do produto': string;
  'Lote': string;
  'Expiry Date': string;
  'Quantidade': string;
  'Preço Unitário (MZN)': string;
};

export type PreviewRow = {
  rowIndex: number;
  tipoEntrada: string;
  departamento: string;
  sku: string;
  unidade: string;
  produto: string;
  categoria: string;
  descricao: string;
  lote: string;
  expiryDate: string;
  quantidade: string;
  precoUnitario: string;
};

export type ValidationError = {
  rowIndex: number;
  field: string;
  message: string;
};

export const IMPORT_JOB_STATUSES = [
  'pending',
  'processing',
  'completed',
  'failed',
] as const;

export type ImportJobStatus =
  (typeof IMPORT_JOB_STATUSES)[number];

export const IMPORT_JOB_ROW_STATUSES = [
  'pending',
  'applied',
  'failed',
] as const;

export type ImportJobRowStatus =
  (typeof IMPORT_JOB_ROW_STATUSES)[number];

export type ParseResult = {
  rows: ImportRow[];
  preview: PreviewRow[];
  errors: ValidationError[];
  fileHash: string;
  filename: string;
};

export type JobStatus = {
  job_id: string;
  status: string;
  total_rows: number;
  applied_rows: number;
  failed_rows: number;
  pending_rows: number;
};

export type JobRowResult = {
  row_index: number;
  status: string;
  error_code: string | null;
  error_message: string | null;
};

const allowedEntryTypes = new Set(['purchase', 'return', 'adjustment_positive']);

const normalizeKey = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[()]/g, '')
    .replace(/[_-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];

    if (char === '"') {
      if (inQuotes && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === ',' && !inQuotes) {
      row.push(field);
      field = '';
      continue;
    }

    if ((char === '\n' || char === '\r') && !inQuotes) {
      if (char === '\r' && text[i + 1] === '\n') {
        i += 1;
      }
      row.push(field);
      const hasData = row.some((cell) => cell.trim() !== '');
      if (hasData) {
        rows.push(row);
      }
      row = [];
      field = '';
      continue;
    }

    field += char;
  }

  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) {
    rows.push(row);
  }

  return rows;
};

const daysInMonth = (year: number, month: number) => new Date(year, month, 0).getDate();

const parseExpiryDate = (value: string): { iso: string; error?: string } => {
  const trimmed = value.trim();
  if (!trimmed) {
    return { iso: '' };
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return { iso: trimmed };
  }

  const match = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(trimmed);
  if (!match) {
    return { iso: '', error: 'Expiry_Date inválida' };
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    return { iso: '', error: 'Expiry_Date inválida' };
  }

  const iso = `${year.toString().padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { iso };
};

const toHex = (buffer: ArrayBuffer) =>
  Array.from(new Uint8Array(buffer)).map((b) => b.toString(16).padStart(2, '0')).join('');

const hashContent = async (content: string) => {
  const data = new TextEncoder().encode(content);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toHex(digest);
};

export const parseCsvFile = async (file: File): Promise<ParseResult> => {
  const text = await file.text();
  const rows = parseCsv(text);
  const errors: ValidationError[] = [];
  const preview: PreviewRow[] = [];
  const parsedRows: ImportRow[] = [];
  const fileHash = await hashContent(text);

  if (rows.length === 0) {
    return { rows: [], preview: [], errors: [{ rowIndex: 0, field: 'csv', message: 'CSV vazio' }], fileHash, filename: file.name };
  }

  const header = rows[0].map((cell) => cell.replace(/^\uFEFF/, '').trim());
  const headerMap = new Map<string, number>();
  header.forEach((h, i) => headerMap.set(normalizeKey(h), i));

  const requiredHeaders = [
    'tipo de entrada',
    'departamento destino',
    'sku',
    'unidade',
    'produto',
    'categoria',
    'descricao do produto',
    'lote',
    'expiry date',
    'quantidade',
    'preco unitario mzn',
  ];

  const missing = requiredHeaders.filter((h) => !headerMap.has(h));
  if (missing.length > 0) {
    return {
      rows: [],
      preview: [],
      errors: missing.map((m) => ({ rowIndex: 0, field: m, message: 'Header obrigatório ausente' })),
      fileHash,
      filename: file.name,
    };
  }

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    const get = (key: string) => row[headerMap.get(key) ?? -1]?.trim() ?? '';
    const rowIndex = i;

    const tipoEntrada = get('tipo de entrada').toLowerCase();
    const departamento = get('departamento destino');
    const sku = get('sku');
    const unidade = get('unidade');
    const produto = get('produto');
    const categoria = get('categoria');
    const descricao = get('descricao do produto');
    const lote = get('lote');
    const expiryRaw = get('expiry date');
    const quantidadeRaw = get('quantidade');
    const precoRaw = get('preco unitario mzn');

    if (!allowedEntryTypes.has(tipoEntrada)) {
      errors.push({ rowIndex, field: 'Tipo de Entrada', message: 'Tipo de Entrada inválido' });
    }
    if (!sku) {
      errors.push({ rowIndex, field: 'SKU', message: 'SKU obrigatório' });
    }
    if (!produto) {
      errors.push({ rowIndex, field: 'Produto', message: 'Produto obrigatório' });
    }
    if (!categoria) {
      errors.push({ rowIndex, field: 'Categoria', message: 'Categoria obrigatória' });
    }

    const quantity = Number(quantidadeRaw.replace(',', '.'));
    if (!Number.isFinite(quantity) || quantity <= 0) {
      errors.push({ rowIndex, field: 'Quantidade', message: 'Quantidade inválida' });
    }

    const unitPrice = Number(precoRaw.replace(',', '.'));
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      errors.push({ rowIndex, field: 'Preço Unitário (MZN)', message: 'Preço Unitário inválido' });
    }

    const expiryParsed = parseExpiryDate(expiryRaw);
    if (expiryParsed.error) {
      errors.push({ rowIndex, field: 'Expiry_Date', message: expiryParsed.error });
    }

    const expiryValue = expiryParsed.iso;

    parsedRows.push({
      'Tipo de Entrada': tipoEntrada,
      'Departamento Destino': departamento,
      'SKU': sku,
      'unidade': unidade,
      'Produto': produto,
      'Categoria': categoria,
      'Descricao do produto': descricao,
      'Lote': lote,
      'Expiry Date': expiryValue,
      'Quantidade': quantidadeRaw,
      'Preço Unitário (MZN)': precoRaw,
    });

    if (preview.length < 20) {
      preview.push({
        rowIndex,
        tipoEntrada,
        departamento,
        sku,
        unidade,
        produto,
        categoria,
        descricao,
        lote,
        expiryDate: expiryValue || '',
        quantidade: quantidadeRaw,
        precoUnitario: precoRaw,
      });
    }
  }

  return { rows: parsedRows, preview, errors, fileHash, filename: file.name };
};

export const createImportJob = async (fileHash: string, filename: string, rows: ImportRow[]) => {
  const { data, error } = await supabase.rpc('rpc_import_stock_init_create_job', {
    _source_file_hash: fileHash,
    _filename: filename,
    _rows: rows,
  });
  if (error) throw error;
  return data as string;
};

export const processImportJob = async (jobId: string) => {
  const { data, error } = await supabase.rpc('rpc_import_stock_init_process_job', {
    _job_id: jobId,
    _dry_run: false,
    _limit: 200,
  });
  if (error) throw error;
  return data;
};

export const fetchImportStatus = async (jobId: string): Promise<JobStatus> => {
  const { data, error } = await supabase.rpc('rpc_import_stock_init_status', {
    _job_id: jobId,
  });
  if (error) throw error;
  if (Array.isArray(data)) {
    return data[0] as JobStatus;
  }
  return data as JobStatus;
};

export const fetchImportRows = async (jobId: string): Promise<JobRowResult[]> => {
  const { data, error } = await supabase
    .from('import_job_rows')
    .select('row_index, status, error_code, error_message')
    .eq('job_id', jobId)
    .order('row_index');
  if (error) throw error;
  return data as JobRowResult[];
};
