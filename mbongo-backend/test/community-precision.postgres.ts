import { strict as assert } from 'node:assert';
import { Prisma } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { SavingsGoalsService } from '../src/savings-goals/savings-goals.service';
import { SavingsGoalsController } from '../src/savings-goals/savings-goals.controller';
import { TontineService } from '../src/tontine/tontine.service';
import { TontineController } from '../src/tontine/tontine.controller';
import { BackofficeService } from '../src/backoffice/backoffice.service';
import { TransactionsService } from '../src/transactions/transactions.service';
import { TransactionsController } from '../src/transactions/transactions.controller';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';
import { MoneyResponseInterceptor } from '../src/common/money-response.interceptor';

async function main() {
  const raw = process.env.QA_DATABASE_URL;
  if (!raw) throw new Error('QA_DATABASE_URL required');
  const url = new URL(raw);
  if (
    url.hostname !== '127.0.0.1' ||
    url.port !== '54332' ||
    !/^\/mbongo_precision_qa(?:_\d+)?$/.test(url.pathname)
  )
    throw new Error('Only the isolated local precision QA database is allowed');
  for (const key of [
    'MBONGO_URL',
    'DATABASE_URL',
    'MBONGO_URL_UNPOOLED',
    'DATABASE_URL_UNPOOLED',
  ])
    process.env[key] = raw;
  process.env.NODE_ENV = 'test';
  const db = new PrismaService();
  await db.$connect();
  const savings = new SavingsGoalsService(db);
  const tontines = new TontineService(db);
  const backoffice = new BackofficeService(
    db,
    {} as never,
    {} as never,
    {} as never,
    undefined as never,
    undefined as never,
  );
  const movements = new TransactionsService(
    db,
    {} as never,
    { push: async () => undefined } as never,
    { send: async () => undefined } as never,
    undefined as never,
    undefined as never,
  );
  const module = await Test.createTestingModule({
    controllers: [
      SavingsGoalsController,
      TontineController,
      TransactionsController,
    ],
    providers: [
      { provide: PrismaService, useValue: db },
      { provide: SavingsGoalsService, useValue: savings },
      { provide: TontineService, useValue: tontines },
      { provide: TransactionsService, useValue: movements },
    ],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue({
      canActivate(context: any) {
        context.switchToHttp().getRequest().user = { userId: 'a' };
        return true;
      },
    })
    .compile();
  const app = module.createNestApplication();
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalInterceptors(new MoneyResponseInterceptor());
  await app.listen(0, '127.0.0.1');
  const origin = await app.getUrl();
  const wallet = (userId = 'a') =>
    db.wallet.findUniqueOrThrow({ where: { userId } });
  const admin = {
    sub: 'qa-admin',
    sid: 'qa-session',
    phone: '+243000000090',
    roles: [],
    permissions: [],
    type: 'admin' as const,
  };
  try {
    assert.equal(
      await db.user.count(),
      0,
      'Requires an empty QA database; never deletes existing records',
    );
    for (const [i, id] of ['a', 'b', 'c'].entries())
      await db.user.create({
        data: {
          id,
          name: 'Fictitious ' + id,
          phone: '+24300000009' + i,
          pinHash: 'not-a-login',
          wallet: { create: { balance: 5000, usdBalance: 20 } },
        },
      });

    const goal = await savings.create('a', {
      name: 'Centimes CDF',
      targetAmount: 1000.01,
      currency: 'CDF',
    });
    await savings.deposit('a', goal.id, {
      amount: 500.01,
      idempotencyKey: 'cdf-first',
    });
    await savings.deposit('a', goal.id, {
      amount: 499.99,
      idempotencyKey: 'cdf-second',
    });
    assert.equal(
      (await db.savingsGoal.findUniqueOrThrow({ where: { id: goal.id } }))
        .status,
      'ACTIVE',
    );
    const complete = await savings.deposit('a', goal.id, {
      amount: 0.01,
      idempotencyKey: 'cdf-final',
    });
    assert.equal(complete.status, 'COMPLETED');
    assert.equal(complete.savedAmount.toString(), '1000.01');
    await savings.withdraw('a', goal.id, {
      amount: 1000.01,
      idempotencyKey: 'cdf-withdraw',
    });
    assert.equal((await wallet()).balance.toString(), '5000');

    const cents = await savings.create('a', {
      name: 'Exact USD',
      targetAmount: 0.3,
      currency: 'USD',
    });
    await savings.deposit('a', cents.id, {
      amount: 0.1,
      idempotencyKey: 'usd-a',
    });
    const funded = await savings.deposit('a', cents.id, {
      amount: 0.2,
      idempotencyKey: 'usd-b',
    });
    assert.equal(funded.savedAmount.toString(), '0.3');
    assert.equal(funded.status, 'COMPLETED');
    const withdrawals = await Promise.allSettled(
      ['withdraw-a', 'withdraw-b'].map((key) =>
        savings.withdraw('a', cents.id, { amount: 0.2, idempotencyKey: key }),
      ),
    );
    assert.equal(withdrawals.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(
      (
        await db.savingsGoal.findUniqueOrThrow({ where: { id: cents.id } })
      ).savedAmount.toString(),
      '0.1',
    );
    await Promise.all([
      savings.cancel('a', cents.id),
      savings.cancel('a', cents.id),
    ]);
    assert.equal((await wallet()).usdBalance.toString(), '20');
    assert.equal(
      await db.walletLedgerEntry.count({
        where: {
          entryType: 'SAVINGS_REFUND',
          metadata: { contains: cents.id },
        },
      }),
      1,
    );
    await assert.rejects(savings.deposit('a', goal.id, { amount: 0.001 }));
    await assert.rejects(savings.withdraw('b', goal.id, { amount: 1 }));

    // A journal failure rolls back both the savings increment and the wallet debit.
    const rollbackGoal = await savings.create('a', {
      name: 'Rollback',
      targetAmount: 1,
      currency: 'USD',
    });
    const broken = {
      $transaction: (
        work: (tx: Prisma.TransactionClient) => Promise<unknown>,
        options: object,
      ) =>
        db.$transaction(
          (tx) =>
            work(
              new Proxy(tx, {
                get(target, prop) {
                  return prop === 'walletLedgerEntry'
                    ? {
                        create: async () => {
                          throw new Error('journal-unavailable');
                        },
                      }
                    : Reflect.get(target, prop);
                },
              }),
            ),
          options,
        ),
    };
    await assert.rejects(
      new SavingsGoalsService(broken as never).deposit('a', rollbackGoal.id, {
        amount: 0.1,
        idempotencyKey: 'rollback',
      }),
      /journal-unavailable/,
    );
    assert.equal((await wallet()).usdBalance.toString(), '20');
    assert.equal(
      (
        await db.savingsGoal.findUniqueOrThrow({
          where: { id: rollbackGoal.id },
        })
      ).savedAmount.toString(),
      '0',
    );
    assert.equal(
      await db.transaction.count({
        where: { idempotencyKey: 'savings:a:rollback' },
      }),
      0,
    );

    // Three exact 0.10 contributions form a 0.30 pot in each of three rounds.
    const group = await tontines.create('a', {
      name: 'Trois centimes',
      acceptedFeePercent: 0.5, acceptedFixedFee: 0,
      amount: 0.1,
      currency: 'USD',
      maxMembers: 3,
    });
    await tontines.join(group.inviteCode, 'b', { acceptedFeePercent: 0.5, acceptedFixedFee: 0 });
    await tontines.join(group.inviteCode, 'c', { acceptedFeePercent: 0.5, acceptedFixedFee: 0 });
    await tontines.start(group.id, 'a');
    for (let round = 0; round < 3; round++) {
      const detail = await tontines.getDetail(group.id, 'a');
      assert.ok(detail.activeRound);
      const roundId = detail.activeRound.id;
      assert.equal(detail.activeRound.targetAmount.toString(), '0.3');
      await tontines.contribute(group.id, 'a', roundId);
      await tontines.contribute(group.id, 'b', roundId);
      const last = await Promise.allSettled([
        tontines.contribute(group.id, 'c', roundId),
        tontines.contribute(group.id, 'c', roundId),
      ]);
      assert.equal(last.filter((r) => r.status === 'fulfilled').length, 1);
    }
    assert.equal((await tontines.getDetail(group.id, 'a')).status, 'COMPLETED');
    for (const id of ['a', 'b', 'c'])
      assert.equal((await wallet(id)).usdBalance.toString(), '20');
    const pots = await db.walletLedgerEntry.findMany({
      where: { entryType: 'TONTINE_POT', metadata: { contains: group.id } },
    });
    assert.equal(pots.length, 3);
    assert.ok(pots.every((p) => p.amount.equals('0.3')));
    const refundable = await tontines.create('a', {
      name: 'Annulation centimes',
      acceptedFeePercent: 0.5, acceptedFixedFee: 0,
      amount: 0.1,
      currency: 'USD',
      maxMembers: 3,
    });
    await tontines.join(refundable.inviteCode, 'b', { acceptedFeePercent: 0.5, acceptedFixedFee: 0 });
    await tontines.join(refundable.inviteCode, 'c', { acceptedFeePercent: 0.5, acceptedFixedFee: 0 });
    await tontines.start(refundable.id, 'a');
    const active = (await tontines.getDetail(refundable.id, 'a')).activeRound!
      .id;
    await tontines.contribute(refundable.id, 'a', active);
    await tontines.contribute(refundable.id, 'b', active);
    await Promise.all([
      tontines.cancel(refundable.id, 'a'),
      tontines.cancel(refundable.id, 'a'),
    ]);
    for (const id of ['a', 'b', 'c'])
      assert.equal((await wallet(id)).usdBalance.toString(), '20');

    await db.businessApplication.create({
      data: {
        userId: 'a',
        role: 'AGENT',
        status: 'APPROVED',
        businessName: 'QA',
        location: 'Local',
        policySnapshot: '{}',
      },
    });
    const agent = await db.cashAgent.create({
      data: {
        id: 'qa-agent',
        code: 'QA-PRECISION',
        name: 'Agent QA',
        phone: '+243000000090',
        status: 'ACTIVE',
        commissionBalance: 0,
      },
    });
    await db.cashAgent.update({
      where: { id: agent.id },
      data: { commissionBalance: { increment: 0.1 } },
    });
    await db.cashAgent.update({
      where: { id: agent.id },
      data: { commissionBalance: { increment: 0.2 } },
    });
    const settled = await Promise.allSettled([
      backoffice.settleCashAgentCommission(agent.id, {}, admin),
      backoffice.settleCashAgentCommission(agent.id, {}, admin),
    ]);
    assert.equal(settled.filter((r) => r.status === 'fulfilled').length, 1);
    const payout = await db.cashAgentCommissionPayout.findFirstOrThrow({
      where: { agentId: agent.id },
    });
    assert.equal(payout.amount.toString(), '0.3');
    assert.equal(payout.previousBalance.toString(), '0.3');
    assert.equal(payout.nextBalance.toString(), '0');
    assert.equal(
      (
        await db.cashAgent.findUniqueOrThrow({ where: { id: agent.id } })
      ).commissionBalance.toString(),
      '0',
    );

    await db.cashAgent.update({
      where: { id: agent.id },
      data: { commissionBalance: 0.3 },
    });
    await Promise.all([
      backoffice.settleCashAgentCommission(agent.id, {}, admin),
      db.cashAgent.update({
        where: { id: agent.id },
        data: { commissionBalance: { increment: 0.1 } },
      }),
    ]);
    const payouts = await db.cashAgentCommissionPayout.aggregate({
      where: { agentId: agent.id },
      _sum: { amount: true },
    });
    const retained = await db.cashAgent.findUniqueOrThrow({
      where: { id: agent.id },
    });
    assert.equal(
      payouts._sum.amount!.plus(retained.commissionBalance).toString(),
      '0.7',
    );

    // Exercise commission calculation through a development-only simulated deposit.
    await db.transactionFee.upsert({
      where: { id: 'add-money' },
      create: {
        id: 'add-money',
        title: 'QA',
        maxAmount: 5000000,
        minAmount: 0,
        fixedFee: 0,
        percentFee: 0.5,
        agentFixedCommission: 0,
        agentPercentCommission: 0.5,
      },
      update: {
        minAmount: 0,
        fixedFee: 0,
        percentFee: 0.5,
        agentFixedCommission: 0,
        agentPercentCommission: 0.5,
      },
    });
    const priorCommission = retained.commissionBalance;
    await movements.createDeposit({
      userId: 'a',
      amount: 29,
      expectedFee: 0.15,
      currency: 'CDF',
      source: 'CASH',
      agentId: agent.id,
      idempotencyKey: 'qa-commission',
    });
    assert.equal(
      (
        await db.cashAgent.findUniqueOrThrow({ where: { id: agent.id } })
      ).commissionBalance
        .minus(priorCommission)
        .toString(),
      '0.15',
    );
    await assert.rejects(
      backoffice.upsertCashAgent(
        { code: 'INVALID', name: 'Invalid', dailyCashInLimit: 0.001 },
        admin,
      ),
    );

    // The real controllers still return JSON numbers after decimal storage.
    const savingsJson = await fetch(origin + '/savings-goals').then((r) =>
      r.json(),
    );
    assert.ok(
      savingsJson.every(
        (g: { savedAmount: unknown; targetAmount: unknown }) =>
          typeof g.savedAmount === 'number' &&
          typeof g.targetAmount === 'number',
      ),
    );
    const tontineJson = await fetch(origin + '/tontines/' + group.id).then(
      (r) => r.json(),
    );
    assert.equal(typeof tontineJson.amount, 'number');
    assert.equal(tontineJson.rounds[0].targetAmount, 0.3);
    const payoutJson = await fetch(origin + '/transactions/agent/payouts').then(
      (r) => r.json(),
    );
    assert.equal(typeof payoutJson.total, 'number');
    assert.ok(
      payoutJson.payouts.every(
        (p: { amount: unknown }) => typeof p.amount === 'number',
      ),
    );
    console.log(
      'PASS PostgreSQL + HTTP: exact savings completion/withdrawals/refunds, three decimal tontine pots, concurrent cancellation, journal rollback, one commission payout, concurrent accrual preserved, half-cent commission rounding and numeric JSON. All providers simulated.',
    );
  } finally {
    await app.close();
    await db.$disconnect();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
