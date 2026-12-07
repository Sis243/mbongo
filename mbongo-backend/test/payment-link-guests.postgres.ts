import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Res,
  ValidationPipe,
  type ExecutionContext,
} from '@nestjs/common';
import type { Response } from 'express';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { PaymentLinksService } from '../src/payment-links/payment-links.service';
import { PaymentLinksController } from '../src/payment-links/payment-links.controller';
import { PaymentLinkExternalService } from '../src/payment-links/payment-link-external.service';
import { PaymentLinkPublicController } from '../src/payment-links/payment-link-public.controller';
import { CinetpayController } from '../src/cinetpay/cinetpay.controller';
import {
  CinetpayService,
  CinetpayNotInitiatedError,
  type CinetpayVerifyResult,
} from '../src/cinetpay/cinetpay.service';
import { TransactionsService } from '../src/transactions/transactions.service';
import { BackofficeService } from '../src/backoffice/backoffice.service';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';
import { MoneyResponseInterceptor } from '../src/common/money-response.interceptor';
import type { GuestPaymentStartDto } from '../src/payment-links/payment-link-external.dto';

type Result = {
  id: string;
  title: string;
  amount: number;
  fee: number;
  total: number;
  currency: string;
  receiverId: string;
  reference: string;
  status: string;
  paymentUrl: string | null;
  externalAvailable: boolean;
  receipt: { reference: string } | null;
};
type Request = Parameters<CinetpayService['initiateCheckout']>[0];
type Checkout = {
  request: Request;
  proof: CinetpayVerifyResult;
  notify: string;
};
async function main() {
  const raw = process.env.QA_DATABASE_URL!;
  const target = new URL(raw);
  if (
    target.hostname !== '127.0.0.1' ||
    target.port !== '54332' ||
    !/^\/mbongo_guest_links_qa_\d+$/.test(target.pathname)
  )
    throw Error('Fresh isolated local guest payment-link QA database required');
  for (const key of [
    'DATABASE_URL',
    'MBONGO_URL',
    'DATABASE_URL_UNPOOLED',
    'MBONGO_URL_UNPOOLED',
  ])
    process.env[key] = raw;
  process.env.NODE_ENV = 'test';
  process.env.PAYMENT_LINK_EXTERNAL_ENABLED = 'true';
  process.env.CINETPAY_ENVIRONMENT = 'sandbox';
  process.env.PAYMENT_LINK_PUBLIC_BASE_URL = 'http://127.0.0.1:3398';
  const db = new PrismaService();
  await db.$connect();
  assert.equal(
    await db.user.count(),
    0,
    'Fresh fixtures only; never erases existing data',
  );
  for (const [index, id] of ['owner', 'wallet-payer'].entries())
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
  const admin = new BackofficeService(
    db,
    {} as never,
    {} as never,
    {} as never,
    undefined as never,
    undefined,
  );
  await admin.listFees();
  await admin.updateFee('payment-link', {
    fixedFee: 0,
    percentFee: 1,
    minAmount: 0,
    maxAmount: 5000000,
  });
  const links = new PaymentLinksService(db);
  const providerAmounts = new CinetpayService();
  const checkouts = new Map<string, Checkout>();
  let lost = false;
  let authRejected = false;
  let initiations = 0;
  let verifications = 0;
  const fake = {
    isConfigured: () => true,
    assertAmount: (amount: number, currency: string) =>
      providerAmounts.assertAmount(amount, currency),
    generateTransactionId: () => `PX${randomBytes(12).toString('hex')}`,
    initiateCheckout: (request: Request) => {
      initiations++;
      if (authRejected) {
        authRejected = false;
        return Promise.reject(new CinetpayNotInitiatedError());
      }
      const notify = 'qa-only-notify-' + request.transactionId;
      checkouts.set(request.transactionId, {
        request,
        notify,
        proof: {
          status: 'PENDING',
          transactionId: request.transactionId,
          amount: request.amount,
          currency: request.currency,
        },
      });
      if (lost) {
        lost = false;
        return Promise.reject(Error('QA lost provider response'));
      }
      return Promise.resolve({
        notifyToken: notify,
        paymentToken: 'qa-payment-token',
        paymentUrl: `http://127.0.0.1:3398/qa/provider/${request.transactionId}`,
      });
    },
    verifyPayment: (reference: string) => {
      verifications++;
      return Promise.resolve(
        checkouts.get(reference)?.proof ?? { status: 'PENDING' },
      );
    },
  };
  const external = new PaymentLinkExternalService(db, links, fake as never);
  let browserLinkId = '';
  let browserBefore = '';
  @Controller()
  class HostedFixture {
    @Get('qa/provider/:reference') page(
      @Param('reference') reference: string,
      @Res() response: Response,
    ) {
      assert(checkouts.has(reference));
      response
        .type('html')
        .send(
          `<h1>Prestataire simulé — aucun paiement réel</h1><form method="post" action="/qa/provider/${encodeURIComponent(reference)}/accept"><button>Valider le paiement fictif</button></form>`,
        );
    }
    @Post('qa/provider/:reference/accept') async accept(
      @Param('reference') reference: string,
      @Res() response: Response,
    ) {
      const checkout = checkouts.get(reference)!;
      checkout.proof.status = 'ACCEPTED';
      const callback = () =>
        fetch('http://127.0.0.1:3398/webhooks/cinetpay', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            merchant_transaction_id: reference,
            notify_token: checkout.notify,
          }),
        });
      const replies = await Promise.all([callback(), callback()]);
      assert(replies.every((reply) => reply.status === 200));
      response.redirect(303, checkout.request.returnUrl!);
    }
    @Get('qa/evidence') async evidence() {
      const wallet = await db.wallet.findUniqueOrThrow({
        where: { userId: 'owner' },
      });
      const link = browserLinkId
        ? await db.paymentLink.findUnique({ where: { id: browserLinkId } })
        : null;
      return {
        ownerBalance: wallet.balance,
        before: browserBefore,
        status: link?.status,
        settlements: browserLinkId
          ? await db.paymentLinkSettlement.count({
              where: { linkId: browserLinkId },
            })
          : 0,
        users: await db.user.count(),
      };
    }
  }
  const module = await Test.createTestingModule({
    controllers: [
      PaymentLinksController,
      PaymentLinkPublicController,
      CinetpayController,
      HostedFixture,
    ],
    providers: [
      { provide: PrismaService, useValue: db },
      { provide: PaymentLinksService, useValue: links },
      { provide: PaymentLinkExternalService, useValue: external },
      {
        provide: TransactionsService,
        useValue: {
          confirmCinetpayDeposit: () =>
            Promise.reject(Error('Wrong settlement route')),
        },
      },
    ],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue({
      canActivate(ctx: ExecutionContext) {
        const req = ctx
          .switchToHttp()
          .getRequest<{ headers: Record<string, string>; user: unknown }>();
        req.user = { userId: req.headers['x-qa-user'] ?? 'wallet-payer' };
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
  await app.listen(3398, '127.0.0.1');
  const origin = 'http://127.0.0.1:3398';
  async function api(
    path: string,
    body?: unknown,
    expected = body ? 201 : 200,
    method = body ? 'POST' : 'GET',
    user = 'wallet-payer',
  ) {
    const response = await fetch(origin + path, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-qa-user': user },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const result = (await response.json()) as Result;
    assert.equal(response.status, expected, JSON.stringify(result));
    return result;
  }
  const create = async (amount = 1000, currency = 'CDF') =>
    links.create('owner', { title: 'Invité QA', amount, currency });
  async function attempt(id: string): Promise<GuestPaymentStartDto> {
    const q = await api(`/public/payment-links/${id}`);
    return {
      guestToken: randomBytes(32).toString('hex'),
      idempotencyKey: randomBytes(16).toString('hex'),
      expectedAmount: q.amount,
      expectedFee: q.fee,
      expectedCurrency: q.currency,
      expectedReceiverId: q.receiverId,
      customerName: 'Client invité QA',
      customerEmail: 'guest@example.invalid',
      customerPhone: '+243000000003',
    };
  }
  const wallet = () =>
    db.wallet.findUniqueOrThrow({ where: { userId: 'owner' } });
  const pending = async (id: string) =>
    db.paymentLink.findUniqueOrThrow({ where: { id } });
  const callback = (reference: string, token: string) =>
    api(
      '/webhooks/cinetpay',
      { merchant_transaction_id: reference, notify_token: token },
      200,
    );
  let keep = false;
  try {
    const link = await create();
    const accepted = await attempt(link.id);
    process.env.PAYMENT_LINK_EXTERNAL_ENABLED = 'false';
    assert.equal(
      (await api(`/public/payment-links/${link.id}`)).externalAvailable,
      false,
    );
    await api(`/public/payment-links/${link.id}/external`, accepted, 503);
    assert.equal(await db.transaction.count(), 0);
    process.env.PAYMENT_LINK_EXTERNAL_ENABLED = 'true';
    await api(
      `/public/payment-links/${link.id}/external`,
      { ...accepted, expectedFee: 0 },
      400,
    );
    await api(
      `/public/payment-links/${link.id}/external`,
      { ...accepted, userId: 'owner' },
      400,
    );
    const starts = await Promise.all([
      api(`/public/payment-links/${link.id}/external`, accepted),
      api(`/public/payment-links/${link.id}/external`, accepted),
    ]);
    assert.equal(starts[0].reference, starts[1].reference);
    assert.equal(initiations, 1);
    assert.equal((await wallet()).balance.toString(), '10000');
    assert((await pending(link.id)).pendingTransactionId);
    await api(
      `/payment-links/${link.id}/pay`,
      {
        expectedAmount: 1000,
        expectedFee: 10,
        expectedCurrency: 'CDF',
        expectedReceiverId: 'owner',
        idempotencyKey: 'wallet-test',
      },
      400,
    );
    await api(`/payment-links/${link.id}`, undefined, 400, 'DELETE', 'owner');
    await assert.rejects(
      admin.updatePaymentLink(link.id, { status: 'CLOSED' }),
    );
    const remote = checkouts.get(starts[0].reference)!;
    const beforeVerify = verifications;
    await callback(starts[0].reference, 'wrong-notify-token');
    assert.equal(verifications, beforeVerify);
    remote.proof.status = 'ACCEPTED';
    remote.proof.amount = 1000;
    await callback(starts[0].reference, remote.notify);
    assert.equal((await wallet()).balance.toString(), '10000');
    remote.proof.amount = 1010;
    remote.proof.currency = 'USD';
    await callback(starts[0].reference, remote.notify);
    assert.equal((await wallet()).balance.toString(), '10000');
    remote.proof.currency = 'CDF';
    remote.proof.amount = undefined;
    await callback(starts[0].reference, remote.notify);
    assert.equal((await wallet()).balance.toString(), '10000');
    remote.proof.amount = 1010;
    await admin.updateFee('payment-link', { percentFee: 2 });
    await Promise.all([
      callback(starts[0].reference, remote.notify),
      callback(starts[0].reference, remote.notify),
    ]);
    assert.equal((await wallet()).balance.toString(), '11000');
    assert.equal(
      await db.paymentLinkSettlement.count({ where: { linkId: link.id } }),
      1,
    );
    assert.equal(await db.walletLedgerEntry.count(), 1);
    assert.equal(
      await db.userInboxItem.count({ where: { userId: 'owner' } }),
      1,
    );
    const receipt = await api(`/public/payment-links/${link.id}/status`, {
      guestToken: accepted.guestToken,
      idempotencyKey: accepted.idempotencyKey,
    });
    assert.equal(receipt.status, 'SUCCESS');
    assert.equal(receipt.receipt?.reference, starts[0].reference);
    const count = initiations;
    await api(`/public/payment-links/${link.id}/external`, accepted);
    assert.equal(initiations, count);
    await api(
      `/public/payment-links/${link.id}/external`,
      { ...accepted, customerName: 'Changed' },
      400,
    );
    await api(
      `/public/payment-links/${link.id}/status`,
      { ...accepted, guestToken: randomBytes(32).toString('hex') },
      400,
    ); // Extra start fields are refused by the status DTO.
    await api(
      `/public/payment-links/${link.id}/status`,
      {
        guestToken: randomBytes(32).toString('hex'),
        idempotencyKey: accepted.idempotencyKey,
      },
      404,
    );
    assert(
      !/notifyToken|guestTokenHash|requestHash|qa-only-notify/.test(
        JSON.stringify(await links.listMine('owner')),
      ),
    );
    assert(
      !/notifyToken|guestTokenHash|requestHash|qa-only-notify/.test(
        JSON.stringify(await admin.listPaymentLinks()),
      ),
    );
    const movement = await db.transaction.findFirstOrThrow({
      where: { type: 'PAYMENT_LINK_EXTERNAL', reference: starts[0].reference },
    });
    await assert.rejects(
      admin.updateTransactionStatus(
        movement.id,
        { status: 'REVERSED', reason: 'QA' },
        {} as never,
      ),
      /remboursement/,
    );
    await admin.updateFee('payment-link', { percentFee: 1 });
    const failed = await create(500);
    const failedBody = await attempt(failed.id);
    const failedStart = await api(
      `/public/payment-links/${failed.id}/external`,
      failedBody,
    );
    const failedRemote = checkouts.get(failedStart.reference)!;
    failedRemote.proof.status = 'FAILED';
    await callback(failedStart.reference, failedRemote.notify);
    assert.equal((await pending(failed.id)).pendingTransactionId, null);
    assert.equal((await pending(failed.id)).status, 'ACTIVE');
    assert.equal((await wallet()).balance.toString(), '11000');
    const noAuth = await create(500);
    authRejected = true;
    await api(
      `/public/payment-links/${noAuth.id}/external`,
      await attempt(noAuth.id),
      503,
    );
    assert.equal((await pending(noAuth.id)).pendingTransactionId, null);
    const unknown = await create(500);
    const unknownBody = await attempt(unknown.id);
    lost = true;
    await api(`/public/payment-links/${unknown.id}/external`, unknownBody, 503);
    const initiated = initiations;
    const replay = await api(
      `/public/payment-links/${unknown.id}/external`,
      unknownBody,
    );
    assert.equal(replay.status, 'PENDING');
    assert.equal(replay.paymentUrl, null);
    assert.equal(initiations, initiated);
    const unknownRemote = checkouts.get(replay.reference)!;
    unknownRemote.proof.status = 'ACCEPTED';
    const recovered = await api(`/public/payment-links/${unknown.id}/status`, {
      guestToken: unknownBody.guestToken,
      idempotencyKey: unknownBody.idempotencyKey,
    });
    assert.equal(recovered.status, 'SUCCESS');
    assert.equal((await wallet()).balance.toString(), '11500');
    const rollback = await create(200);
    const rollbackBody = await attempt(rollback.id);
    const rollbackStart = await api(
      `/public/payment-links/${rollback.id}/external`,
      rollbackBody,
    );
    const rollbackRemote = checkouts.get(rollbackStart.reference)!;
    rollbackRemote.proof.status = 'ACCEPTED';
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
                          create: () =>
                            Promise.reject(Error('QA journal unavailable')),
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
      new PaymentLinkExternalService(faultyDb, links, fake as never).confirm(
        rollbackStart.reference,
        rollbackRemote.notify,
      ),
      /QA journal/,
    );
    assert.equal((await wallet()).balance.toString(), '11500');
    assert.equal((await pending(rollback.id)).status, 'ACTIVE');
    assert((await pending(rollback.id)).pendingTransactionId);
    assert.equal(
      await db.paymentLinkSettlement.count({ where: { linkId: rollback.id } }),
      0,
    );
    await callback(rollbackStart.reference, rollbackRemote.notify);
    assert.equal((await wallet()).balance.toString(), '11700');
    const usd = await create(100, 'USD');
    const usdBody = await attempt(usd.id);
    assert.equal(usdBody.expectedFee, 1);
    const usdStart = await api(
      `/public/payment-links/${usd.id}/external`,
      usdBody,
    );
    const usdRemote = checkouts.get(usdStart.reference)!;
    usdRemote.proof.status = 'ACCEPTED';
    await callback(usdStart.reference, usdRemote.notify);
    assert.equal((await wallet()).usdBalance.toString(), '200');
    assert.equal((await wallet()).balance.toString(), '11700');
    assert.equal(
      (
        await db.wallet.findUniqueOrThrow({ where: { userId: 'wallet-payer' } })
      ).balance.toString(),
      '10000',
    );
    assert.equal(
      await db.user.count(),
      2,
      'Anonymous payers never become MBONGO users',
    );
    const cents = await create(1000.25);
    const centsBody = await attempt(cents.id);
    await api(`/public/payment-links/${cents.id}/external`, centsBody, 400);
    assert.equal((await pending(cents.id)).pendingTransactionId, null);
    const contention = await create(500);
    const [one, two] = await Promise.all([
      attempt(contention.id),
      attempt(contention.id),
    ]);
    const countBefore = initiations;
    const contested = await Promise.allSettled([
      external.start(contention.id, one),
      external.start(contention.id, two),
    ]);
    assert.equal(
      contested.filter((result) => result.status === 'fulfilled').length,
      1,
    );
    assert.equal(initiations, countBefore + 1);
    const legacy = await db.paymentLink.create({
      data: { title: 'Legacy owner link', amount: 500, userId: 'owner' },
    });
    const mine = await links.listMine('owner');
    assert(
      mine.links
        .find((item) => item.id === legacy.id)
        ?.publicUrl.endsWith('/pay/' + legacy.id),
    );
    const currentReport = await admin.listFees();
    const actual = await db.transaction.aggregate({
      where: {
        type: 'PAYMENT_LINK_EXTERNAL',
        status: 'SUCCESS',
        currency: 'CDF',
      },
      _sum: { fee: true },
    });
    assert.equal(
      currentReport.collectedFees
        .find((item) => item.currency === 'CDF')
        ?._sum.fee?.toString(),
      actual._sum.fee?.toString(),
    );
    console.log(
      'PASS guest payment-link HTTP + PostgreSQL: no MBONGO account, fee snapshots, exclusive provider reservation, no wallet debit, authenticated provider proof and amount/currency checks, concurrent callbacks, no secret exposure, provider failure, lost initiation recovery, atomic ledger rollback, CDF/USD, integer contract, competing guests and upgraded legacy addresses. All provider traffic simulated.',
    );
    if (process.env.QA_KEEP_BROWSER_SERVER === 'true') {
      const browserLink = await create();
      browserLinkId = browserLink.id;
      browserBefore = (await wallet()).balance.toString();
      writeFileSync(
        resolve(__dirname, '../../.release/qa-20261130/guest-browser.json'),
        JSON.stringify({
          id: browserLink.id,
          url: browserLink.publicUrl,
          before: browserBefore,
          api: origin,
        }),
      );
      console.log('Guest browser QA ready on localhost:3398');
      keep = true;
    }
  } finally {
    if (!keep) {
      await app.close();
      await db.$disconnect();
    }
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
