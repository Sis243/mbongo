import { strict as assert } from 'node:assert';
import { ValidationPipe, type ExecutionContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { TontineService } from '../src/tontine/tontine.service';
import { TontineController } from '../src/tontine/tontine.controller';
import { TransactionsService } from '../src/transactions/transactions.service';
import { TransactionsController } from '../src/transactions/transactions.controller';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';
import { BackofficeService } from '../src/backoffice/backoffice.service';
import { BackofficeController } from '../src/backoffice/backoffice.controller';
import { AdminJwtGuard } from '../src/admin-auth/guards/admin-jwt.guard';
import { AdminPermissionGuard } from '../src/admin-auth/guards/admin-permission.guard';
import { FaqService } from '../src/faq/faq.service';
import { SupportService } from '../src/support/support.service';
import { MoneyResponseInterceptor } from '../src/common/money-response.interceptor';
import { InboxService } from '../src/inbox/inbox.service';
import type { AdminJwtPayload } from '../src/admin-auth/admin-auth.types';

type QaRequest = {
  user?: { userId: string };
  admin?: AdminJwtPayload;
  headers: Record<string, string | undefined>;
};
type HttpResult = {
  id: string;
  inviteCode: string;
  percentFee: number;
  fee: number;
  netAmount: number;
};

async function main() {
  const raw = process.env.QA_DATABASE_URL;
  if (!raw) throw Error('QA_DATABASE_URL required');
  const target = new URL(raw);
  if (
    target.hostname !== '127.0.0.1' ||
    target.port !== '54332' ||
    !/^\/mbongo_fees_qa_\d+$/.test(target.pathname)
  )
    throw Error('Only a dedicated local fee QA database is allowed');
  for (const key of [
    'DATABASE_URL',
    'MBONGO_URL',
    'DATABASE_URL_UNPOOLED',
    'MBONGO_URL_UNPOOLED',
  ])
    process.env[key] = raw;
  process.env.NODE_ENV = 'test';
  const db = new PrismaService();
  const inbox = new InboxService(db);
  const forbidden = (): Promise<never> =>
    Promise.reject(Error('External provider called in QA'));
  const service = new TransactionsService(
    db,
    { send: forbidden } as never,
    inbox,
    { send: forbidden },
    undefined as never,
    undefined as never,
  );
  const tontines = new TontineService(db);
  const backoffice = new BackofficeService(
    db,
    {} as never,
    {} as never,
    inbox,
    undefined as never,
    undefined,
  );
  const module = await Test.createTestingModule({
    controllers: [
      TontineController,
      TransactionsController,
      BackofficeController,
    ],
    providers: [
      { provide: TontineService, useValue: tontines },
      { provide: TransactionsService, useValue: service },
      { provide: PrismaService, useValue: db },
      { provide: BackofficeService, useValue: backoffice },
      { provide: FaqService, useValue: {} },
      { provide: SupportService, useValue: {} },
      AdminPermissionGuard,
    ],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue({
      canActivate(context: ExecutionContext) {
        context.switchToHttp().getRequest<QaRequest>().user = { userId: 'a' };
        return true;
      },
    })
    .overrideGuard(AdminJwtGuard)
    .useValue({
      canActivate(context: ExecutionContext) {
        const request = context.switchToHttp().getRequest<QaRequest>();
        request.admin = {
          sub: 'qa-manager',
          sid: 'qa-session',
          phone: '+243000000099',
          roles: [],
          type: 'admin',
          permissions: String(request.headers['x-qa-permissions'] ?? '').split(
            ',',
          ),
        };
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
  async function http(
    path: string,
    body?: object,
    status = body ? 201 : 200,
    method = body ? 'POST' : 'GET',
    permissions = 'MANAGE_SETTINGS',
  ) {
    const response = await fetch(origin + path, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-qa-permissions': permissions,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(
      response.status,
      status,
      path + ' ' + (await response.clone().text()),
    );
    return response.json() as Promise<HttpResult>;
  }
  const wallet = (userId: string) =>
    db.wallet.findUniqueOrThrow({ where: { userId } });
  const feeSum = async (type: string, currency: string) =>
    (
      await db.transaction.aggregate({
        where: { type, currency, status: 'SUCCESS' },
        _sum: { fee: true },
      })
    )._sum.fee?.toString() ?? '0';
  try {
    assert.equal(
      await db.user.count(),
      0,
      'Requires fresh fixtures; never deletes data',
    );
    for (const [index, id] of ['a', 'b', 'c'].entries())
      await db.user.create({
        data: {
          id,
          name: 'Fictitious ' + id,
          phone: '+24300000000' + (index + 1),
          pinHash: 'not-a-login',
          wallet: { create: { balance: 10000, usdBalance: 100 } },
          kycSubmissions: { create: { status: 'APPROVED' } },
        },
      });
    const originalTransfer = await db.transactionFee.findUniqueOrThrow({
      where: { id: 'transfer' },
    });
    await http('/backoffice/fees', undefined, 403, 'GET', 'VIEW_DASHBOARD');
    await http('/backoffice/fees/tontine', { percentFee: 100 }, 400, 'PATCH');
    await http('/backoffice/fees/tontine', { currency: 'USD' }, 400, 'PATCH');
    await http(
      '/backoffice/fees/tontine',
      { percentFee: 2 },
      403,
      'PATCH',
      'VIEW_DASHBOARD',
    );
    const payload = {
      name: 'Tontine frais QA',
      amount: 1000,
      currency: 'CDF',
      maxMembers: 3,
    };
    const quote = await http('/tontines/quote', payload);
    assert.equal(quote.percentFee, 0.5);
    assert.equal(quote.fee, 15);
    assert.equal(quote.netAmount, 2985);
    await http('/tontines', payload, 400);
    await http('/backoffice/fees/tontine', { percentFee: 2 }, 200, 'PATCH');
    await http(
      '/tontines',
      { ...payload, acceptedFeePercent: 0.5, acceptedFixedFee: 0 },
      400,
    );
    await backoffice.updateFee('tontine', { percentFee: 0.5 });
    const group = await http('/tontines', {
      ...payload,
      acceptedFeePercent: 0.5,
      acceptedFixedFee: 0,
    });
    await backoffice.updateFee('tontine', { percentFee: 2 });
    const invitation = await http('/tontines/invitation/' + group.inviteCode);
    assert.equal(invitation.percentFee, 0.5);
    await assert.rejects(
      tontines.join(group.inviteCode, 'b', {
        acceptedFeePercent: 2,
        acceptedFixedFee: 0,
      }),
      /Confirmez/,
    );
    await tontines.join(group.inviteCode, 'b', {
      acceptedFeePercent: 0.5,
      acceptedFixedFee: 0,
    });
    await tontines.join(group.inviteCode, 'c', {
      acceptedFeePercent: 0.5,
      acceptedFixedFee: 0,
    });
    await tontines.start(group.id, 'a');
    for (let turn = 0; turn < 3; turn++) {
      const detail = await tontines.getDetail(group.id, 'a');
      const roundId = detail.activeRound!.id;
      await tontines.contribute(group.id, 'a', roundId);
      await tontines.contribute(group.id, 'b', roundId);
      const last = await Promise.allSettled([
        tontines.contribute(group.id, 'c', roundId),
        tontines.contribute(group.id, 'c', roundId),
      ]);
      assert.equal(
        last.filter((result) => result.status === 'fulfilled').length,
        1,
      );
    }
    for (const id of ['a', 'b', 'c'])
      assert.equal((await wallet(id)).balance.toString(), '9985');
    assert.equal(await feeSum('TONTINE_PAYOUT', 'CDF'), '45');
    assert.equal(
      await db.transaction.count({ where: { type: 'TONTINE_PAYOUT' } }),
      3,
    );
    assert.equal((await tontines.getDetail(group.id, 'a')).status, 'COMPLETED');
    await backoffice.updateFee('tontine', { percentFee: 0.5 });
    const usd = await tontines.create('a', {
      ...payload,
      name: 'USD',
      amount: 10,
      currency: 'USD',
      acceptedFeePercent: 0.5,
      acceptedFixedFee: 0,
    });
    for (const id of ['b', 'c'])
      await tontines.join(usd.inviteCode, id, {
        acceptedFeePercent: 0.5,
        acceptedFixedFee: 0,
      });
    await tontines.start(usd.id, 'a');
    for (let turn = 0; turn < 3; turn++) {
      const round = (await tontines.getDetail(usd.id, 'a')).activeRound!;
      for (const id of ['a', 'b', 'c'])
        await tontines.contribute(usd.id, id, round.id);
    }
    for (const id of ['a', 'b', 'c'])
      assert.equal((await wallet(id)).usdBalance.toString(), '99.85');
    assert.equal(await feeSum('TONTINE_PAYOUT', 'USD'), '0.45');

    const requestBody = {
      requesterId: 'a',
      targetId: 'b',
      amount: 1000,
      currency: 'CDF',
      idempotencyKey: 'fee-request',
    };
    const [one, duplicate] = await Promise.all([
      service.createMoneyRequest(requestBody),
      service.createMoneyRequest(requestBody),
    ]);
    assert.equal(one.id, duplicate.id);
    assert.equal(one.fee, 10);
    assert.equal((await wallet('a')).balance.toString(), '9985');
    await backoffice.updateFee('money-request', { percentFee: 2 });
    await assert.rejects(
      service.processApproval(String(one.id), 'b', 'approve'),
      /Confirmez/,
    );
    await assert.rejects(
      service.processApproval(String(one.id), 'b', 'approve', 0),
      /Confirmez/,
    );
    await assert.rejects(
      service.processApproval(String(one.id), 'c', 'approve', 10),
      /non autorisee/,
    );
    await Promise.all([
      service.processApproval(String(one.id), 'b', 'approve', 10),
      service.processApproval(String(one.id), 'b', 'approve', 10),
    ]);
    assert.equal((await wallet('a')).balance.toString(), '10985');
    assert.equal((await wallet('b')).balance.toString(), '8975');
    assert.equal(await feeSum('MONEY_REQUEST', 'CDF'), '10');
    assert.equal(
      await db.walletLedgerEntry.count({
        where: { transactionId: String(one.id) },
      }),
      2,
    );
    assert.equal(
      await db.userInboxItem.count({ where: { type: 'CREDIT', userId: 'a' } }),
      1,
    );
    await backoffice.updateFee('money-request', { percentFee: 1 });
    const usdRequest = await service.createMoneyRequest({
      ...requestBody,
      amount: 1.5,
      currency: 'USD',
      idempotencyKey: 'usd-request',
    });
    assert.equal(usdRequest.fee, 0.02);
    await service.processApproval(String(usdRequest.id), 'b', 'approve', 0.02);
    assert.equal((await wallet('a')).usdBalance.toString(), '101.35');
    assert.equal((await wallet('b')).usdBalance.toString(), '98.33');
    const rejected = await service.createMoneyRequest({
      ...requestBody,
      idempotencyKey: 'rejected',
    });
    await service.processApproval(String(rejected.id), 'b', 'reject');
    const cancelled = await service.createMoneyRequest({
      ...requestBody,
      idempotencyKey: 'cancelled',
    });
    await service.cancelMoneyRequest(String(cancelled.id), 'a');
    await assert.rejects(
      service.processApproval(String(cancelled.id), 'b', 'approve', 10),
    );
    const insufficient = await service.createMoneyRequest({
      ...requestBody,
      amount: 100000,
      idempotencyKey: 'insufficient',
    });
    await assert.rejects(
      service.processApproval(String(insufficient.id), 'b', 'approve', 1000),
      /Solde insuffisant/,
    );
    assert.equal(
      (
        await db.transaction.findUniqueOrThrow({
          where: { id: String(insufficient.id) },
        })
      ).status,
      'PENDING',
    );
    assert.equal(await feeSum('MONEY_REQUEST', 'CDF'), '10');
    const rollbackRequest = await service.createMoneyRequest({
      ...requestBody,
      amount: 200,
      idempotencyKey: 'request-journal-failure',
    });
    const brokenRequests = new Proxy(db, {
      get(target, prop) {
        if (prop === '$transaction')
          return (
            work: (tx: Prisma.TransactionClient) => Promise<unknown>,
            options: object,
          ) =>
            target.$transaction(
              (tx) =>
                work(
                  new Proxy(tx, {
                    get(inner, key) {
                      if (key === 'walletLedgerEntry')
                        return {
                          createMany: () =>
                            Promise.reject(
                              Error('QA request journal unavailable'),
                            ),
                        };
                      return Reflect.get(inner, key) as unknown;
                    },
                  }),
                ),
              options,
            );
        return Reflect.get(target, prop) as unknown;
      },
    });
    const beforeRequestRollback = await db.wallet.findMany({
      orderBy: { userId: 'asc' },
    });
    const failedService = new TransactionsService(
      brokenRequests,
      {} as never,
      inbox,
      {} as never,
      undefined as never,
      undefined as never,
    );
    await assert.rejects(
      failedService.processApproval(
        String(rollbackRequest.id),
        'b',
        'approve',
        2,
      ),
      /request journal unavailable/,
    );
    assert.deepEqual(
      await db.wallet.findMany({ orderBy: { userId: 'asc' } }),
      beforeRequestRollback,
    );
    assert.equal(
      (
        await db.transaction.findUniqueOrThrow({
          where: { id: String(rollbackRequest.id) },
        })
      ).status,
      'PENDING',
    );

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
                  if (prop === 'walletLedgerEntry')
                    return {
                      ...target.walletLedgerEntry,
                      create: async (
                        args: Prisma.WalletLedgerEntryCreateArgs,
                      ) => {
                        if (args.data.entryType === 'TONTINE_POT')
                          throw Error('QA journal unavailable');
                        return target.walletLedgerEntry.create(args);
                      },
                    };
                  return Reflect.get(target, prop) as unknown;
                },
              }),
            ),
          options,
        ),
    };
    const rollback = await tontines.create('a', {
      ...payload,
      maxMembers: 2,
      currency: 'USD',
      amount: 1,
      acceptedFeePercent: 0.5,
      acceptedFixedFee: 0,
    });
    await tontines.join(rollback.inviteCode, 'b', {
      acceptedFeePercent: 0.5,
      acceptedFixedFee: 0,
    });
    await tontines.start(rollback.id, 'a');
    const active = (await tontines.getDetail(rollback.id, 'a')).activeRound!;
    await tontines.contribute(rollback.id, 'a', active.id);
    const before = await wallet('b');
    await assert.rejects(
      new TontineService(broken as never).contribute(
        rollback.id,
        'b',
        active.id,
      ),
      /journal unavailable/,
    );
    assert.equal(
      (await wallet('b')).usdBalance.toString(),
      before.usdBalance.toString(),
    );
    assert.equal(
      await db.transaction.count({
        where: { idempotencyKey: `tontine-pot:${active.id}` },
      }),
      0,
    );
    assert.equal(
      await db.tontineContribution.count({
        where: { roundId: active.id, userId: 'b' },
      }),
      0,
    );

    const legacy = await db.tontine.create({
      data: {
        name: 'Accord historique gratuit',
        amount: 500,
        currency: 'CDF',
        maxMembers: 2,
        createdBy: 'a',
        inviteCode: 'OLD123',
        members: { create: { userId: 'a', orderIndex: 0 } },
      },
    });
    await tontines.join(legacy.inviteCode, 'b');
    await tontines.start(legacy.id, 'a');
    const oldRound = (await tontines.getDetail(legacy.id, 'a')).activeRound!;
    assert.equal(oldRound.payoutFee.toString(), '0');
    await tontines.contribute(legacy.id, 'a', oldRound.id);
    await tontines.contribute(legacy.id, 'b', oldRound.id);
    const oldRequest = await db.transaction.create({
      data: {
        type: 'MONEY_REQUEST',
        amount: 1,
        fee: 0,
        currency: 'CDF',
        status: 'PENDING',
        senderId: 'a',
        receiverId: 'b',
      },
    });
    await service.processApproval(oldRequest.id, 'b', 'approve');
    assert.equal(
      (
        await db.transactionFee.findUniqueOrThrow({ where: { id: 'transfer' } })
      ).percentFee.toString(),
      originalTransfer.percentFee.toString(),
    );
    await backoffice.updateFee('transfer', { isActive: false });
    await assert.rejects(
      service.createTransfer({ senderId: 'a', receiverId: 'b', amount: 1000 }),
      /désactivé/,
    );
    await backoffice.updateFee('transfer', {
      isActive: originalTransfer.isActive,
    });
    const transfer = await service.createTransfer({
      senderId: 'a',
      receiverId: 'b',
      amount: 1000,
      currency: 'CDF',
      idempotencyKey: 'original-transfer-tariff',
    });
    assert.equal(
      transfer.fee,
      originalTransfer.fixedFee
        .plus(originalTransfer.percentFee.times(10))
        .toNumber(),
    );
    const report = await backoffice.listFees();
    assert.ok(
      report.collectedFees.some(
        (row) => row.currency === 'CDF' && row._sum.fee!.greaterThan(0),
      ),
    );
    assert.equal(
      report.coverage.find((row) => row.id === 'payment-link')!.applied,
      true,
    );
    await db.transaction.create({
      data: {
        type: 'DEPOSIT_CINETPAY',
        status: 'SUCCESS',
        amount: 1000,
        fee: 999,
        currency: 'CDF',
        receiverId: 'a',
      },
    });
    const afterDeposit = await backoffice.listFees();
    assert.deepEqual(
      afterDeposit.collectedFees,
      report.collectedFees,
      'Recorded but uncollected deposit fees must never count as revenue',
    );
    console.log(
      'PASS real PostgreSQL + HTTP: 0.5% net tontine payouts in CDF/USD, 1% payer fees, rate consent and snapshots, complete rotations, concurrent duplicate payments, insufficient balance and journal rollback, fee accounting, unchanged transfer tariff, disabled rule and historical free agreements. Providers isolated.',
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
