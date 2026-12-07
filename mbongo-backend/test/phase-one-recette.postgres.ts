import { strict as assert } from 'node:assert';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import * as speakeasy from 'speakeasy';
import { AuthController } from '../src/auth/auth.controller';
import { AuthService } from '../src/auth/auth.service';
import { JwtStrategy } from '../src/auth/jwt.strategy';
import { UsersService } from '../src/users/users.service';
import { AdminAuthController } from '../src/admin-auth/admin-auth.controller';
import { AdminAuthService } from '../src/admin-auth/admin-auth.service';
import { AdminJwtGuard } from '../src/admin-auth/guards/admin-jwt.guard';
import { hashAdminPassword } from '../src/admin-auth/admin-password';
import { WalletController } from '../src/wallet/wallet.controller';
import { WalletService } from '../src/wallet/wallet.service';
import { TransactionsController } from '../src/transactions/transactions.controller';
import { TransactionsService } from '../src/transactions/transactions.service';
import { InboxService } from '../src/inbox/inbox.service';
import { FcmService } from '../src/notifications/fcm.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { MoneyResponseInterceptor } from '../src/common/money-response.interceptor';

async function main() {
  const raw = process.env.QA_DATABASE_URL;
  if (!raw) throw Error('QA_DATABASE_URL required');
  const target = new URL(raw);
  if (target.hostname !== '127.0.0.1' || target.port !== '54332' || !/^\/mbongo_recette_qa_\d+$/.test(target.pathname)) throw Error('Only the isolated local recette database is allowed');
  for (const key of ['MBONGO_URL', 'DATABASE_URL', 'MBONGO_URL_UNPOOLED', 'DATABASE_URL_UNPOOLED']) process.env[key] = raw;
  if (process.env.QA_ADMIN_ORIGIN !== 'http://127.0.0.1:3119' || process.env.NODE_ENV !== 'test') throw Error('Isolated admin and test environment required');
  const api = 'http://127.0.0.1:3909';
  const adminOrigin = process.env.QA_ADMIN_ORIGIN;
  const forbiddenProvider = () => { throw Error('External provider invoked during isolated recette'); };
  const module = await Test.createTestingModule({
    imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), PassportModule.register({ defaultStrategy: 'jwt' }), JwtModule.register({ secret: process.env.JWT_ACCESS_SECRET, signOptions: { expiresIn: '1d' } })],
    controllers: [AuthController, AdminAuthController, WalletController, TransactionsController],
    providers: [PrismaService, UsersService, AuthService, JwtStrategy, AdminAuthService, AdminJwtGuard, WalletService, TransactionsService, InboxService, { provide: FcmService, useValue: { send: forbiddenProvider } }, { provide: 'SMS_ADAPTER', useValue: { send: forbiddenProvider } }],
  }).compile();
  const app = module.createNestApplication({ logger: false });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalInterceptors(new MoneyResponseInterceptor());
  const db = module.get(PrismaService);
  const passed: string[] = [];
  let browser: any;
  try {
    await app.listen(3909, '127.0.0.1');
    assert.equal(await db.user.count(), 0, 'Requires an empty database; never removes existing data');
    const pin = '1234';
    const payer = await db.user.create({ data: { id: 'recette-client', name: 'Client fictif recette', phone: '+243000000091', pinHash: await bcrypt.hash(pin, 10), wallet: { create: { balance: '1000.50', usdBalance: '10.25' } }, kycSubmissions: { create: { status: 'APPROVED' } } } });
    await db.user.create({ data: { id: 'recette-owner', name: 'Marchand fictif recette', phone: '+243000000092', pinHash: await bcrypt.hash(pin, 10), wallet: { create: { balance: 0, usdBalance: 0 } }, businessApplications: { create: { role: 'MERCHANT', status: 'APPROVED', businessName: 'Boutique recette', location: 'Local uniquement', policySnapshot: '{}' } } } });
    await db.merchant.create({ data: { id: 'recette-merchant', name: 'Boutique recette', phone: '+243000000092', status: 'ACTIVE' } });
    await db.appSetting.create({ data: { key: 'exchange_cdf_usd_rates', value: JSON.stringify({ referenceRate: 2250, buyRate: 2300, sellRate: 2200 }) } });
    await db.transactionFee.create({ data: { id: 'merchant', title: 'Recette fictive', fixedFee: '2.50', percentFee: '0.5', minAmount: 0, maxAmount: 5000000, isActive: true } });
    const request = async (path: string, data?: object, token?: string, status = 200) => {
      const res = await fetch(api + path, { method: data ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: data ? JSON.stringify(data) : undefined });
      const body = await res.json();
      assert.equal(res.status, status, `${path}: ${JSON.stringify(body)}`);
      return body;
    };
    await request('/auth/login', { phone: payer.phone, pin: '0000' }, undefined, 401);
    const login = await request('/auth/login', { phone: payer.phone, pin }, undefined, 201);
    const token = login.tokens.accessToken;
    assert.ok(token);
    await request('/wallet/me', undefined, undefined, 401);
    const before = await request('/wallet/me', undefined, token);
    assert.equal(before.balance, 1000.5);
    assert.ok(before.balances.some((w: any) => w.currency === 'USD' && w.balance === 10.25));
    passed.push('Real user login, invalid PIN refusal, persisted session and CDF/USD wallet');
    for (const [currency, amount] of [['CDF', 125.25], ['USD', 1.25]] as const) {
      const form = { merchantId: 'recette-merchant', amount, currency, method: 'WALLET' };
      const quote = await request('/transactions/merchant-quote', form, token, 201);
      assert.equal(quote.merchant, 'Boutique recette');
      assert.equal(new Prisma.Decimal(amount).plus(quote.fee).toNumber(), quote.total);
      const body = { ...form, expectedFee: quote.fee, idempotencyKey: `recette-${currency}` };
      const paid = await request('/transactions/merchant-pay', body, token, 201);
      const replay = await request('/transactions/merchant-pay', body, token, 201);
      assert.equal(paid.id, replay.id);
      assert.equal(paid.status, 'SUCCESS');
      assert.equal(paid.fee, quote.fee);
      const receipt = await db.merchantReceipt.findUniqueOrThrow({ where: { id: paid.metadata.receiptId } });
      assert.equal(receipt.transactionId, paid.id);
      assert.equal(receipt.amount.toString(), String(amount));
      assert.equal(await db.walletLedgerEntry.count({ where: { transactionId: paid.id } }), 2);
      const payerWallet = await db.wallet.findUniqueOrThrow({ where: { userId: payer.id } });
      const merchantWallet = await db.wallet.findUniqueOrThrow({ where: { userId: 'recette-owner' } });
      const field = currency === 'CDF' ? 'balance' : 'usdBalance';
      const initial = currency === 'CDF' ? '1000.50' : '10.25';
      assert.ok(payerWallet[field].equals(new Prisma.Decimal(initial).minus(quote.total)));
      assert.ok(merchantWallet[field].equals(amount));
      passed.push(`${currency}: authenticated quote, confirmed fee, payment, replay once, receipt, two ledger entries and exact balances`);
    }
    const history = await request('/transactions', undefined, token);
    assert.ok(Array.isArray(history) ? history.length === 2 : history.data?.length === 2);
    await request('/auth/logout', { refreshToken: login.tokens.refreshToken }, undefined, 201);
    await request('/wallet/me', undefined, token, 401);
    passed.push('History contains both payments and user logout revokes access');

    const password = 'Recette locale uniquement 2026!';
    await db.adminUser.create({ data: { phone: '+243000000093', pinHash: await hashAdminPassword(password) } });
    const { chromium } = require('../../mbongo-admin/node_modules/playwright');
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.route('**/*', (route: any) => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await page.goto(adminOrigin);
    const proxy = async (path: string, body?: object) => page.evaluate(async ({ path, body }: any) => {
      const res = await fetch('/api/proxy/admin-auth/' + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      return { status: res.status, body: await res.json() };
    }, { path, body });
    const adminLogin = await proxy('login', { phone: '+243000000093', pin: password });
    assert.equal(adminLogin.status, 201);
    assert.equal(adminLogin.body.access_token, undefined);
    let cookie = (await context.cookies()).find((c: any) => c.name === 'mbongo_admin_session');
    assert.ok(cookie?.httpOnly && cookie.sameSite === 'Strict');
    assert.equal(await page.evaluate(() => localStorage.getItem('mbongo_admin_token')), null);
    const oldToken = cookie.value;
    assert.equal((await proxy('me')).status, 200);
    const setup = await proxy('totp/setup', {});
    assert.equal(setup.status, 201);
    const totpCode = speakeasy.totp({ secret: setup.body.secret, encoding: 'base32' });
    const confirmed = await proxy('totp/confirm', { token: totpCode });
    assert.equal(confirmed.status, 201);
    assert.equal(confirmed.body.access_token, undefined);
    cookie = (await context.cookies()).find((c: any) => c.name === 'mbongo_admin_session');
    assert.ok(cookie.value !== oldToken);
    await request('/admin-auth/me', undefined, oldToken, 401);
    assert.equal((await proxy('me')).status, 200);
    assert.equal((await proxy('logout', {})).status, 201);
    assert.equal((await proxy('me')).status, 401);
    assert.equal((await proxy('login', { phone: '+243000000093', pin: password })).status, 401);
    const second = await proxy('login', { phone: '+243000000093', pin: password, totpCode: speakeasy.totp({ secret: setup.body.secret, encoding: 'base32' }) });
    assert.equal(second.status, 201);
    assert.equal((await proxy('logout', {})).status, 201);
    passed.push('Browser → real Next proxy → real admin API → PostgreSQL: HttpOnly session, TOTP setup/confirm, token rotation, old token rejection, logout and second-factor login');
    assert.equal(await db.transaction.count(), 2);
    assert.equal(await db.merchantReceipt.count(), 2);
    assert.equal(await db.walletLedgerEntry.count(), 4);
    const report = { checkedAt: new Date().toISOString(), database: target.pathname.slice(1), passed, financialRows: { transactions: 2, receipts: 2, ledgerEntries: 4 }, externalProvidersCalled: false };
    writeFileSync(join(__dirname, '../../.release/recette-20261124/end-to-end.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await browser?.close();
    await app.close();
    await db.$disconnect();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
