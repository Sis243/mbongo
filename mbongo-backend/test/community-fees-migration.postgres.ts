import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { PrismaService } from '../src/prisma/prisma.service';

async function main() {
  const raw = process.env.QA_DATABASE_URL;
  if (!raw) throw Error('QA_DATABASE_URL required');
  const target = new URL(raw);
  if (
    target.hostname !== '127.0.0.1' ||
    target.port !== '54332' ||
    target.pathname !== '/mbongo_precision_qa_20261130'
  )
    throw Error(
      'Only the existing local precision QA fixture database is allowed',
    );
  for (const key of [
    'DATABASE_URL',
    'MBONGO_URL',
    'DATABASE_URL_UNPOOLED',
    'MBONGO_URL_UNPOOLED',
  ])
    process.env[key] = raw;
  const db = new PrismaService();
  try {
    const before = await db.$queryRaw<
      {
        id: string;
        targetAmount: unknown;
        collectedAmount: unknown;
        status: string;
      }[]
    >`SELECT "id", "targetAmount", "collectedAmount", "status" FROM "TontineRound" ORDER BY "id"`;
    assert.ok(before.length > 0, 'A real legacy fixture is required');
    const wallets = await db.wallet.findMany({ orderBy: { id: 'asc' } });
    const tariffs = await db.transactionFee.findMany({
      orderBy: { id: 'asc' },
    });
    const exists = await db.$queryRaw<
      { count: bigint }[]
    >`SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'Tontine' AND column_name = 'payoutFeePercent'`;
    assert.equal(
      Number(exists[0].count),
      0,
      'This test requires a database before the fee migration; never resets it',
    );
    execFileSync(
      process.execPath,
      [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'],
      { env: process.env, stdio: 'pipe' },
    );
    const after = await db.$queryRaw<
      {
        id: string;
        targetAmount: unknown;
        collectedAmount: unknown;
        status: string;
      }[]
    >`SELECT "id", "targetAmount", "collectedAmount", "status" FROM "TontineRound" ORDER BY "id"`;
    assert.deepEqual(after, before);
    assert.deepEqual(
      await db.wallet.findMany({ orderBy: { id: 'asc' } }),
      wallets,
    );
    assert.deepEqual(
      await db.transactionFee.findMany({
        where: { id: { notIn: ['tontine', 'money-request'] } },
        orderBy: { id: 'asc' },
      }),
      tariffs,
    );
    assert.equal(
      await db.tontine.count({
        where: {
          OR: [
            { payoutFeePercent: { not: 0 } },
            { payoutFixedFee: { not: 0 } },
          ],
        },
      }),
      0,
    );
    const rounds = await db.tontineRound.findMany();
    assert.ok(
      rounds.every(
        (round) =>
          round.payoutFee.isZero() &&
          round.netPayoutAmount?.equals(round.targetAmount),
      ),
    );
    console.log(
      'PASS legacy fee migration: unchanged wallets, round amounts/statuses and other tariffs; historical agreements remain free with gross = net, new 1% and 0.5% rules added only.',
    );
  } finally {
    await db.$disconnect();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
