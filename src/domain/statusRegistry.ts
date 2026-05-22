/**
 * Registry canónico — public.requisitions.status / public.transfers.status
 * Fonte única de verdade no frontend (alinhado com CHECK constraints na BD).
 * Fase S1: contract hardening — sem alteração de workflow/RPC.
 */

import type { LucideIcon } from 'lucide-react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  FileText,
  Package,
  Truck,
  XCircle,
} from 'lucide-react';

// ---------------------------------------------------------------------------
// Canonical status sets
// ---------------------------------------------------------------------------

export const REQUISITION_STATUSES = [
  'draft',
  'submitted',
  'approved',
  'rejected',
  'partially_fulfilled',
  'fulfilled',
  'partially_received',
  'received',
  'cancelled',
] as const;

export const TRANSFER_STATUSES = [
  'draft',
  'dispatched',
  'partially_received',
  'received',
  'rejected',
  'cancelled',
] as const;

export type RequisitionStatus = (typeof REQUISITION_STATUSES)[number];
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

export const UNKNOWN_REQUISITION_STATUS = 'unknown' as const;
export const UNKNOWN_TRANSFER_STATUS = 'unknown' as const;

export type UnknownRequisitionStatus = typeof UNKNOWN_REQUISITION_STATUS;
export type UnknownTransferStatus = typeof UNKNOWN_TRANSFER_STATUS;

export type RequisitionStatusResolvable =
  | RequisitionStatus
  | UnknownRequisitionStatus;
export type TransferStatusResolvable =
  | TransferStatus
  | UnknownTransferStatus;

// ---------------------------------------------------------------------------
// Legacy aliases (read path only — dados históricos)
// ---------------------------------------------------------------------------

export const LEGACY_REQUISITION_STATUS_ALIASES: Readonly<
  Record<string, RequisitionStatus>
> = {
  pending: 'submitted',
};

export const LEGACY_TRANSFER_STATUS_ALIASES: Readonly<
  Record<string, TransferStatus>
> = {
  pending: 'draft',
  confirmed: 'received',
};

// ---------------------------------------------------------------------------
// Metric groups (semântica de produto/analytics — inalterada na S1)
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// RPC transition metadata (documentação de contrato — UI/RPC inalterados)
// ---------------------------------------------------------------------------

export const REQUISITION_RPC_TRANSITIONS = {
  submit: { from: ['draft'] as const, to: 'submitted' as const },
  approve: { from: ['submitted'] as const, to: 'approved' as const },
  reject: { from: ['submitted'] as const, to: 'rejected' as const },
  close_remaining: {
    from: [
      'partially_fulfilled',
      'fulfilled',
      'partially_received',
    ] as const,
    to: 'received' as const,
  },
} as const;

/** Estados elegíveis para rpc_requisition_close_remaining (UI guards) */
export const REQUISITION_CLOSE_REMAINING_FROM_STATUSES =
  REQUISITION_RPC_TRANSITIONS.close_remaining.from;

export type RequisitionCloseRemainingFromStatus =
  (typeof REQUISITION_CLOSE_REMAINING_FROM_STATUSES)[number];

export const TRANSFER_RPC_TRANSITIONS = {
  dispatch: {
    header: ['draft', 'dispatched'] as const,
    requisitionSync: ['partially_fulfilled', 'fulfilled'] as const,
  },
  receive: {
    header: ['draft', 'dispatched', 'partially_received'] as const,
    requisitionSync: ['partially_received', 'received'] as const,
  },
} as const;

/** Estados de cabeçalho elegíveis para rpc_transfer_receive (UI guards) */
export const TRANSFER_RECEIVE_ELIGIBLE_STATUSES:
  readonly TransferStatus[] =
    TRANSFER_RPC_TRANSITIONS.receive.header;

export type TransferReceiveEligibleStatus =
  (typeof TRANSFER_RECEIVE_ELIGIBLE_STATUSES)[number];

// ---------------------------------------------------------------------------
// Presentation
// ---------------------------------------------------------------------------

export interface RequisitionStatusPresentation {
  status: RequisitionStatusResolvable;
  label: string;
  color: string;
  icon: LucideIcon;
}

export interface TransferStatusPresentation {
  status: TransferStatusResolvable;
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

const UNKNOWN_REQUISITION_PRESENTATION: Omit<
  RequisitionStatusPresentation,
  'status'
> = {
  label: 'Desconhecido',
  color: 'bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200',
  icon: AlertTriangle,
};

const UNKNOWN_TRANSFER_PRESENTATION: Omit<TransferStatusPresentation, 'status'> =
  {
    label: 'Desconhecido',
    icon: AlertTriangle,
    variant: 'outline',
  };

export const REQUISITION_STATUS_FILTER_OPTIONS: readonly {
  value: RequisitionStatus;
  label: string;
}[] = REQUISITION_STATUSES.map(value => ({
  value,
  label: REQUISITION_STATUS_PRESENTATION[value].label,
}));

export const TRANSFER_STATUS_TAB_OPTIONS: readonly {
  value: 'all' | TransferStatus;
  label: string;
}[] = [
  { value: 'all', label: 'Todas' },
  ...TRANSFER_STATUSES.map(value => ({
    value,
    label: TRANSFER_STATUS_PRESENTATION[value].label,
  })),
];

// ---------------------------------------------------------------------------
// Runtime warnings (deduplicated)
// ---------------------------------------------------------------------------

const warnedStatusKeys = new Set<string>();

function warnUnknownStatus(domain: 'requisition' | 'transfer', raw: string): void {
  const key = `${domain}:${raw}`;
  if (warnedStatusKeys.has(key)) return;
  warnedStatusKeys.add(key);
  console.warn(
    `[MediStock status] Unknown ${domain} status (not mapped to draft): ${JSON.stringify(raw)}`,
  );
}

// ---------------------------------------------------------------------------
// Type guards
// ---------------------------------------------------------------------------

export function isRequisitionStatus(value: string): value is RequisitionStatus {
  return (REQUISITION_STATUSES as readonly string[]).includes(value);
}

export function isTransferStatus(value: string): value is TransferStatus {
  return (TRANSFER_STATUSES as readonly string[]).includes(value);
}

export function isUnknownRequisitionStatus(
  value: string,
): value is UnknownRequisitionStatus {
  return value === UNKNOWN_REQUISITION_STATUS;
}

export function isUnknownTransferStatus(
  value: string,
): value is UnknownTransferStatus {
  return value === UNKNOWN_TRANSFER_STATUS;
}

export function isRequisitionStatusResolvable(
  value: string,
): value is RequisitionStatusResolvable {
  return isRequisitionStatus(value) || isUnknownRequisitionStatus(value);
}

export function isTransferStatusResolvable(
  value: string,
): value is TransferStatusResolvable {
  return isTransferStatus(value) || isUnknownTransferStatus(value);
}

export function isCanonicalRequisitionStatus(
  status: RequisitionStatusResolvable,
): status is RequisitionStatus {
  return status !== UNKNOWN_REQUISITION_STATUS;
}

export function isCanonicalTransferStatus(
  status: TransferStatusResolvable,
): status is TransferStatus {
  return status !== UNKNOWN_TRANSFER_STATUS;
}

// ---------------------------------------------------------------------------
// Normalize / resolve
// ---------------------------------------------------------------------------

/**
 * Maps raw DB/UI strings to a canonical status, or undefined if invalid/empty.
 * Legacy aliases are resolved; unknown values never fall back to draft.
 */
export function normalizeRequisitionStatus(
  raw: string | null | undefined,
): RequisitionStatus | undefined {
  if (raw === UNKNOWN_REQUISITION_STATUS) return undefined;
  if (raw == null || raw.trim() === '') {
    warnUnknownStatus('requisition', raw ?? '(empty)');
    return undefined;
  }
  const trimmed = raw.trim();
  const alias = LEGACY_REQUISITION_STATUS_ALIASES[trimmed];
  if (alias) return alias;
  if (isRequisitionStatus(trimmed)) return trimmed;
  warnUnknownStatus('requisition', trimmed);
  return undefined;
}

export function normalizeTransferStatus(
  raw: string | null | undefined,
): TransferStatus | undefined {
  if (raw === UNKNOWN_TRANSFER_STATUS) return undefined;
  if (raw == null || raw.trim() === '') {
    warnUnknownStatus('transfer', raw ?? '(empty)');
    return undefined;
  }
  const trimmed = raw.trim();
  const alias = LEGACY_TRANSFER_STATUS_ALIASES[trimmed];
  if (alias) return alias;
  if (isTransferStatus(trimmed)) return trimmed;
  warnUnknownStatus('transfer', trimmed);
  return undefined;
}

/** Model/UI field: canonical status or explicit unknown sentinel */
export function resolveRequisitionStatus(
  raw: string | null | undefined,
): RequisitionStatusResolvable {
  return normalizeRequisitionStatus(raw) ?? UNKNOWN_REQUISITION_STATUS;
}

export function resolveTransferStatus(
  raw: string | null | undefined,
): TransferStatusResolvable {
  return normalizeTransferStatus(raw) ?? UNKNOWN_TRANSFER_STATUS;
}

// ---------------------------------------------------------------------------
// Presentation helpers
// ---------------------------------------------------------------------------

export function getRequisitionStatusPresentation(
  raw: string | null | undefined,
): RequisitionStatusPresentation {
  if (raw === UNKNOWN_REQUISITION_STATUS) {
    return {
      status: UNKNOWN_REQUISITION_STATUS,
      ...UNKNOWN_REQUISITION_PRESENTATION,
    };
  }
  const canonical = normalizeRequisitionStatus(raw);
  if (canonical) {
    return { status: canonical, ...REQUISITION_STATUS_PRESENTATION[canonical] };
  }
  return {
    status: UNKNOWN_REQUISITION_STATUS,
    ...UNKNOWN_REQUISITION_PRESENTATION,
  };
}

export function getTransferStatusPresentation(
  raw: string | null | undefined,
): TransferStatusPresentation {
  if (raw === UNKNOWN_TRANSFER_STATUS) {
    return {
      status: UNKNOWN_TRANSFER_STATUS,
      ...UNKNOWN_TRANSFER_PRESENTATION,
    };
  }
  const canonical = normalizeTransferStatus(raw);
  if (canonical) {
    return { status: canonical, ...TRANSFER_STATUS_PRESENTATION[canonical] };
  }
  return {
    status: UNKNOWN_TRANSFER_STATUS,
    ...UNKNOWN_TRANSFER_PRESENTATION,
  };
}

// ---------------------------------------------------------------------------
// Filters / metrics helpers
// ---------------------------------------------------------------------------

export function transferMatchesTab(
  rawStatus: string | null | undefined,
  tab: 'all' | TransferStatus,
): boolean {
  if (tab === 'all') return true;
  const canonical = normalizeTransferStatus(rawStatus);
  return canonical === tab;
}

export function isOpenRequisitionStatus(raw: string | null | undefined): boolean {
  if (raw === UNKNOWN_REQUISITION_STATUS) return false;
  if (isRequisitionStatus(raw)) {
    return OPEN_REQUISITION_STATUSES.includes(raw);
  }
  const canonical = normalizeRequisitionStatus(raw);
  return (
    canonical != null && OPEN_REQUISITION_STATUSES.includes(canonical)
  );
}

function isRequisitionCloseRemainingFromStatus(
  status: RequisitionStatus,
): status is RequisitionCloseRemainingFromStatus {
  return REQUISITION_CLOSE_REMAINING_FROM_STATUSES.some(s => s === status);
}

export function isRequisitionCloseRemainingEligible(
  status: RequisitionStatusResolvable,
): boolean {
  return (
    isCanonicalRequisitionStatus(status) &&
    isRequisitionCloseRemainingFromStatus(status)
  );
}

export function isInTransitTransferStatus(
  raw: string | null | undefined,
): boolean {
  const canonical = normalizeTransferStatus(raw);
  return (
    canonical != null && IN_TRANSIT_TRANSFER_STATUSES.includes(canonical)
  );
}
