import { KycService } from './kyc.service';

describe('reviewed identity is visible only in backoffice', () => {
  for (const status of ['APPROVED','REJECTED']) {
    it(`returns status and correction cause without identity documents for ${status}`, async () => {
      const prisma = { kycSubmission: { findFirst: jest.fn().mockResolvedValue({ id: 'kyc', status, userId: 'client', documentType: 'identity', rejectionReason: status === 'REJECTED' ? 'Selfie : nom illisible' : null, documents: [{ id: 'private', side: 'SELFIE', fileUrl: 'private-content' }], submittedAt: 'date', reviewedAt: 'date' }) } };
      const service = new KycService(prisma as never,null as never,null as never,null as never,null as never);
      const result = await service.getLatestForUser('client');
      expect(result).toEqual({ id: 'kyc',status,rejectionReason: status === 'REJECTED' ? 'Selfie : nom illisible' : null,submittedAt:'date',reviewedAt:'date' });
      expect(prisma.kycSubmission.findFirst).toHaveBeenCalledWith(expect.objectContaining({where:{userId:'client'}}));
    });
  }
});
