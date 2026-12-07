import { strict as assert } from 'node:assert';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { MerchantSettlementService } from '../src/transactions/merchant-settlement.service';
import { AdminAuthService } from '../src/admin-auth/admin-auth.service';
import { AdminJwtGuard } from '../src/admin-auth/guards/admin-jwt.guard';
import { JwtService } from '@nestjs/jwt';
import { hashAdminPassword } from '../src/admin-auth/admin-password';
import { MoneyResponseInterceptor } from '../src/common/money-response.interceptor';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TransactionsController } from '../src/transactions/transactions.controller';
import { TransactionsService } from '../src/transactions/transactions.service';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';

async function main() {
  const raw = process.env.QA_DATABASE_URL;
  if (!raw) throw new Error('QA_DATABASE_URL required');
  const url = new URL(raw);
  if (url.hostname !== '127.0.0.1' || url.port !== '54332' || !/^\/mbongo_improvements_qa(?:_\d+)?$/.test(url.pathname)) throw new Error('Only the isolated improvements QA database is allowed');
  for (const key of ['MBONGO_URL', 'DATABASE_URL', 'MBONGO_URL_UNPOOLED', 'DATABASE_URL_UNPOOLED']) process.env[key] = raw;
  process.env.JWT_ACCESS_SECRET = 'local-improvements-test-secret-32-characters';
  const db = new PrismaService();
  await db.$connect();
  const module = await Test.createTestingModule({ controllers: [TransactionsController], providers: [
    { provide: PrismaService, useValue: db },
    { provide: TransactionsService, useValue: new TransactionsService(db, {} as never, {} as never, {} as never, undefined as never, undefined as never) },
  ] }).overrideGuard(JwtAuthGuard).useValue({ canActivate(context: any) { context.switchToHttp().getRequest().user = { userId: 'qa-payer' }; return true; } }).compile();
  const app = module.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalInterceptors(new MoneyResponseInterceptor());
  const payments = new MerchantSettlementService(db);
  await app.listen(0, '127.0.0.1');
  const origin = await app.getUrl();
  try {
    assert.equal(await db.user.count(), 0, 'Requires an empty QA database; never deletes existing data');
    await db.user.create({ data: { id: 'qa-payer', name: 'Client fictif', phone: '+243000000081', pinHash: 'not-a-login', wallet: { create: { balance: 100, usdBalance: 10 } }, kycSubmissions: { create: { status: 'APPROVED' } } } });
    await db.user.create({ data: { id: 'qa-owner', name: 'Marchand fictif', phone: '+243000000082', pinHash: 'not-a-login', wallet: { create: { balance: 0, usdBalance: 0 } }, businessApplications: { create: { role: 'MERCHANT', status: 'APPROVED', businessName: 'Boutique QA', location: 'Local', policySnapshot: '{}' } } } });
    await db.merchant.create({ data: { id: 'qa-merchant', name: 'Boutique QA', phone: '+243000000082', status: 'ACTIVE' } });
    const body = { userId: 'qa-payer', merchantId: 'qa-merchant', amount: 0.1, currency: 'CDF', method: 'WALLET', expectedFee: 0, idempotencyKey: 'concurrent-one' };
    const quote = await payments.quote(body);
    assert.equal(quote.merchant, 'Boutique QA'); assert.equal(quote.total, 0.1);
    const concurrent = await Promise.all([payments.pay(body), payments.pay(body)]);
    assert.equal(concurrent[0].id, concurrent[1].id);
    assert.equal(await db.transaction.count(), 1); assert.equal(await db.merchantReceipt.count(), 1); assert.equal(await db.walletLedgerEntry.count(), 2);
    assert.equal((await db.wallet.findUniqueOrThrow({ where: { userId: 'qa-payer' } })).balance.toString(), '99.9');
    await assert.rejects(payments.pay({ ...body, amount: 0.2 }), /autre paiement/);
    await payments.pay({ ...body, amount: 0.2, idempotencyKey: 'cents-two' });
    let owner = await db.wallet.findUniqueOrThrow({ where: { userId: 'qa-owner' } });
    assert.equal(owner.balance.toString(), '0.3'); assert.equal(owner.usdBalance.toString(), '0');

    // USD uses its own pocket. Limits and fixed fees use the reference CDF rate.
    await db.appSetting.upsert({ where: { key: 'exchange_cdf_usd_rates' }, create: { key: 'exchange_cdf_usd_rates', value: JSON.stringify({ referenceRate: 2250, buyRate: 2300, sellRate: 2200 }) }, update: { value: JSON.stringify({ referenceRate: 2250, buyRate: 2300, sellRate: 2200 }) } });
    await payments.pay({ ...body, amount: 1.25, currency: 'USD', idempotencyKey: 'usd' });
    owner = await db.wallet.findUniqueOrThrow({ where: { userId: 'qa-owner' } });
    assert.equal(owner.balance.toString(), '0.3'); assert.equal(owner.usdBalance.toString(), '1.25');

    // An unavailable receipt writer must roll back the debit and the credit.
    const before = await db.wallet.findMany({ orderBy: { id: 'asc' } });
    const brokenDb = { $transaction: (work: (tx: Prisma.TransactionClient) => Promise<unknown>, options: object) => db.$transaction(tx => work(new Proxy(tx, { get(target, prop) { if (prop === 'merchantReceipt') return { create: async () => { throw new Error('receipt-unavailable'); } }; return Reflect.get(target, prop); } })), options) };
    await assert.rejects(new MerchantSettlementService(brokenDb as never).pay({ ...body, amount: 5, idempotencyKey: 'rollback' }), /receipt-unavailable/);
    assert.deepEqual(await db.wallet.findMany({ orderBy: { id: 'asc' } }), before);
    assert.equal(await db.transaction.count({ where: { idempotencyKey: 'merchant:qa-payer:rollback' } }), 0);

    // Concurrent distinct purchases cannot spend the same available balance twice.
    await db.wallet.update({ where: { userId: 'qa-payer' }, data: { usdBalance: 0.1 } });
    const overspend = await Promise.allSettled(['spend-a', 'spend-b'].map(key => payments.pay({ ...body, amount: 0.08, currency: 'USD', idempotencyKey: key })));
    assert.equal(overspend.filter(r => r.status === 'fulfilled').length, 1);
    assert.equal((await db.wallet.findUniqueOrThrow({ where: { userId: 'qa-payer' } })).usdBalance.toString(), '0.02');

    // Refuse missing approval, ambiguous ownership, suspension and own-account payment.
    await db.user.update({ where: { id: 'qa-owner' }, data: { status: 'SUSPENDED' } });
    await assert.rejects(payments.pay({ ...body, idempotencyKey: 'suspended' }));
    await db.user.update({ where: { id: 'qa-owner' }, data: { status: 'ACTIVE' } });
    await assert.rejects(payments.pay({ ...body, userId: 'qa-owner', idempotencyKey: 'self' }));
    await db.businessApplication.updateMany({ where: { userId: 'qa-owner' }, data: { status: 'REJECTED' } });
    await assert.rejects(payments.pay({ ...body, idempotencyKey: 'no-approval' }));
    await db.businessApplication.updateMany({ where: { userId: 'qa-owner' }, data: { status: 'APPROVED' } });
    await db.merchant.create({ data: { id: 'ambiguous', name: 'Ambiguous QA', phone: '+243000000082', status: 'ACTIVE' } });
    await assert.rejects(payments.pay({ ...body, idempotencyKey: 'ambiguous' }));
    await db.merchant.update({ where: { id: 'ambiguous' }, data: { phone: null } });

    const feeData = { fixedFee: 1.25, percentFee: 0, minAmount: 0, maxAmount: 5000000, isActive: true };
    await db.transactionFee.upsert({ where: { id: 'merchant' }, create: { id: 'merchant', title: 'QA merchant', ...feeData }, update: feeData });
    await assert.rejects(payments.pay({ ...body, idempotencyKey: 'stale-fee' }), /frais ont changé/);
    const priced = await payments.pay({ ...body, amount: 2, expectedFee: 1.25, idempotencyKey: 'priced' });
    assert.equal(priced.fee, 1.25);

    // Verify the real HTTP validation boundary, including unknown fields.
    const request = (path: string, data: object) => fetch(origin + '/transactions/merchant-' + path.slice(1), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
    assert.equal((await request('/pay', { ...body, amount: 0.001 })).status, 400);
    assert.equal((await request('/pay', { ...body, method: 'NFC' })).status, 400);
    assert.equal((await request('/pay', { ...body, customerPhone: '+243000000082' })).status, 400);
    const response = await request('/pay', { ...body, amount: 0.5, expectedFee: 1.25, idempotencyKey: 'http' });
    assert.equal(response.status, 201);
    const json = await response.json(); assert.equal(typeof json.amount, 'number'); assert.equal(json.status, 'SUCCESS'); assert.ok(json.metadata.receiptId);
    const replay = await request('/pay', { ...body, userId: 'forged-user', amount: 0.5, expectedFee: 1.25, idempotencyKey: 'http' });
    assert.equal((await replay.json()).id, json.id, 'Controller uses authenticated subject, ignoring forged userId');
    const walletTotal = await db.wallet.aggregate({ _sum: { balance: true } });
    // Only the two charged fees reduce the sum of customer and merchant wallets.
    assert.equal(walletTotal._sum.balance!.toString(), '97.5');
    const receipts = await db.merchantReceipt.findMany({ include: { transaction: true } });
    assert.ok(receipts.every(r => r.transaction?.status === 'SUCCESS' && r.amount.equals(r.transaction.amount)));

    // Two sessions can coexist; logging out revokes only the selected one.
    const admin = await db.adminUser.create({ data: { phone: '+243000000083', pinHash: await hashAdminPassword('Une phrase locale pour QA!') } });
    const jwt = new JwtService({ secret: process.env.JWT_ACCESS_SECRET, signOptions: { expiresIn: '1d' } });
    const auth = new AdminAuthService(db, jwt);
    const first = await auth.login(admin.phone, 'Une phrase locale pour QA!');
    const second = await auth.login(admin.phone, 'Une phrase locale pour QA!');
    const firstPayload = jwt.verify(first.access_token);
    const secondPayload = jwt.verify(second.access_token);
    assert.notEqual(firstPayload.sid, secondPayload.sid);
    const guard = new AdminJwtGuard(jwt, db);
    const context = (token: string) => ({ switchToHttp: () => ({ getRequest: () => ({ headers: { authorization: 'Bearer ' + token } }) }) }) as never;
    await guard.canActivate(context(first.access_token));
    await auth.logout(admin.id, firstPayload.sid);
    await assert.rejects(guard.canActivate(context(first.access_token)));
    await guard.canActivate(context(second.access_token));
    await db.adminSession.update({ where: { id: secondPayload.sid }, data: { expiresAt: new Date(0) } });
    await assert.rejects(guard.canActivate(context(second.access_token)));
    console.log('PASS PostgreSQL + HTTP: exact cents, CDF/USD pockets, concurrent duplicate payment once, insufficient balance, receipt rollback, merchant approval/ownership, confirmed fees, numeric JSON, individual session revocation and expiry.');
  } finally { await app.close(); await db.$disconnect(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
