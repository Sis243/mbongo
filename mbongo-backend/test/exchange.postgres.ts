import { strict as assert } from 'node:assert';
import { PrismaService } from '../src/prisma/prisma.service';
import { ExchangeService } from '../src/exchange/exchange.service';
import { BackofficeService } from '../src/backoffice/backoffice.service';
import { MerchantController } from '../src/merchant.controller';

async function main() {
  const raw = process.env.QA_DATABASE_URL;
  if (!raw) throw new Error('QA_DATABASE_URL required');
  const url = new URL(raw);
  if (url.hostname !== '127.0.0.1' || url.port !== '54331' || !/^\/mbongo_exchange_qa(?:_\d+)?$/.test(url.pathname)) throw new Error('Only isolated local exchange QA database is allowed');
  for (const key of ['MBONGO_URL', 'DATABASE_URL', 'MBONGO_URL_UNPOOLED', 'DATABASE_URL_UNPOOLED']) process.env[key] = raw;
  const db = new PrismaService(); await db.$connect();
  try {
    assert.equal(await db.user.count(), 0, 'Requires empty QA database; never clears existing data');
    await db.currency.createMany({ data: [
      { id: 'CDF', country: 'RDC', name: 'Franc', symbol: 'FC', rate: 2850, rateLabel: 'legacy', isEnabled: true },
      { id: 'USD', country: 'USA', name: 'Dollar', symbol: '$', rate: 1, rateLabel: 'legacy', isEnabled: true },
    ] });
    await db.user.create({ data: { id: 'fixture', name: 'Fixture', phone: '+243000000009', pinHash: 'not-a-login', wallet: { create: { balance: 23000, usdBalance: 10 } }, kycSubmissions: { create: { status: 'APPROVED' } } } });
    const exchange = new ExchangeService(db);
    const admin = new BackofficeService(db, {} as never, {} as never, {} as never, undefined as never, undefined);
    const merchant = new MerchantController(db);
    assert.equal(await admin.getExchangeRates(), null);
    await assert.rejects(exchange.getRates(), /Configurez/);
    await admin.updateExchangeRates({ referenceRate: 2250, buyRate: 2300, sellRate: 2250 }, { sub: 'fixture-admin' } as never);
    assert.equal((await merchant.listCurrencies()).find(c => c.id === 'CDF')!.rate, 2250);
    assert.equal((await admin.listCurrencies()).currencies.find(c => c.id === 'CDF')!.rate, 2250);
    const initial = await exchange.getRates();
    assert.equal(initial.buyRate, 2300); assert.equal(initial.sellRate, 2250); assert.equal(initial.referenceRate, 2250);
    const bought = await Promise.all([exchange.execute('fixture', 23000, 'CDF_TO_USD', 'purchase', 2300), exchange.execute('fixture', 23000, 'CDF_TO_USD', 'purchase', 2300)]);
    assert.equal(bought[0].transactionId, bought[1].transactionId);
    let wallet = await db.wallet.findUniqueOrThrow({ where: { userId: 'fixture' } });
    assert.equal(String(wallet.balance), String(0)); assert.equal(String(wallet.usdBalance), String(20));
    await exchange.execute('fixture', 10, 'USD_TO_CDF', 'sale', 2250);
    wallet = await db.wallet.findUniqueOrThrow({ where: { userId: 'fixture' } });
    assert.equal(String(wallet.balance), String(22500)); assert.equal(String(wallet.usdBalance), String(10));
    assert.equal(await db.transaction.count(), 2); assert.equal(await db.walletLedgerEntry.count(), 4);
    const changed = { referenceRate: 2260, buyRate: 2400, sellRate: 2200 };
    await admin.updateExchangeRates(changed, { sub: 'fixture-admin' } as never);
    assert.equal(await db.auditLog.count({ where: { action: 'UPDATE_EXCHANGE_RATES' } }), 2);
    await assert.rejects(exchange.execute('fixture', 2300, 'CDF_TO_USD', 'stale', 2300), /Le taux a changé/);
    assert.equal(await db.transaction.count(), 2);
    assert.equal((await merchant.listCurrencies()).find(c => c.id === 'CDF')!.rate, 2260);
    assert.equal((await exchange.quote('fixture', 2400, 'CDF_TO_USD')).usdAmount, 1);
    assert.equal((await new ExchangeService(db).getRates()).buyRate, 2400);
    assert.equal((await exchange.quote('fixture', 1, 'USD_TO_CDF')).cdfAmount, 2200);
    await assert.rejects(admin.updateExchangeRates({ ...changed, buyRate: 2100 }, { sub: 'fixture-admin' } as never));
    assert.deepEqual(await admin.getExchangeRates(), changed);
    await assert.rejects(admin.updateCurrency('CDF', { rate: 3000 }));
    await assert.rejects(admin.updateExchangeRate('USD', 2));
    console.log('PASS real PostgreSQL: reference 2250, buy 2300, sell 2250, one concurrent debit, two pockets and four ledger entries; atomic audited configuration; stale quote rejected; legacy writes blocked');
  } finally { await db.$disconnect(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
