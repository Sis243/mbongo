import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { PrismaService } from '../src/prisma/prisma.service';
import { BusinessApplicationsService } from '../src/business-applications/business-applications.service';

async function main() {
  const raw = process.env.QA_DATABASE_URL ?? '';
  const url = new URL(raw);
  if (url.hostname !== '127.0.0.1' || url.port !== '54333' || url.pathname !== '/mbongo_cash_qa_20261206_3') throw new Error('Requires the isolated fictitious business fixtures');
  for (const key of ['DATABASE_URL', 'DATABASE_URL_UNPOOLED', 'MBONGO_URL', 'MBONGO_URL_UNPOOLED']) process.env[key] = raw;
  const db = new PrismaService(); await db.$connect();
  try {
    await db.$transaction(async tx => {
      await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
      assert.deepEqual((await tx.user.findMany({ select: { id: true }, orderBy: { id: 'asc' } })).map(user => user.id), ['agent', 'client', 'stranger']);
      const service = new BusinessApplicationsService(tx as unknown as PrismaService);
      for (const role of ['AGENT', 'MERCHANT']) {
        const application = await tx.businessApplication.findFirstOrThrow({ where: { role, status: 'APPROVED' } });
        assert(!(await service.list('SUBMITTED', 'cash-reviewer')).some(row => row.id === application.id));
        const refreshed = await service.getForReview(application.id, 'cash-reviewer');
        assert.equal(refreshed.status, 'APPROVED'); assert.equal(refreshed.user.kycSubmissions[0].status, 'APPROVED');
        assert(refreshed.documents.length > 0);
        assert(refreshed.documents.every(doc => doc.verifiedForReviewer && !('content' in doc)));
        const otherReviewer = await service.getForReview(application.id, 'another-reviewer');
        assert(otherReviewer.documents.every(doc => !doc.verifiedForReviewer));
      }
    });
    console.log('PASS isolated PostgreSQL: approved agent and merchant dossiers remain retrievable after leaving the pending list; current KYC, reviewer-specific verification and attachment metadata only. Read-only transaction.');
  } finally { await db.$disconnect(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
