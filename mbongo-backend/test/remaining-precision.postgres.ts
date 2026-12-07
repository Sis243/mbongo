import { strict as assert } from 'node:assert';
import { Test } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { CardsService } from '../src/cards/cards.service';
import { CardsController } from '../src/cards/cards.controller';
import { BankService } from '../src/bank/bank.service';
import { BankController } from '../src/bank/bank.controller';
import { PaymentLinksService } from '../src/payment-links/payment-links.service';
import { PaymentLinksController } from '../src/payment-links/payment-links.controller';
import { AnalyticsController } from '../src/analytics/analytics.controller';
import { MerchantController } from '../src/merchant.controller';
import { BackofficeService } from '../src/backoffice/backoffice.service';
import { TransactionsService } from '../src/transactions/transactions.service';
import { TransactionsController } from '../src/transactions/transactions.controller';
import { ExchangeService } from '../src/exchange/exchange.service';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';
import { MoneyResponseInterceptor } from '../src/common/money-response.interceptor';

async function main() {
  const raw = process.env.QA_DATABASE_URL;
  if (!raw) throw new Error('QA_DATABASE_URL required');
  const url = new URL(raw);
  if (
    url.hostname !== '127.0.0.1' ||
    url.port !== '54332' ||
    !/^\/mbongo_financial_qa(?:_\d+)?$/.test(url.pathname)
  )
    throw new Error('Only the isolated local financial QA database is allowed');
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
  const cards = new CardsService(db),
    bank = new BankService(db),
    links = new PaymentLinksService(db),
    analytics = new AnalyticsController(db),
    exchange = new ExchangeService(db);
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
    { send: async () => undefined } as never,
    { push: async () => undefined } as never,
    { send: async () => undefined } as never,
    undefined as never,
    undefined as never,
  );
  const module = await Test.createTestingModule({
    controllers: [
      CardsController,
      BankController,
      PaymentLinksController,
      AnalyticsController,
      MerchantController,
      TransactionsController,
    ],
    providers: [
      { provide: PrismaService, useValue: db },
      { provide: CardsService, useValue: cards },
      { provide: BankService, useValue: bank },
      { provide: PaymentLinksService, useValue: links },
      { provide: TransactionsService, useValue: movements },
    ],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue({
      canActivate(context: any) {
        context.switchToHttp().getRequest().user = { userId: 'owner' };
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
  const wallet = () =>
    db.wallet.findUniqueOrThrow({ where: { userId: 'owner' } });
  try {
    assert.equal(
      await db.user.count(),
      0,
      'Requires empty QA fixtures; never deletes existing records',
    );
    await db.user.create({
      data: {
        id: 'owner',
        name: 'Fictitious owner',
        phone: '+243000000071',
        pinHash: 'not-a-login',
        wallet: { create: { balance: 100, usdBalance: 20 } },
        kycSubmissions: { create: { status: 'APPROVED' } },
      },
    });
    await db.user.create({
      data: {
        id: 'recipient',
        name: 'Fictitious recipient',
        phone: '+243000000072',
        pinHash: 'not-a-login',
        wallet: { create: { balance: 0, usdBalance: 0 } },
      },
    });
    const card = await cards.createVirtualCard({
      userId: 'owner',
      holderName: 'QA Owner',
      currency: 'CDF',
      brand: 'VISA',
    });
    await cards.topupVirtualCard(card.id, {
      userId: 'owner',
      amount: 0.1,
      idempotencyKey: 'card-a',
    });
    await cards.topupVirtualCard(card.id, {
      userId: 'owner',
      amount: 0.2,
      idempotencyKey: 'card-b',
    });
    await cards.topupVirtualCard(card.id, {
      userId: 'owner',
      amount: 0.2,
      idempotencyKey: 'card-b',
    });
    assert.equal(
      (
        await db.virtualCard.findUniqueOrThrow({ where: { id: card.id } })
      ).balance.toString(),
      '0.3',
    );
    assert.equal((await wallet()).balance.toString(), '99.7');
    const operations = await db.virtualCardOperation.findMany({
      where: { cardId: card.id, type: 'TOPUP' },
    });
    assert.equal(operations.length, 2);
    assert.equal(
      operations
        .find((op) => op.amount?.equals('0.2'))
        ?.balanceAfter?.toString(),
      '0.3',
    );
    await assert.rejects(
      cards.topupVirtualCard(card.id, {
        userId: 'owner',
        amount: 0.1,
        idempotencyKey: 'provider-fail',
      }),
    );
    await assert.rejects(
      cards.topupVirtualCard(card.id, { userId: 'owner', amount: 0.001 }),
    );
    assert.equal((await wallet()).balance.toString(), '99.7');

    const account = await bank.link('owner', {
      accountNumber: 'LOCAL-QA-ONLY',
      accountHolder: 'QA Owner',
      currency: 'CDF',
    });
    await db.linkedBankAccount.update({
      where: { id: account.id },
      data: { balance: { increment: 0.1 } },
    });
    await db.linkedBankAccount.update({
      where: { id: account.id },
      data: { balance: { increment: 0.2 } },
    });
    assert.equal(
      (
        await db.linkedBankAccount.findUniqueOrThrow({
          where: { id: account.id },
        })
      ).balance.toString(),
      '0.3',
    );
    await movements.transferAccountToWallet('owner', account.id, 0.1);
    await movements.transferAccountToWallet('owner', account.id, 0.2);
    assert.equal((await wallet()).balance.toString(), '100');
    assert.equal(
      (
        await db.linkedBankAccount.findUniqueOrThrow({
          where: { id: account.id },
        })
      ).balance.toString(),
      '0',
    );
    await assert.rejects(
      movements.transferWalletToAccount('owner', account.id, 0.001),
    );

    const linkA = await links.create('owner', {
      title: 'A',
      amount: 0.1,
      currency: 'CDF',
    });
    const linkB = await links.create('owner', {
      title: 'B',
      amount: 0.2,
      currency: 'CDF',
    });
    assert.equal(linkA.amount.plus(linkB.amount).toString(), '0.3');
    const linkUsd = await links.create('owner', {
      title: 'USD',
      amount: 0.4,
      currency: 'USD',
    });
    await db.paymentLink.updateMany({
      where: { id: { in: [linkA.id, linkB.id, linkUsd.id] } },
      data: { status: 'PAID' },
    });
    const volumes = (await backoffice.listPaymentLinks()).stats;
    assert.equal(volumes.volume, 0, 'Legacy PAID labels without a settlement are not collected money');
    assert.equal(volumes.volumeCurrency, 'CDF');
    assert.deepEqual(volumes.volumes, []);
    await assert.rejects(
      links.create('owner', {
        title: 'Invalid',
        amount: 0.001,
        currency: 'CDF',
      }),
    );
    await analytics.upsertBudget(
      { userId: 'owner', phone: '+243000000071' },
      { category: 'Transport', limitAmount: 0.3, currency: 'USD' },
    );
    assert.equal(
      (
        await db.monthlyBudget.findFirstOrThrow({ where: { userId: 'owner' } })
      ).limitAmount.toString(),
      '0.3',
    );
    await assert.rejects(
      analytics.upsertBudget(
        { userId: 'owner', phone: '' },
        { category: 'Invalid', limitAmount: 0.001 },
      ),
    );

    const rateData = [
      {
        id: 'CDF',
        name: 'Franc',
        country: 'RDC',
        symbol: 'FC',
        rateLabel: 'Legacy',
        rate: 2250.12345678,
        isEnabled: true,
      },
      {
        id: 'USD',
        name: 'Dollar',
        country: 'USA',
        symbol: '$',
        rateLabel: 'USD',
        rate: 1,
        isEnabled: true,
      },
      {
        id: 'EUR',
        name: 'Euro',
        country: 'EU',
        symbol: 'EUR',
        rateLabel: 'EUR',
        rate: 0.91234567,
        isEnabled: true,
      },
    ];
    for (const rate of rateData)
      await db.currency.upsert({
        where: { id: rate.id },
        create: rate,
        update: rate,
      });
    const settings = { referenceRate: 2250.12, buyRate: 2300, sellRate: 2200 };
    await db.appSetting.upsert({
      where: { key: 'exchange_cdf_usd_rates' },
      create: {
        key: 'exchange_cdf_usd_rates',
        value: JSON.stringify(settings),
      },
      update: { value: JSON.stringify(settings) },
    });
    assert.equal(
      (
        await db.currency.findUniqueOrThrow({ where: { id: 'CDF' } })
      ).rate.toString(),
      '2250.12345678',
    );
    assert.equal((await exchange.getRates()).referenceRate, 2250.12);
    assert.equal(
      (await exchange.quote('owner', 23, 'CDF_TO_USD')).usdAmount,
      0.01,
    );
    const merchant = new MerchantController(db);
    const currencies = await merchant.listCurrencies();
    assert.equal(currencies.find((c) => c.id === 'EUR')?.rate, 0.91234567);
    assert.equal(currencies.find((c) => c.id === 'CDF')?.rate, 2250.12);
    const fee = {
      title: 'QA exact fee',
      fixedFee: 0.1,
      percentFee: 0.123456,
      minAmount: 0,
      maxAmount: 1000.12,
      dailyLimit: 1000.99,
      monthlyLimit: 2000.99,
      agentFixedCommission: 0,
      agentPercentCommission: 0.654321,
      isActive: true,
      currency: 'CDF',
    };
    await db.transactionFee.upsert({
      where: { id: 'transfer' },
      create: { id: 'transfer', ...fee },
      update: fee,
    });
    const storedFee = await db.transactionFee.findUniqueOrThrow({
      where: { id: 'transfer' },
    });
    assert.equal(storedFee.percentFee.toString(), '0.123456');
    assert.equal(storedFee.agentPercentCommission.toString(), '0.654321');
    const transfer = await movements.createTransfer({
      senderId: 'owner',
      receiverId: 'recipient',
      amount: 10,
      currency: 'CDF',
      idempotencyKey: 'fee-transfer',
    });
    assert.equal(String(transfer.fee), String(0.11));
    assert.equal((await wallet()).balance.toString(), '89.89');
    assert.equal(
      (await backoffice.listFees()).summary.maxDailyLimit >= 1000.99,
      true,
    );

    const response = await fetch(
      origin + '/transactions/withdrawal-code/generate',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ amount: 0.3, currency: 'USD', expectedFee: (await movements.quoteWithdrawalCode(0.3, 'USD')).fee }),
      },
    );
    assert.equal(response.status, 201);
    const code = await response.json();
    assert.equal(code.amount, 0.3);
    assert.equal(
      (
        await db.withdrawalCode.findUniqueOrThrow({
          where: { code: code.code },
        })
      ).amount.toString(),
      '0.3',
    );
    const cardJson = await fetch(origin + '/cards/me').then((r) => r.json());
    assert.equal(cardJson[0].balance, 0.3);
    const bankJson = await fetch(origin + '/bank/linked').then((r) => r.json());
    assert.equal(bankJson.accounts[0].balance, 0);
    const linksJson = await fetch(origin + '/payment-links/my').then((r) =>
      r.json(),
    );
    assert.ok(
      linksJson.links.every(
        (l: { amount: unknown }) => typeof l.amount === 'number',
      ),
    );
    const budgetsJson = await fetch(origin + '/analytics/budgets').then((r) =>
      r.json(),
    );
    assert.equal(budgetsJson.data[0].limitAmount, 0.3);

    // Exact storage does not activate a real card issuer or bank integration.
    process.env.NODE_ENV = 'production';
    await assert.rejects(
      cards.topupVirtualCard(card.id, { userId: 'owner', amount: 0.1 }),
      /non activ/,
    );
    await assert.rejects(
      movements.transferWalletToAccount('owner', account.id, 0.1),
      /indisponibles/,
    );
    process.env.NODE_ENV = 'test';
    const columns = await db.$queryRaw<
      { count: bigint }[]
    >`SELECT COUNT(*)::bigint AS count FROM information_schema.columns WHERE table_schema = 'public' AND data_type = 'double precision'`;
    assert.equal(Number(columns[0].count), 0);
    console.log(
      'PASS PostgreSQL + HTTP: exact card topups and operations, linked-account cents, payment links, budgets, 8-place rates, 6-place percentages, actual transfer fees, withdrawal code numeric JSON, zero floating database columns and production simulation guards. No real provider used.',
    );
  } finally {
    process.env.NODE_ENV = 'test';
    await app.close();
    await db.$disconnect();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
