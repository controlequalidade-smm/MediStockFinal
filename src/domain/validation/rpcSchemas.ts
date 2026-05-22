import { z } from 'zod';

export const rpcPayloadSchema = z.record(
  z.string(),
  z.unknown(),
);

export const requisitionRpcOptionsSchema = z.object({
  reason: z.string().optional(),
  payload: rpcPayloadSchema.optional(),
});

export const rejectRequisitionOptionsSchema =
  requisitionRpcOptionsSchema.extend({
    rejectedComment: z.string().optional(),
    auditReason: z.string().optional(),
  });

export const closeRequisitionOptionsSchema =
  requisitionRpcOptionsSchema.extend({
    closureComment: z.string().optional(),
    auditReason: z.string().optional(),
  });

export const transferDispatchItemSchema = z.object({
  product_id: z.string().uuid(),
  quantity_dispatched: z.number().nonnegative(),
});

export const transferReceiveItemSchema = z.object({
  product_id: z.string().uuid(),
  quantity_received: z.number().nonnegative(),
});

export const dispatchTransferItemsSchema =
  z.array(transferDispatchItemSchema);

export const receiveTransferItemsSchema =
  z.array(transferReceiveItemSchema);

export const transferRpcOptionsSchema = z.object({
  auditReason: z.string().optional(),
  payload: rpcPayloadSchema.optional(),
});

export type RpcPayloadInput =
  z.infer<typeof rpcPayloadSchema>;

export type TransferDispatchItemInput =
  z.infer<typeof transferDispatchItemSchema>;

export type TransferReceiveItemInput =
  z.infer<typeof transferReceiveItemSchema>;