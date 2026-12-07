import { z } from 'zod';

export const reviewKycSchema = z.discriminatedUnion('status', [
  z
    .object({
      status: z.literal('APPROVED'),
      userType: z.literal('CLIENT').optional().default('CLIENT'),
    })
    .strict(),
  z
    .object({
      status: z.literal('REJECTED'),
      rejectionReason: z.string().trim().min(10).max(500),
      rejectedDocumentIds: z.array(z.string().min(1)).min(1).max(8),
    })
    .strict(),
]);

export type ReviewKycDto = z.infer<typeof reviewKycSchema>;


