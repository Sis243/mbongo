import { z } from 'zod';
export const reviewDocumentSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('VERIFIED') }).strict(),
  z.object({ status: z.literal('REJECTED'), reason: z.string().trim().min(10).max(500) }).strict(),
]);
export type ReviewDocumentDto = z.infer<typeof reviewDocumentSchema>;
