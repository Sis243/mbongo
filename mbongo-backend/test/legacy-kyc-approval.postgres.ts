import { strict as assert } from 'node:assert';
import { PrismaService } from '../src/prisma/prisma.service';
import { BackofficeService } from '../src/backoffice/backoffice.service';
import type { AdminJwtPayload } from '../src/admin-auth/admin-auth.types';

async function main() {
  const raw = process.env.QA_DATABASE_URL;
  if (!raw) throw Error('QA_DATABASE_URL required');
  const url = new URL(raw);
  if (url.hostname !== '127.0.0.1' || url.port !== '54332' || !/^\/mbongo_kyc_qa_\d+$/.test(url.pathname))
    throw Error('Only an isolated local KYC QA database is allowed');
  for (const key of ['DATABASE_URL', 'MBONGO_URL', 'DATABASE_URL_UNPOOLED', 'MBONGO_URL_UNPOOLED']) process.env[key] = raw;
  const db = new PrismaService();
  await db.$connect();
  try {
    assert.equal(await db.user.count(), 0, 'Requires a fresh QA database; never deletes data');
    const service = new BackofficeService(db, {} as never, {} as never, {} as never, undefined as never, undefined as never);
    const admin: AdminJwtPayload = { sub: 'qa-reviewer', sid: 'qa-session', phone: '+243000000099', roles: [], permissions: ['REVIEW_KYC'], type: 'admin' };
    await db.user.create({ data: { id: 'qa-customer', phone: '+243000000098', name: 'Client fictif QA', pinHash: 'not-a-login' } });
    await assert.rejects(service.forceApproveKyc('qa-customer', {}, admin), /Aucun dossier/);
    assert.equal(await db.kycSubmission.count(), 0);
    const submission = await db.kycSubmission.create({ data: {
      userId: 'qa-customer', documentType: 'Carte nationale', status: 'SUBMITTED', submittedAt: new Date(),
      documents: { create: [{ side: 'FRONT', fileUrl: 'qa-only' }, { side: 'BACK', fileUrl: 'qa-only' }, { side: 'SELFIE', fileUrl: 'qa-only' }] },
    } });
    for (const userType of ['AGENT', 'MERCHANT'] as const)
      await assert.rejects(service.forceApproveKyc('qa-customer', { userType }, admin), /dossier professionnel/);
    await assert.rejects(service.forceApproveKyc('qa-customer', {}, admin), /chaque pièce/);
    await db.kycDocument.updateMany({ where: { submissionId: submission.id }, data: { reviewStatus: 'VERIFIED', reviewedBy: 'another-reviewer' } });
    await assert.rejects(service.forceApproveKyc('qa-customer', {}, admin), /chaque pièce/);
    await db.kycDocument.updateMany({ where: { submissionId: submission.id }, data: { reviewedBy: admin.sub } });
    const approved = await service.forceApproveKyc('qa-customer', {}, admin);
    assert.equal(approved.id, submission.id);
    assert.equal(approved.status, 'APPROVED');
    assert.equal(await db.kycSubmission.count(), 1);
    assert.equal(await db.businessApplication.count(), 0);
    assert.equal(await db.userInboxItem.count({ where: { userId: 'qa-customer', type: 'KYC_APPROVED' } }), 1);
    await assert.rejects(service.forceApproveKyc('qa-customer', {}, admin), /Aucun dossier/);
    console.log('PASS real PostgreSQL: legacy KYC route requires a submitted file and every document verified by the current reviewer; no invented submission or professional access, one notification and no duplicate approval.');
  } finally { await db.$disconnect(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
