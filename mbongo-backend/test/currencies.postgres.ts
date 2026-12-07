import { strict as assert } from 'node:assert';
import { PrismaService } from '../src/prisma/prisma.service';
import { BackofficeService } from '../src/backoffice/backoffice.service';
import { WalletService } from '../src/wallet/wallet.service';

async function main() {
  const raw = process.env.QA_DATABASE_URL;
  if (!raw) throw new Error('QA_DATABASE_URL required');
  const url = new URL(raw);
  if (url.hostname !== '127.0.0.1' || url.port !== '54329' || url.pathname !== '/mbongo_currency_qa') throw new Error('Only the isolated local currency QA database is allowed');
  process.env.MBONGO_URL = raw; process.env.DATABASE_URL = raw;
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    assert.equal(await prisma.user.count(), 0, 'Requires a fresh empty QA database; never deletes existing data');
    const fixtures = [{ id: 'qa-a', balance: 125000, usdBalance: 42.5 }, { id: 'qa-b', balance: 0, usdBalance: 15 }, { id: 'qa-c', balance: 8000, usdBalance: 0 }];
    for (const [i, fixture] of fixtures.entries()) await prisma.user.create({ data: { id: fixture.id, name: `QA ${i}`, phone: `+24300000000${i}`, pinHash: 'fictitious-not-a-login', wallet: { create: { balance: fixture.balance, usdBalance: fixture.usdBalance } } } });
    const service = new BackofficeService(prisma, {} as never, { send: async () => undefined } as never, { push: async () => undefined } as never, undefined as never, undefined);
    const wallet = new WalletService(prisma);
    const admin = { sub: 'qa-admin', phone: '000', roles: [], permissions: [], type: 'admin' } as never;
    for (const fixture of fixtures) assert.deepEqual((await wallet.getWalletSummary(fixture.id)).balances, [{ currency: 'CDF', balance: fixture.balance }, { currency: 'USD', balance: fixture.usdBalance }]);
    const dashboard = await service.getDashboard();
    assert.equal(dashboard.summary.totalBalanceCDF, 133000); assert.equal(dashboard.summary.totalBalanceUSD, 57.5);
    console.log('PASS PostgreSQL: fixtures A/B/C -> WalletService and dashboard real totals');
    const body = { amount: 10, currency: 'USD', reason: 'Isolated QA', idempotencyKey: 'qa-duplicate' };
    const repeated = await Promise.all([service.creditUserWallet('qa-a', body, admin), service.creditUserWallet('qa-a', body, admin)]);
    assert.equal(repeated.filter(result => result.replayed).length, 1);
    assert.equal(await prisma.transaction.count(), 1); assert.equal(await prisma.walletLedgerEntry.count(), 1); assert.equal(await prisma.auditLog.count(), 1);
    assert.equal((await wallet.getWalletSummary('qa-a')).usdBalance, 52.5);
    console.log('PASS PostgreSQL: simultaneous same-key requests -> one credit, one ledger and one audit');
    await assert.rejects(service.creditUserWallet('qa-b', body, admin));
    await assert.rejects(service.creditUserWallet('qa-a', { ...body, currency: 'CDF' }, admin));
    await Promise.all([
      service.creditUserWallet('qa-a', { ...body, amount: 7, idempotencyKey: 'qa-usd' }, admin),
      service.creditUserWallet('qa-a', { ...body, amount: 1000, currency: 'CDF', idempotencyKey: 'qa-cdf' }, admin),
    ]);
    assert.deepEqual((await wallet.getWalletSummary('qa-a')).balances, [{ currency: 'CDF', balance: 126000 }, { currency: 'USD', balance: 59.5 }]);
    assert.equal(await prisma.transaction.count(), 3); assert.equal(await prisma.walletLedgerEntry.count(), 3); assert.equal(await prisma.auditLog.count(), 3);
    const entries = await prisma.walletLedgerEntry.findMany();
    assert.equal(entries.filter(entry => JSON.parse(entry.metadata!).currency === 'USD').reduce((sum, entry) => sum + Number(entry.amount), 0), 17);
    assert.equal(entries.filter(entry => JSON.parse(entry.metadata!).currency === 'CDF').reduce((sum, entry) => sum + Number(entry.amount), 0), 1000);
    console.log('PASS PostgreSQL: distinct concurrent CDF/USD credits preserve both pockets and journal units; mismatched key rejected');
  } finally { await prisma.$disconnect(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
