import type { Json } from './types';
import type { Tables } from '@/integrations/supabase/types';

import type {
  RequisitionStatus,
  TransferStatus,
} from '@/domain/statusRegistry';

/**
 * Raw generated rows from Supabase
 */
export type GeneratedRequisitionRow = Tables<'requisitions'>;
export type GeneratedTransferRow = Tables<'transfers'>;

/**
 * Hardened DB-layer status contracts
 *
 * NOTE:
 * DB still exposes status as string because
 * statuses are CHECK constraints, not PG ENUMs.
 *
 * These bridge types connect generated DB rows
 * with canonical registry unions.
 */
export type DbRequisitionRow =
  Omit<GeneratedRequisitionRow, 'status'> & {
    status: RequisitionStatus;
  };

export type DbTransferRow =
  Omit<GeneratedTransferRow, 'status'> & {
    status: TransferStatus;
  };

/**
 * DB-layer status aliases
 */
export type DbRequisitionStatus = DbRequisitionRow['status'];
export type DbTransferStatus = DbTransferRow['status'];
export type RpcPayload = Record<string, Json | undefined>;
export type WithCanonicalStatus<
  T,
  TStatus extends string,
> = Omit<T, 'status'> & {
  status: TStatus;
};
export type RequisitionQueryRow<T> =
  WithCanonicalStatus<T, RequisitionStatus>;

export type TransferQueryRow<T> =
  WithCanonicalStatus<T, TransferStatus>;