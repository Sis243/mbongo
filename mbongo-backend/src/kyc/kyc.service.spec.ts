import { BadRequestException } from '@nestjs/common';
import { KycService } from './kyc.service';

describe('KycService submit', () => {
  const sample = () => { const buffer = Buffer.from('%PDF-1.7'); return { buffer, size: buffer.length, mimetype: 'application/pdf', originalname: 'fixture.pdf', fieldname: 'front' }; };
  beforeEach(() => { delete process.env.FIREBASE_SERVICE_ACCOUNT; });
  const createService = (latestStatus?: string) => {
    const submission = {
      id: 'kyc-1',
      userId: 'user-1',
      status: 'SUBMITTED',
      documentType: 'Passeport',
      documents: [{ id: 'doc-1', side: 'FRONT', fileUrl: 'https://files/front.jpg' }],
    };

    const tx = {
      kycSubmission: {
        create: jest.fn().mockResolvedValue(submission),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
    };

    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(null) },
      kycSubmission: {
        findFirst: jest.fn().mockResolvedValue(latestStatus ? { status: latestStatus } : null),
      },
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) => callback(tx)),
    };

    const service = new KycService(prisma as never, null as never, null as never, null as never, null as never);
    return { service, prisma, tx };
  };

  it('creates a first KYC submission', async () => {
    const { service, tx } = createService();

    await service.submitUpload('user-1', 'Passeport', { front: sample(), selfie: sample() });

    expect(tx.kycSubmission.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'user-1',
          status: 'SUBMITTED',
          documentType: 'Passeport',
        }),
      }),
    );
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'KYC_SUBMITTED_UPLOAD',
        }),
      }),
    );
  });

  it('refuses links instead of uploaded files', async () => {
    const { service } = createService();
    await expect(service.submit('user-1', { documentType: 'Passeport', frontUrl: 'https://example.invalid/front.jpg' })).rejects.toThrow('Téléversez');
  });

  it('blocks a duplicate pending KYC submission', async () => {
    const { service, tx } = createService('SUBMITTED');

    await expect(
      service.submitUpload('user-1', 'Passeport', { front: sample(), selfie: sample() }),
    ).rejects.toThrow(BadRequestException);
    expect(tx.kycSubmission.create).not.toHaveBeenCalled();
  });

  it('blocks submission after approval', async () => {
    const { service, tx } = createService('APPROVED');

    await expect(
      service.submitUpload('user-1', 'Passeport', { front: sample(), selfie: sample() }),
    ).rejects.toThrow('Votre verification KYC est deja validee');
    expect(tx.kycSubmission.create).not.toHaveBeenCalled();
  });

  it('allows resubmission after rejection', async () => {
    const { service, tx } = createService('REJECTED');

    await service.submitUpload('user-1', 'Passeport', { front: sample(), selfie: sample() });

    expect(tx.kycSubmission.create).toHaveBeenCalledTimes(1);
  });
});
