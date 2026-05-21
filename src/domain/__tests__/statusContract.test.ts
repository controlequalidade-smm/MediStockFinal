import { describe, test, expect } from 'vitest';

import {
    REQUISITION_STATUSES,
    TRANSFER_STATUSES,
  } from '@/domain/statusRegistry';
  
  const EXPECTED_REQUISITION_STATUSES = [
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
  
  const EXPECTED_TRANSFER_STATUSES = [
    'draft',
    'dispatched',
    'partially_received',
    'received',
    'rejected',
    'cancelled',
  ] as const;
  
  describe('status contract', () => {
    test('requisition statuses match canonical contract', () => {
      expect([...REQUISITION_STATUSES].sort()).toEqual(
        [...EXPECTED_REQUISITION_STATUSES].sort()
      );
    });
  
    test('transfer statuses match canonical contract', () => {
      expect([...TRANSFER_STATUSES].sort()).toEqual(
        [...EXPECTED_TRANSFER_STATUSES].sort()
      );
    });
  });