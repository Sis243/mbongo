import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { Test } from '@nestjs/testing';
import { ValidationPipe, type ExecutionContext } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { PaymentLinksService } from '../src/payment-links/payment-links.service';
import { PaymentLinksController } from '../src/payment-links/payment-links.controller';
import { BackofficeService } from '../src/backoffice/backoffice.service';
import { BackofficeController } from '../src/backoffice/backoffice.controller';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';
import { AdminJwtGuard } from '../src/admin-auth/guards/admin-jwt.guard';
import { AdminPermissionGuard } from '../src/admin-auth/guards/admin-permission.guard';
import { FaqService } from '../src/faq/faq.service';
import { SupportService } from '../src/support/support.service';
import { MoneyResponseInterceptor } from '../src/common/money-response.interceptor';

type Result = {
  id: string;
  paymentUrl: string;
  fee: number;
  amount: number;
  total: number;
  currency: string;
  receiverId: string;
  reference: string;
  status: string;
  replayed: boolean;
  settled: boolean;
  receipt: { reference: string };
};
async function main() {
  const raw = process.env.QA_DATABASE_URL!;
  const url = new URL(raw);
  if (
    url.hostname !== '127.0.0.1' ||
    url.port !== '54332' ||
    !/^\/mbongo_links_qa_\d+$/.test(url.pathname)
  )
    throw Error('Dedicated fresh local payment-link QA database required');
  for (const key of [
    'DATABASE_URL',
    'MBONGO_URL',
    'DATABASE_URL_UNPOOLED',
    'MBONGO_URL_UNPOOLED',
  ])
    process.env[key] = raw;
  process.env.NODE_ENV = 'test';
  const db = new PrismaService();
  const service = new PaymentLinksService(db);
  const admin = new BackofficeService(
    db,
    {} as never,
    {} as never,
    {} as never,
    undefined as never,
    undefined,
  );
  const module = await Test.createTestingModule({
    controllers: [PaymentLinksController, BackofficeController],
    providers: [
      { provide: PaymentLinksService, useValue: service },
      { provide: BackofficeService, useValue: admin },
      { provide: PrismaService, useValue: db },
      { provide: FaqService, useValue: {} },
      { provide: SupportService, useValue: {} },
      AdminPermissionGuard,
    ],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue({
      canActivate(ctx: ExecutionContext) {
        const req = ctx
          .switchToHttp()
          .getRequest<{ headers: Record<string, string>; user: unknown }>();
        req.user = { userId: req.headers['x-qa-user'] ?? 'payer' };
        return true;
      },
    })
    .overrideGuard(AdminJwtGuard)
    .useValue({
      canActivate(ctx: ExecutionContext) {
        const req = ctx
          .switchToHttp()
          .getRequest<{ headers: Record<string, string>; admin: unknown }>();
        req.admin = {
          sub: 'admin-qa',
          sid: 'qa',
          phone: '+243000000099',
          roles: [],
          permissions: (
            req.headers['x-qa-permissions'] ?? 'MANAGE_SETTINGS'
          ).split(','),
          type: 'admin',
        };
        return true;
      },
    })
    .compile();
  const app = module.createNestApplication({ logger: false });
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
    body?: unknown,
    status = 201,
    user = 'payer',
    method = 'POST',
    permissions = 'MANAGE_SETTINGS',
  ) {
    const response = await fetch(origin + path, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-qa-user': user,
        'x-qa-permissions': permissions,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const result = (await response.json()) as Result;
    assert.equal(response.status, status, JSON.stringify(result));
    return result;
  }
  const wallet = (userId: string) =>
    db.wallet.findUniqueOrThrow({ where: { userId } });
  const create = (amount = 1000, currency = 'CDF') =>
    http(
      '/payment-links',
      { title: 'Facture QA', amount, currency },
      201,
      'owner',
    );
  async function payment(id: string, key = 'one', user = 'payer') {
    const q = await http(
      `/payment-links/${id}/checkout`,
      undefined,
      200,
      user,
      'GET',
    );
    return {
      expectedAmount: q.amount,
      expectedFee: q.fee,
      expectedCurrency: q.currency,
      expectedReceiverId: q.receiverId,
      idempotencyKey: key,
    };
  }
  try {
    assert.equal(
      await db.user.count(),
      0,
      'Fresh fixtures only; never deletes data',
    );
    for (const [i, id] of ['owner', 'payer', 'other'].entries())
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
    await admin.listFees();
    await admin.updateFee('payment-link', {
      fixedFee: 0,
      percentFee: 1,
      minAmount: 0,
      maxAmount: 5000000,
    });
    await http(
      '/payment-links',
      { title: 'QA', amount: 1, currency: 'XOF' },
      400,
      'owner',
    );
    await http('/payment-links', { title: 'QA', amount: 1.001 }, 400, 'owner');
    const link = await create();
    assert.equal(link.paymentUrl, `mbongo://mbongo.app/pay?id=${link.id}`);
    await http(
      `/payment-links/${link.id}/checkout`,
      undefined,
      400,
      'owner',
      'GET',
    );
    const body = await payment(link.id);
    assert.equal(body.expectedFee, 10);
    assert.equal((await wallet('payer')).balance.toString(), '10000');
    await http(
      `/payment-links/${link.id}/pay`,
      { ...body, expectedFee: 0 },
      400,
    );
    await http(`/payment-links/${link.id}/pay`, { ...body, amount: 1 }, 400);
    await http(
      `/payment-links/${link.id}/pay`,
      { ...body, expectedReceiverId: 'other' },
      400,
    );
    const results = await Promise.all([
      http(`/payment-links/${link.id}/pay`, body),
      http(`/payment-links/${link.id}/pay`, body),
    ]);
    assert.equal(results.filter((r) => !r.replayed).length, 1);
    assert.equal(results[0].reference, results[1].reference);
    assert.equal((await wallet('payer')).balance.toString(), '8990');
    assert.equal((await wallet('owner')).balance.toString(), '11000');
    assert.equal((await wallet('payer')).usdBalance.toString(), '100');
    assert.equal(
      await db.walletLedgerEntry.count({
        where: { transactionId: results[0].id },
      }),
      2,
    );
    assert.equal(
      await db.paymentLinkSettlement.count({ where: { linkId: link.id } }),
      1,
    );
    assert.equal(
      await db.userInboxItem.count({
        where: { userId: 'owner', type: 'CREDIT' },
      }),
      1,
    );
    const receipt = await http(
      `/payment-links/${link.id}/checkout`,
      undefined,
      200,
      'payer',
      'GET',
    );
    assert.equal(receipt.settled, true);
    assert.equal(receipt.receipt.reference, results[0].reference);
    await http(
      `/payment-links/${link.id}/pay`,
      { ...body, idempotencyKey: 'different' },
      400,
      'other',
    );
    await http(`/payment-links/${link.id}`, undefined, 400, 'owner', 'DELETE');
    await http(
      `/backoffice/payment-links/${link.id}`,
      { status: 'ACTIVE' },
      400,
      'owner',
      'PATCH',
    );
    await http(
      `/backoffice/payment-links/${link.id}`,
      { status: 'PAID' },
      400,
      'owner',
      'PATCH',
    );
    await http(
      `/backoffice/payment-links/${link.id}`,
      { status: 'CLOSED' },
      400,
      'owner',
      'PATCH',
    );
    const second = await create(100);
    await http(`/payment-links/${second.id}/pay`, body, 400);
    const changed = await payment(second.id, 'rate');
    await admin.updateFee('payment-link', { percentFee: 2 });
    await http(`/payment-links/${second.id}/pay`, changed, 400);
    await admin.updateFee('payment-link', { percentFee: 1 });
    const usd = await create(1.25, 'USD');
    const usdBody = await payment(usd.id, 'usd');
    assert.equal(usdBody.expectedFee, 0.01);
    await http(`/payment-links/${usd.id}/pay`, usdBody);
    assert.equal((await wallet('payer')).usdBalance.toString(), '98.74');
    assert.equal((await wallet('owner')).usdBalance.toString(), '101.25');
    const closed = await create(100);
    await http(
      `/payment-links/${closed.id}`,
      undefined,
      200,
      'owner',
      'DELETE',
    );
    await http(
      `/payment-links/${closed.id}/checkout`,
      undefined,
      400,
      'payer',
      'GET',
    );
    const expired = await create(100);
    await db.paymentLink.update({
      where: { id: expired.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await http(
      `/payment-links/${expired.id}/checkout`,
      undefined,
      400,
      'payer',
      'GET',
    );
    const legacy = await db.paymentLink.create({
      data: { title: 'Old admin link without beneficiary', amount: 100 },
    });
    await http(
      `/payment-links/${legacy.id}/checkout`,
      undefined,
      400,
      'payer',
      'GET',
    );
    await db.paymentLink.create({
      data: {
        title: 'Old manually paid',
        amount: 9999,
        status: 'PAID',
        userId: 'owner',
      },
    });
    const report = await admin.listPaymentLinks();
    assert.equal(report.stats.paid, 2);
    assert.equal(report.stats.volume, 1000);
    assert.deepEqual(report.stats.volumes, [
      { currency: 'CDF', amount: 1000 },
      { currency: 'USD', amount: 1.25 },
    ]);
    const fees = await admin.listFees();
    const totals = Object.fromEntries(
      fees.collectedFees.map((r) => [r.currency, r._sum.fee?.toString()]),
    );
    assert.equal(totals.CDF, '10');
    assert.equal(totals.USD, '0.01');
    await http(
      '/backoffice/payment-links',
      { title: 'Admin', amount: 100, userId: 'owner' },
      403,
      'payer',
      'POST',
      'VIEW_DASHBOARD',
    );
    await http(
      '/backoffice/payment-links',
      { title: 'Admin', amount: 100 },
      400,
    );
    const created = await admin.createPaymentLink(
      { title: 'Admin QA', amount: 100, userId: 'owner' },
      {} as never,
    );
    assert.equal(created.link.userId, 'owner');
    await http('/backoffice/payment-links', {
      title: 'Admin phone QA',
      amount: 100,
      recipientPhone: '+243 000 000 001',
    });
    await http(
      '/backoffice/payment-links',
      {
        title: 'Bad beneficiary QA',
        amount: 100,
        recipientPhone: '+243000000099',
      },
      400,
    );
    await assert.rejects(
      admin.updateTransactionStatus(
        results[0].id,
        { status: 'REVERSED', reason: 'QA' },
        {} as never,
      ),
      /remboursement/,
    );
    // Revocation is enforced at payment, even after a quote was accepted.
    const revoke = await create(100);
    const accepted = await payment(revoke.id, 'revoke');
    await db.user.update({
      where: { id: 'owner' },
      data: { status: 'BLOCKED' },
    });
    await http(`/payment-links/${revoke.id}/pay`, accepted, 403);
    await db.user.update({
      where: { id: 'owner' },
      data: { status: 'ACTIVE' },
    });
    await db.kycSubmission.updateMany({
      where: { userId: 'payer' },
      data: { status: 'REJECTED' },
    });
    await http(`/payment-links/${revoke.id}/pay`, accepted, 400);
    await db.kycSubmission.updateMany({
      where: { userId: 'payer' },
      data: { status: 'APPROVED' },
    });
    await db.wallet.update({
      where: { userId: 'payer' },
      data: { balance: 100 },
    });
    await http(`/payment-links/${revoke.id}/pay`, accepted, 400);
    assert.equal(
      (await db.paymentLink.findUniqueOrThrow({ where: { id: revoke.id } }))
        .status,
      'ACTIVE',
    );
    await db.wallet.update({
      where: { userId: 'payer' },
      data: { balance: 8990 },
    });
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
                    get(t, k) {
                      if (k === 'walletLedgerEntry')
                        return {
                          createMany: () =>
                            Promise.reject(Error('QA ledger failure')),
                        };
                      return Reflect.get(t, k) as unknown;
                    },
                  }),
                ),
              options,
            );
        return Reflect.get(target, key) as unknown;
      },
    });
    await assert.rejects(
      new PaymentLinksService(faultyDb).pay(revoke.id, 'payer', accepted),
      /QA ledger/,
    );
    assert.equal((await wallet('payer')).balance.toString(), '8990');
    assert.equal((await wallet('owner')).balance.toString(), '11000');
    assert.equal(
      await db.paymentLinkSettlement.count({ where: { linkId: revoke.id } }),
      0,
    );
    await admin.updateFee('payment-link', { isActive: false });
    await http(`/payment-links/${revoke.id}/pay`, accepted, 400);
    await admin.updateFee('payment-link', { isActive: true });
    // Two distinct links compete for one available payment: never an overdraft.
    const raceA = await create(100),
      raceB = await create(100);
    const [a, b] = await Promise.all([
      payment(raceA.id, 'race-a'),
      payment(raceB.id, 'race-b'),
    ]);
    await db.wallet.update({
      where: { userId: 'payer' },
      data: { balance: 101 },
    });
    const race = await Promise.allSettled([
      service.pay(raceA.id, 'payer', a),
      service.pay(raceB.id, 'payer', b),
    ]);
    assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal((await wallet('payer')).balance.toString(), '0');
    console.log(
      'PASS real PostgreSQL + HTTP: server-issued links, explicit beneficiary, 1% configurable payer fees, full receipt amount, CDF/USD, duplicate/concurrent settlement, receipt recovery, self-pay/tampering/expired/closed/legacy unpaid links refused, immutable paid links, permission/DTO guards, suspended accounts/KYC, insufficient total, rollback and competing balances, verified admin volumes and fee revenue. No external provider called.',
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
