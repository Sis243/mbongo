import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { Test } from '@nestjs/testing';
import { ValidationPipe, type ExecutionContext } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { TransactionsService } from '../src/transactions/transactions.service';
import { TransactionsController } from '../src/transactions/transactions.controller';
import { CinetpayController } from '../src/cinetpay/cinetpay.controller';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';
import { MoneyResponseInterceptor } from '../src/common/money-response.interceptor';
import { BackofficeService } from '../src/backoffice/backoffice.service';

type CashResult = {
  id: string;
  code: string;
  amount: number;
  currency: string;
  fee: number;
  total: number;
  agentCommission: number;
  replayed: boolean;
  reference: string;
  status: string;
  paymentUrl: string | null;
};

async function main() {
  const raw = process.env.QA_DATABASE_URL!;
  const url = new URL(raw);
  if (
    url.hostname !== '127.0.0.1' ||
    url.port !== '54332' ||
    !/^\/mbongo_cash_fees_qa_\d+$/.test(url.pathname)
  )
    throw Error('Dedicated local cash fee QA database required');
  for (const key of [
    'DATABASE_URL',
    'MBONGO_URL',
    'DATABASE_URL_UNPOOLED',
    'MBONGO_URL_UNPOOLED',
  ])
    process.env[key] = raw;
  process.env.NODE_ENV = 'test';
  const db = new PrismaService();
  const wallet = (userId = 'client') =>
    db.wallet.findUniqueOrThrow({ where: { userId } });
  const commission = async () =>
    (
      await db.cashAgent.findUniqueOrThrow({ where: { id: 'agent' } })
    ).commissionBalance.toString();
  const deliveries: string[] = [];
  const inbox = { push: () => Promise.resolve({}) };
  const initiated: {
    transactionId: string;
    amount: number;
    currency: string;
  }[] = [];
  let loseCheckoutResponse = false;
  let verify: {
    status: 'ACCEPTED' | 'PENDING' | 'FAILED';
    amount: number;
    currency: string;
    transactionId: string;
  };
  const provider = {
    isConfigured: () => true,
    generateTransactionId: () => 'QA-' + crypto.randomUUID(),
    initiateCheckout: (request: (typeof initiated)[number]) => {
      initiated.push(request);
      if (loseCheckoutResponse)
        return Promise.reject(Error('QA lost provider response'));
      return Promise.resolve({
        notifyToken: 'qa-only-token',
        paymentUrl: 'https://payment.invalid/' + request.transactionId,
      });
    },
    verifyPayment: () => Promise.resolve(verify),
  };
  const service = new TransactionsService(
    db,
    { send: () => Promise.resolve({}) } as never,
    inbox as never,
    {
      send: (phone) => {
        deliveries.push(phone);
        return Promise.resolve();
      },
    },
    null as never,
    provider as never,
  );
  const admin = new BackofficeService(
    db,
    {} as never,
    {} as never,
    inbox as never,
    undefined as never,
    undefined,
  );
  const module = await Test.createTestingModule({
    controllers: [TransactionsController, CinetpayController],
    providers: [
      { provide: TransactionsService, useValue: service },
      { provide: PrismaService, useValue: db },
    ],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue({
      canActivate(ctx: ExecutionContext) {
        const req = ctx
          .switchToHttp()
          .getRequest<{ headers: Record<string, string>; user: unknown }>();
        req.user = { userId: req.headers['x-qa-user'] || 'client' };
        return true;
      },
    })
    .compile();
  const app = module.createNestApplication();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalInterceptors(new MoneyResponseInterceptor());
  await app.listen(0, '127.0.0.1');
  const origin = await app.getUrl();
  async function post(
    path: string,
    body: unknown,
    expected = 201,
    user = 'client',
  ) {
    const response = await fetch(origin + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-qa-user': user },
      body: JSON.stringify(body),
    });
    const result = (await response.json()) as CashResult;
    assert.equal(response.status, expected, JSON.stringify(result));
    return result;
  }
  async function generate(
    amount: number,
    currency = 'CDF',
    key: string = crypto.randomUUID(),
  ) {
    const quote = await post('/transactions/withdrawal-code/quote', {
      amount,
      currency,
    });
    return post('/transactions/withdrawal-code/generate', {
      amount,
      currency,
      agentId: 'agent',
      expectedFee: quote.fee,
      idempotencyKey: key,
    });
  }
  try {
    assert.equal(
      await db.user.count(),
      0,
      'Fresh database only; never deletes fixtures',
    );
    for (const [i, id] of ['client', 'agent-user', 'other-agent'].entries()) {
      await db.user.create({
        data: {
          id,
          phone: '+24300000000' + (i + 1),
          name: 'Fictitious ' + id,
          pinHash: 'not-a-login',
          wallet: { create: { balance: 10000, usdBalance: 100 } },
          kycSubmissions: { create: { status: 'APPROVED' } },
        },
      });
      if (i)
        await db.businessApplication.create({
          data: {
            userId: id,
            role: 'AGENT',
            status: 'APPROVED',
            businessName: 'QA',
            location: 'QA',
            policySnapshot: 'QA',
          },
        });
    }
    await db.cashAgent.create({
      data: {
        id: 'agent',
        code: 'QA-CASH',
        phone: '+243000000002',
        name: 'QA cash agent',
        status: 'ACTIVE',
      },
    });
    await db.cashAgent.create({
      data: {
        id: 'other',
        code: 'QA-OTHER',
        phone: '+243000000003',
        name: 'QA other agent',
        status: 'ACTIVE',
      },
    });
    await db.appSetting.upsert({
      where: { key: 'exchange_cdf_usd_rates' },
      create: {
        key: 'exchange_cdf_usd_rates',
        value: JSON.stringify({
          referenceRate: 2250,
          buyRate: 2300,
          sellRate: 2200,
        }),
      },
      update: {},
    });
    // Explicit test tariffs, edited through the same back-office service.
    await admin.listFees();
    await admin.updateFee('add-money', {
      fixedFee: 10,
      percentFee: 1,
      agentFixedCommission: 0,
      agentPercentCommission: 0.25,
      minAmount: 0,
      maxAmount: 5000000,
    });
    await admin.updateFee('withdrawal', {
      fixedFee: 10,
      percentFee: 1,
      agentFixedCommission: 0,
      agentPercentCommission: 0.5,
      minAmount: 0,
      maxAmount: 5000000,
    });
    assert.equal(
      (
        await post('/transactions/deposit/quote', {
          amount: 1000,
          currency: 'CDF',
        })
      ).total,
      1020,
    );
    await post(
      '/transactions/deposit/quote',
      { amount: 1.001, currency: 'CDF' },
      400,
    );
    await post(
      '/transactions/deposit/quote',
      { amount: 1000, currency: 'XOF' },
      400,
    );
    await post(
      '/transactions/deposit/cinetpay',
      { amount: 1000, currency: 'CDF' },
      400,
    );
    assert.equal(initiated.length, 0);
    const depositBody = {
      amount: 1000,
      currency: 'CDF',
      expectedFee: 20,
      idempotencyKey: 'deposit-once',
    };
    const attempts = await Promise.all([
      post('/transactions/deposit/cinetpay', depositBody),
      post('/transactions/deposit/cinetpay', depositBody),
    ]);
    assert.equal(attempts[0].id, attempts[1].id);
    assert.equal(initiated.length, 1);
    assert.equal(initiated[0].amount, 1020);
    assert.equal((await wallet()).balance.toString(), '10000');
    const ref = initiated[0].transactionId;
    verify = {
      status: 'ACCEPTED',
      transactionId: ref,
      amount: 1000,
      currency: 'CDF',
    };
    await post(
      '/webhooks/cinetpay',
      { merchant_transaction_id: ref, notify_token: 'qa-only-token' },
      200,
    );
    assert.equal(
      (await wallet()).balance.toString(),
      '10000',
      'Principal-only payment cannot settle fees',
    );
    verify.amount = 1020;
    await post(
      '/webhooks/cinetpay',
      { merchant_transaction_id: ref, notify_token: 'wrong' },
      200,
    );
    assert.equal((await wallet()).balance.toString(), '10000');
    await Promise.all([
      post(
        '/webhooks/cinetpay',
        { merchant_transaction_id: ref, notify_token: 'qa-only-token' },
        200,
      ),
      post(
        '/webhooks/cinetpay',
        { merchant_transaction_id: ref, notify_token: 'qa-only-token' },
        200,
      ),
    ]);
    assert.equal((await wallet()).balance.toString(), '11000');
    assert.equal(
      await db.walletLedgerEntry.count({
        where: { transactionId: attempts[0].id },
      }),
      1,
    );
    const history = await service.listForUser('client');
    assert(
      !JSON.stringify(history).includes('qa-only-token'),
      'Provider authentication stays private',
    );
    const legacy = await db.transaction.create({
      data: {
        type: 'DEPOSIT_CINETPAY',
        status: 'PENDING',
        amount: 100,
        fee: 99,
        currency: 'CDF',
        receiverId: 'client',
        reference: 'QA-LEGACY',
        metadata: JSON.stringify({
          currency: 'CDF',
          notifyToken: 'qa-only-token',
        }),
      },
    });
    verify = {
      status: 'ACCEPTED',
      transactionId: 'QA-LEGACY',
      amount: 100,
      currency: 'CDF',
    };
    await service.confirmCinetpayDeposit('QA-LEGACY', 'qa-only-token');
    assert.equal((await wallet()).balance.toString(), '11100');
    assert.equal(
      (
        JSON.parse(
          (await db.transaction.findUniqueOrThrow({ where: { id: legacy.id } }))
            .metadata!,
        ) as { feeCollected: boolean }
      ).feeCollected,
      false,
    );
    // Simulated cash deposits use the same tariff, collect the total externally in QA only.
    const simBody = {
      amount: 1000,
      currency: 'CDF',
      expectedFee: 20,
      source: 'Agent cash',
      agentId: 'agent',
      idempotencyKey: 'sim-once',
    };
    const sims = await Promise.all([
      post('/transactions/deposit', simBody),
      post('/transactions/deposit', simBody),
    ]);
    assert.equal(sims[0].id, sims[1].id);
    assert.equal((await wallet()).balance.toString(), '12100');
    assert.equal(await commission(), '2.5');
    await post('/transactions/deposit', { ...simBody, amount: 1001 }, 400);
    await post(
      '/transactions/withdrawal-code/generate',
      { amount: 1000, currency: 'CDF', agentId: 'agent' },
      400,
    );
    const code = await generate(1000, 'CDF', 'withdraw-once');
    assert.equal(code.fee, 20);
    assert.equal(code.total, 1020);
    assert.equal((await wallet()).balance.toString(), '12100');
    await admin.updateFee('withdrawal', {
      percentFee: 2,
      agentPercentCommission: 1,
    });
    const replay = await post('/transactions/withdrawal-code/generate', {
      amount: 1000,
      currency: 'CDF',
      agentId: 'agent',
      expectedFee: 20,
      idempotencyKey: 'withdraw-once',
    });
    assert.equal(replay.code, code.code);
    await post(
      '/transactions/withdrawal-code/preview',
      { code: code.code },
      400,
      'other-agent',
    );
    const preview = await post(
      '/transactions/withdrawal-code/preview',
      { code: code.code },
      201,
      'agent-user',
    );
    assert.equal(preview.fee, 20);
    assert.equal(preview.agentCommission, 5);
    assert.equal(await commission(), '2.5');
    await post(
      '/transactions/withdrawal-code/redeem',
      { code: code.code },
      400,
      'agent-user',
    );
    const redemptions = await Promise.all([
      post(
        '/transactions/withdrawal-code/redeem',
        { code: code.code, expectedAmount: 1000 },
        201,
        'agent-user',
      ),
      post(
        '/transactions/withdrawal-code/redeem',
        { code: code.code, expectedAmount: 1000 },
        201,
        'agent-user',
      ),
    ]);
    assert.equal(redemptions.filter((r) => !r.replayed).length, 1);
    assert.equal(redemptions[0].reference, redemptions[1].reference);
    assert.equal((await wallet()).balance.toString(), '11080');
    assert.equal((await wallet()).usdBalance.toString(), '100');
    assert.equal(await commission(), '7.5');
    assert.equal(
      (
        await post(
          '/transactions/withdrawal-code/preview',
          { code: code.code },
          201,
          'agent-user',
        )
      ).replayed,
      true,
    );
    assert.equal(
      await db.transaction.count({
        where: { type: 'WITHDRAWAL', senderId: 'client' },
      }),
      1,
    );
    const usd = await generate(10, 'USD');
    assert.equal(usd.fee, 0.2);
    assert.equal(usd.total, 10.2);
    await db.appSetting.update({
      where: { key: 'exchange_cdf_usd_rates' },
      data: {
        value: JSON.stringify({
          referenceRate: 2500,
          buyRate: 2600,
          sellRate: 2400,
        }),
      },
    });
    await post(
      '/transactions/withdrawal-code/redeem',
      { code: usd.code, expectedAmount: 10 },
      201,
      'agent-user',
    );
    assert.equal((await wallet()).usdBalance.toString(), '89.8');
    assert.equal((await wallet()).balance.toString(), '11080');
    assert.equal(
      await commission(),
      '232.5',
      'USD commission frozen at 2250 CDF/USD',
    );
    // Legacy codes retain their accepted free tariff.
    await db.withdrawalCode.create({
      data: {
        code: '999991',
        userId: 'client',
        amount: 500,
        currency: 'CDF',
        expiresAt: new Date(Date.now() + 60000),
      },
    });
    await post(
      '/transactions/withdrawal-code/redeem',
      { code: '999991' },
      201,
      'agent-user',
    );
    assert.equal((await wallet()).balance.toString(), '10580');
    assert.equal(await commission(), '232.5');
    const cancelled = await generate(500);
    const expiring = await generate(600);
    await post(
      '/transactions/withdrawal-code/redeem',
      { code: cancelled.code, expectedAmount: 500 },
      400,
      'agent-user',
    );
    await db.withdrawalCode.update({
      where: { code: expiring.code },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await post(
      '/transactions/withdrawal-code/redeem',
      { code: expiring.code, expectedAmount: 600 },
      400,
      'agent-user',
    );
    const before = await wallet();
    await generate(10500).then(
      () => assert.fail('Total exceeds balance'),
      () => {},
    );
    assert.equal(
      (await wallet()).balance.toString(),
      before.balance.toString(),
    );
    // A ledger failure rolls back the code claim, wallet debit, movement and agent income.
    const rollback = await generate(700);
    const faultyDb = new Proxy(db, {
      get(target, key) {
        if (key === '$transaction')
          return <T>(
            work: (tx: Prisma.TransactionClient) => Promise<T>,
            options?: { isolationLevel?: Prisma.TransactionIsolationLevel },
          ) =>
            target.$transaction<T>(
              (tx) =>
                work(
                  new Proxy(tx, {
                    get(transaction, delegate) {
                      if (delegate === 'walletLedgerEntry')
                        return {
                          create: () =>
                            Promise.reject(Error('QA ledger unavailable')),
                        };
                      return Reflect.get(transaction, delegate) as unknown;
                    },
                  }),
                ),
              options,
            );
        return Reflect.get(target, key) as unknown;
      },
    });
    const failingService = new TransactionsService(
      faultyDb,
      {} as never,
      inbox as never,
      {} as never,
      null as never,
      provider as never,
    );
    await assert.rejects(
      failingService.redeemWithdrawalCode(
        { code: rollback.code, expectedAmount: 700 },
        'agent-user',
      ),
      /QA ledger/,
    );
    assert.equal((await wallet()).balance.toString(), '10580');
    assert.equal(await commission(), '232.5');
    assert.equal(
      (
        await db.withdrawalCode.findUniqueOrThrow({
          where: { code: rollback.code },
        })
      ).status,
      'PENDING',
    );
    await admin.updateFee('withdrawal', { isActive: false });
    await post(
      '/transactions/withdrawal-code/quote',
      { amount: 500, currency: 'CDF' },
      400,
    );
    // Already accepted codes remain redeemable after a tariff is disabled.
    await post(
      '/transactions/withdrawal-code/redeem',
      { code: rollback.code, expectedAmount: 700 },
      201,
      'agent-user',
    );
    // USD provider charge also includes fees and credits only its USD principal.
    const usdQuote = await post('/transactions/deposit/quote', {
      amount: 1,
      currency: 'USD',
    });
    assert.equal(usdQuote.fee, 0.01);
    const usdCheckout = await post('/transactions/deposit/cinetpay', {
      amount: 1,
      currency: 'USD',
      expectedFee: 0.01,
      idempotencyKey: 'usd-deposit',
    });
    const usdRequest = initiated[initiated.length - 1];
    assert.equal(usdRequest.amount, 1.01);
    verify = {
      status: 'PENDING',
      transactionId: usdRequest.transactionId,
      amount: 1.01,
      currency: 'USD',
    };
    await service.confirmCinetpayDeposit(
      usdRequest.transactionId,
      'qa-only-token',
    );
    assert.equal((await wallet()).usdBalance.toString(), '89.8');
    verify.status = 'ACCEPTED';
    await service.confirmCinetpayDeposit(
      usdRequest.transactionId,
      'qa-only-token',
    );
    assert.equal((await wallet()).usdBalance.toString(), '90.8');
    assert.equal(
      await db.walletLedgerEntry.count({
        where: { transactionId: usdCheckout.id },
      }),
      1,
    );
    // Unknown initiation results remain pending and can never initiate twice.
    loseCheckoutResponse = true;
    const unknownBody = {
      amount: 500,
      currency: 'CDF',
      expectedFee: 15,
      idempotencyKey: 'lost-checkout',
    };
    await post('/transactions/deposit/cinetpay', unknownBody, 503);
    const initiatedBeforeRetry = initiated.length;
    const unknownReplay = await post(
      '/transactions/deposit/cinetpay',
      unknownBody,
    );
    assert.equal(unknownReplay.status, 'PENDING');
    assert.equal(unknownReplay.paymentUrl, null);
    assert.equal(initiated.length, initiatedBeforeRetry);
    loseCheckoutResponse = false;
    const report = await admin.listFees();
    const totals = Object.fromEntries(
      report.collectedFees.map((r) => [r.currency, r._sum.fee?.toString()]),
    );
    assert.equal(totals.CDF, '84'); // 20 provider + 20 simulation + 20 withdrawal + 24 rollback withdrawal
    assert.equal(totals.USD, '0.21');
    assert.equal(
      report.coverage.find((r) => r.id === 'add-money')?.applied,
      true,
    );
    console.log(
      'PASS cash fees over HTTP + PostgreSQL: quoted totals, provider amount verification, atomic duplicate settlement, principal credited in full, old phantom fees excluded, deposit and withdrawal commissions, immutable tariffs, CDF/USD, legacy free codes, repeated agent receipt, cancelled/expired/insufficient funds, ledger rollback, admin configuration. All providers simulated.',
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
