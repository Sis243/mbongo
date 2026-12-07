import { strict as assert } from 'node:assert';
import { PrismaService } from '../src/prisma/prisma.service';
import { SavingsGoalsService } from '../src/savings-goals/savings-goals.service';
import { TontineService } from '../src/tontine/tontine.service';
import { TransactionsService } from '../src/transactions/transactions.service';

async function main() {
  const raw = process.env.QA_DATABASE_URL;
  if (!raw) throw new Error('QA_DATABASE_URL required');
  const url = new URL(raw);
  if (url.hostname !== '127.0.0.1' || !['54331', '54332'].includes(url.port) || !/^\/mbongo_community_qa(?:_\d+)?$/.test(url.pathname)) throw new Error('Only isolated local community QA database is allowed');
  for (const key of ['DATABASE_URL', 'MBONGO_URL', 'DATABASE_URL_UNPOOLED', 'MBONGO_URL_UNPOOLED']) process.env[key] = raw;
  const db = new PrismaService();
  await db.$connect();
  try {
    assert.equal(await db.user.count(), 0, 'Requires fresh empty fixtures; never deletes existing users');
    for (const id of ['a', 'b', 'c']) await db.user.create({ data: {
      id, name: `Fixture ${id}`, phone: `+24300000000${id === 'a' ? 1 : id === 'b' ? 2 : 3}`, pinHash: 'no-real-login',
      wallet: { create: { balance: 5000, usdBalance: 20 } }, kycSubmissions: { create: { status: 'APPROVED' } },
    } });
    const savings = new SavingsGoalsService(db);
    const tontines = new TontineService(db);
    let notifications = 0;
    const requests = new TransactionsService(db, { send: async () => { throw new Error('No external sends allowed'); } } as never,
      { push: async () => { notifications++; } } as never, {} as never, null as never, null as never);
    const usd = async (userId: string) => (await db.wallet.findUniqueOrThrow({ where: { userId } })).usdBalance;

    const goal = await savings.create('a', { name: 'Projet', targetAmount: 1.5, currency: 'USD' });
    await Promise.all([savings.deposit('a', goal.id, { amount: 1.5, idempotencyKey: 'deposit-1' }), savings.deposit('a', goal.id, { amount: 1.5, idempotencyKey: 'deposit-1' })]);
    assert.equal(String(await usd('a')), String(18.5));
    assert.equal((await db.savingsGoal.findUniqueOrThrow({ where: { id: goal.id } })).status, 'COMPLETED');
    await assert.rejects(savings.deposit('a', goal.id, { amount: 2, idempotencyKey: 'deposit-1' }));
    await assert.rejects(savings.withdraw('b', goal.id, { amount: .5 }));
    await Promise.all([savings.withdraw('a', goal.id, { amount: .5, idempotencyKey: 'withdraw-1' }), savings.withdraw('a', goal.id, { amount: .5, idempotencyKey: 'withdraw-1' })]);
    assert.equal(String(await usd('a')), String(19));
    assert.equal((await db.savingsGoal.findUniqueOrThrow({ where: { id: goal.id } })).status, 'ACTIVE');
    await Promise.all([savings.cancel('a', goal.id), savings.cancel('a', goal.id)]);
    assert.equal(String(await usd('a')), String(20));
    const cents = await savings.create('a', { name: 'Centimes', targetAmount: .3, currency: 'USD' });
    await savings.deposit('a', cents.id, { amount: .3, idempotencyKey: 'cents-deposit' });
    await savings.withdraw('a', cents.id, { amount: .1, idempotencyKey: 'cents-withdraw-1' });
    await savings.withdraw('a', cents.id, { amount: .2, idempotencyKey: 'cents-withdraw-2' });
    assert.equal(String((await db.savingsGoal.findUniqueOrThrow({ where: { id: cents.id } })).savedAmount), String(0));
    assert.equal((await db.transaction.findFirstOrThrow({ where: { type: 'SAVINGS_WITHDRAW' } })).receiverId, 'a');
    assert.ok(Math.abs(Number(await usd('a')) - 20) < 1e-9);
    console.log('PASS savings: cents, ownership, completion/reopening, concurrent replay and one cancellation refund');

    const group = await tontines.create('a', { name: 'Groupe', amount: 1, currency: 'USD', maxMembers: 2, acceptedFeePercent: 0.5, acceptedFixedFee: 0 });
    assert.match(group.inviteCode, /^[A-Z0-9]{6}$/);
    await tontines.join(group.inviteCode.toLowerCase(), 'b', { acceptedFeePercent: 0.5, acceptedFixedFee: 0 });
    await tontines.start(group.id, 'a');
    await assert.rejects(tontines.getDetail(group.id, 'c'));
    await assert.rejects(tontines.checkOverdueRounds(group.id, 'c'));
    let detail = await tontines.getDetail(group.id, 'a');
    const firstRound = detail.activeRound!.id;
    await tontines.contribute(group.id, 'a', firstRound);
    const repeated = await Promise.allSettled([tontines.contribute(group.id, 'b', firstRound), tontines.contribute(group.id, 'b', firstRound)]);
    assert.equal(repeated.filter(r => r.status === 'fulfilled').length, 1);
    assert.equal(String(await usd('a')), String(20.99)); assert.equal(String(await usd('b')), String(19));
    detail = await tontines.getDetail(group.id, 'a');
    assert.notEqual(detail.activeRound!.id, firstRound);
    await assert.rejects(tontines.cancel(group.id, 'a'));
    await tontines.contribute(group.id, 'a', detail.activeRound!.id);
    await tontines.contribute(group.id, 'b', detail.activeRound!.id);
    assert.equal((await tontines.getDetail(group.id, 'a')).status, 'COMPLETED');
    assert.equal(String(await usd('a')), String(19.99)); assert.equal(String(await usd('b')), String(19.99));
    console.log('PASS Likelemba: join, creator start, current tour, duplicate final contribution, two pots, unauthorized access');

    await assert.rejects(requests.createMoneyRequest({ requesterId: 'a', targetPhone: '+243999999999', amount: 1 }));
    await assert.rejects(requests.createMoneyRequest({ requesterId: 'a', targetId: 'a', amount: 1 }));
    await assert.rejects(requests.createMoneyRequest({ requesterId: 'a', targetId: 'b', amount: 1, channel: 'Alias' }));
    const payload = { requesterId: 'a', targetPhone: '+243 000 000 002', amount: 1.5, currency: 'USD', reason: 'Projet', idempotencyKey: 'request-1' };
    const created = await Promise.all([requests.createMoneyRequest(payload), requests.createMoneyRequest(payload)]);
    assert.equal(created[0].id, created[1].id); assert.equal(notifications, 1);
    assert.equal(String(await usd('a')), String(19.99)); assert.equal(String(await usd('b')), String(19.99));
    await assert.rejects(requests.createMoneyRequest({ ...payload, amount: 2 }));
    const id = created[0].id as string;
    await assert.rejects(requests.processApproval(id, 'c', 'approve'));
    await Promise.all([requests.processApproval(id, 'b', 'approve', 0.02), requests.processApproval(id, 'b', 'approve', 0.02)]);
    assert.equal(String(await usd('a')), String(21.49)); assert.equal(String(await usd('b')), String(18.47));
    assert.equal(await db.walletLedgerEntry.count({ where: { transactionId: id } }), 2);
    await assert.rejects(requests.processApproval(id, 'b', 'reject'));
    const reject = await requests.createMoneyRequest({ ...payload, idempotencyKey: 'request-2' });
    await requests.processApproval(reject.id as string, 'b', 'reject');
    await assert.rejects(requests.processApproval(reject.id as string, 'b', 'approve'));
    const cancelled = await requests.createMoneyRequest({ ...payload, idempotencyKey: 'request-3' });
    await assert.rejects(requests.cancelMoneyRequest(cancelled.id as string, 'b'));
    await requests.cancelMoneyRequest(cancelled.id as string, 'a');
    await assert.rejects(requests.processApproval(cancelled.id as string, 'b', 'approve'));
    assert.equal((await requests.listMoneyRequests('a')).length, 3);
    assert.equal((await requests.listMoneyRequests('c')).length, 0);
    assert.equal(String(await usd('a')), String(21.49)); assert.equal(String(await usd('b')), String(18.47));
    assert.equal(String((await db.wallet.aggregate({ _sum: { balance: true, usdBalance: true } }))._sum.balance), String(15000));
    assert.equal(String((await db.wallet.aggregate({ _sum: { usdBalance: true } }))._sum.usdBalance), String(59.96));
    console.log('PASS requests: real recipient, USD, duplicate creation/payment, rejection, cancellation, private history, conserved CDF/USD');
  } finally { await db.$disconnect(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
