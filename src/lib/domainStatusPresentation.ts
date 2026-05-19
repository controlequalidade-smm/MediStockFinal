/**
 * Apresentação canónica de estados (UI) — alinhada com public.requisitions / public.transfers.
 * Fase 3.1B: convergência semântica/visual; stores podem ainda emitir valores legacy até 3.2/3.3.
 */

import type { LucideIcon } from 'lucide-react';
import {
  FileText,
  Clock,
  CheckCircle2,
  XCircle,
  Package,
  Truck,
  Ban,
} from 'lucide-react';
import type { RequisitionStatus, TransferStatus } from '@/types';

/** Valores legacy de requisição ainda possíveis em dados antigos ou queries desatualizadas */
const LEGACY_REQUISITION_STATUS_ALIASES: Record<string, RequisitionStatus> = {
  pending: 'submitted',
};

/** Valores legacy de transferência emitidos por transferStore (movimentos stock_movements) */
const LEGACY_TRANSFER_STATUS_ALIASES: Record<string, TransferStatus> = {
  pending: 'draft',
  confirmed: 'received',
};

export interface RequisitionStatusPresentation {
  status: RequisitionStatus;
  label: string;
  color: string;
  icon: LucideIcon;
}

export interface TransferStatusPresentation {
  status: TransferStatus;
  label: string;
  icon: LucideIcon;
  variant: 'default' | 'secondary' | 'destructive' | 'outline';
}

export const REQUISITION_STATUS_PRESENTATION: Record<
  RequisitionStatus,
  Omit<RequisitionStatusPresentation, 'status'>
> = {
  draft: {
    label: 'Rascunho',
    color: 'bg-muted text-muted-foreground',
    icon: FileText,
  },
  submitted: {
    label: 'Submetida',
    color: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
    icon: Clock,
  },
  approved: {
    label: 'Aprovada',
    color: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
    icon: CheckCircle2,
  },
  rejected: {
    label: 'Rejeitada',
    color: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
    icon: XCircle,
  },
  partially_fulfilled: {
    label: 'Parcialmente cumprida',
    color: 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200',
    icon: Package,
  },
  fulfilled: {
    label: 'Cumprida',
    color: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200',
    icon: Package,
  },
  partially_received: {
    label: 'Parcialmente recebida',
    color: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900 dark:text-cyan-200',
    icon: Truck,
  },
  received: {
    label: 'Recebida',
    color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200',
    icon: CheckCircle2,
  },
  cancelled: {
    label: 'Cancelada',
    color: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
    icon: Ban,
  },
};

export const TRANSFER_STATUS_PRESENTATION: Record<
  TransferStatus,
  Omit<TransferStatusPresentation, 'status'>
> = {
  draft: {
    label: 'Rascunho',
    icon: FileText,
    variant: 'secondary',
  },
  dispatched: {
    label: 'Despachada',
    icon: Truck,
    variant: 'default',
  },
  partially_received: {
    label: 'Parcialmente recebida',
    icon: Package,
    variant: 'outline',
  },
  received: {
    label: 'Recebida',
    icon: CheckCircle2,
    variant: 'default',
  },
  rejected: {
    label: 'Rejeitada',
    icon: XCircle,
    variant: 'destructive',
  },
  cancelled: {
    label: 'Cancelada',
    icon: Ban,
    variant: 'secondary',
  },
};

/** Estados de requisição considerados "em aberto" para métricas de fila */
export const OPEN_REQUISITION_STATUSES: readonly RequisitionStatus[] = [
  'draft',
  'submitted',
  'approved',
  'partially_fulfilled',
  'partially_received',
] as const;

/** Estados de transferência em trânsito (não terminais) */
export const IN_TRANSIT_TRANSFER_STATUSES: readonly TransferStatus[] = [
  'draft',
  'dispatched',
  'partially_received',
] as const;

export const REQUISITION_STATUS_FILTER_OPTIONS: readonly {
  value: RequisitionStatus;
  label: string;
}[] = (
  Object.entries(REQUISITION_STATUS_PRESENTATION) as [
    RequisitionStatus,
    (typeof REQUISITION_STATUS_PRESENTATION)[RequisitionStatus],
  ][]
).map(([value, cfg]) => ({ value, label: cfg.label }));

export const TRANSFER_STATUS_TAB_OPTIONS: readonly {
  value: 'all' | TransferStatus;
  label: string;
}[] = [
  { value: 'all', label: 'Todas' },
  ...(
    Object.entries(TRANSFER_STATUS_PRESENTATION) as [
      TransferStatus,
      (typeof TRANSFER_STATUS_PRESENTATION)[TransferStatus],
    ][]
  ).map(([value, cfg]) => ({ value, label: cfg.label })),
];

const FALLBACK_REQUISITION: RequisitionStatusPresentation = {
  status: 'draft',
  ...REQUISITION_STATUS_PRESENTATION.draft,
  label: 'Desconhecido',
};

const FALLBACK_TRANSFER: TransferStatusPresentation = {
  status: 'draft',
  ...TRANSFER_STATUS_PRESENTATION.draft,
  label: 'Desconhecido',
};

export function normalizeRequisitionStatus(raw: string | null | undefined): RequisitionStatus {
  if (!raw) return 'draft';
  if (raw in LEGACY_REQUISITION_STATUS_ALIASES) {
    return LEGACY_REQUISITION_STATUS_ALIASES[raw];
  }
  if (raw in REQUISITION_STATUS_PRESENTATION) {
    return raw as RequisitionStatus;
  }
  return 'draft';
}

export function normalizeTransferStatus(raw: string | null | undefined): TransferStatus {
  if (!raw) return 'draft';
  if (raw in LEGACY_TRANSFER_STATUS_ALIASES) {
    return LEGACY_TRANSFER_STATUS_ALIASES[raw];
  }
  if (raw in TRANSFER_STATUS_PRESENTATION) {
    return raw as TransferStatus;
  }
  return 'draft';
}

export function getRequisitionStatusPresentation(
  raw: string | null | undefined,
): RequisitionStatusPresentation {
  const status = normalizeRequisitionStatus(raw);
  return { status, ...REQUISITION_STATUS_PRESENTATION[status] };
}

export function getTransferStatusPresentation(
  raw: string | null | undefined,
): TransferStatusPresentation {
  const status = normalizeTransferStatus(raw);
  return { status, ...TRANSFER_STATUS_PRESENTATION[status] };
}

export function transferMatchesTab(
  rawStatus: string | null | undefined,
  tab: 'all' | TransferStatus,
): boolean {
  if (tab === 'all') return true;
  return normalizeTransferStatus(rawStatus) === tab;
}

export function isOpenRequisitionStatus(raw: string | null | undefined): boolean {
  return OPEN_REQUISITION_STATUSES.includes(normalizeRequisitionStatus(raw));
}
