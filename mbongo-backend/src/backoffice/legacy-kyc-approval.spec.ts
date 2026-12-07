import { BackofficeService } from './backoffice.service';
import type { AdminJwtPayload } from '../admin-auth/admin-auth.types';

describe('legacy KYC approval route', () => {
  const admin: AdminJwtPayload = { sub: 'qa-reviewer', sid: 'qa-session', phone: '+243000000001', roles: [], permissions: ['REVIEW_KYC'], type: 'admin' };
  function setup(submitted: { id: string } | null = { id: 'submitted-file' }) {
    const db = { kycSubmission: { findFirst: jest.fn().mockResolvedValue(submitted) } };
    const service = new BackofficeService(db as never, {} as never, {} as never, {} as never, undefined as never, undefined as never);
    const review = jest.spyOn(service, 'reviewKycSubmission');
    return { db, service, review };
  }
  it.each(['AGENT', 'MERCHANT'] as const)('cannot grant %s access through a KYC approval', async userType => {
    const { db, service, review } = setup();
    await expect(service.forceApproveKyc('customer', { userType }, admin)).rejects.toThrow('dossier professionnel');
    expect(db.kycSubmission.findFirst).not.toHaveBeenCalled();
    expect(review).not.toHaveBeenCalled();
  });
  it('does not invent an approved submission when no file was submitted', async () => {
    const { service, review } = setup(null);
    await expect(service.forceApproveKyc('customer', {}, admin)).rejects.toThrow('Aucun dossier KYC soumis');
    expect(review).not.toHaveBeenCalled();
  });
  it('uses the ordinary document review and preserves its refusal', async () => {
    const { service, review } = setup();
    review.mockRejectedValue(new Error('Document not verified by this reviewer'));
    await expect(service.forceApproveKyc('customer', {}, admin)).rejects.toThrow('Document not verified');
    expect(review).toHaveBeenCalledWith('submitted-file', { status: 'APPROVED' }, admin);
  });
});
