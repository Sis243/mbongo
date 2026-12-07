import { BackofficeService } from './backoffice.service';
import { ledgerDenomination, sumKnownAmounts } from '../common/currency-display';

const admin = { sub: 'admin-test', phone: '+243000', roles: [], permissions: [], type: 'admin' } as const;
const serviceFor = (db: unknown) => new BackofficeService(db as never, {} as never, { send: jest.fn().mockResolvedValue({}) } as never, { push: jest.fn().mockResolvedValue({}) } as never, undefined as never, undefined as never);

describe('Dashboard currency totals, isolated Prisma double', () => {
  it('aggregates CDF and USD pockets independently for the three distinct account fixtures', async () => {
    const wallets = [{ balance: 125000, usdBalance: 42.5 }, { balance: 0, usdBalance: 15 }, { balance: 8000, usdBalance: 0 }];
    const empty = () => ({ findMany: jest.fn().mockResolvedValue([]) });
    const db = {
      user: { findMany: jest.fn().mockResolvedValue(wallets.map((wallet, i) => ({ id: String(i), wallet }))) },
      wallet: { findMany: jest.fn().mockResolvedValue(wallets) },
      virtualCard: { findMany: jest.fn().mockResolvedValue([{ balance: 2, currency: 'CDF' }, { balance: 7.5, currency: 'USD' }]) },
      walletLedgerEntry: empty(), integrationChannel: empty(), merchant: empty(), merchantTerminal: empty(), merchantReceipt: empty(), merchantRole: empty(),
      kycSubmission: { ...empty(), count: jest.fn().mockResolvedValue(0) }, transaction: { count: jest.fn().mockResolvedValue(0) },
    };
    const result = await serviceFor(db).getDashboard();
    expect(result.summary).toMatchObject({ totalBalanceCDF: 133000, totalBalanceUSD: 57.5, totalBalance: 133000, totalBalanceCurrency: 'CDF', cardsBalances: [{ currency: 'CDF', balance: 2 }, { currency: 'USD', balance: 7.5 }] });
    expect(sumKnownAmounts([125000, null])).toBeNull();
    expect(sumKnownAmounts([])).toBe(0);
  });
});

describe('Manual administrative credit denomination', () => {
  function setup() {
    const wallet = { id: 'wallet-a', userId: 'a', balance: 125000, usdBalance: 42.5 };
    const transactions = new Map<string, Record<string, unknown>>();
    const tx = {
      $executeRaw: jest.fn(), wallet: {
        findUnique: jest.fn(async () => ({ ...wallet })),
        update: jest.fn(async ({ data }) => {
          for (const field of ['balance', 'usdBalance'] as const) if (data[field]?.increment) wallet[field] += data[field].increment;
          return { ...wallet };
        }),
      },
      transaction: {
        findUnique: jest.fn(async ({ where }) => transactions.get(where.idempotencyKey) ?? null),
        create: jest.fn(async ({ data }) => { const result = { ...data, id: 'tx-a' }; if (data.idempotencyKey) transactions.set(data.idempotencyKey, result); return result; }),
      },
      walletLedgerEntry: { create: jest.fn() }, auditLog: { create: jest.fn() },
    };
    const db = { user: { findUnique: jest.fn().mockResolvedValue({ id: 'a', fcmToken: null }) }, $transaction: jest.fn(async work => work(tx)) };
    return { wallet, tx, service: serviceFor(db) };
  }
  it.each(['CDF', 'USD'])('credits only the requested %s pocket and journals that same amount/currency', async currency => {
    const { wallet, tx, service } = setup();
    await service.creditUserWallet('a', { amount: 10, currency, reason: 'Fixture' }, admin as never);
    expect(wallet).toMatchObject(currency === 'USD' ? { balance: 125000, usdBalance: 52.5 } : { balance: 125010, usdBalance: 42.5 });
    expect(tx.wallet.update).toHaveBeenCalledWith({ where: { id: 'wallet-a' }, data: { [currency === 'USD' ? 'usdBalance' : 'balance']: { increment: 10 } } });
    expect(tx.walletLedgerEntry.create).toHaveBeenCalledWith({ data: expect.objectContaining({ amount: 10, balanceBefore: currency === 'USD' ? 42.5 : 125000, balanceAfter: currency === 'USD' ? 52.5 : 125010, metadata: JSON.stringify({ adminId: 'admin-test', currency }) }) });
  });
  it('replays a keyed credit once, rejecting reuse for another currency', async () => {
    const { wallet, tx, service } = setup();
    const body = { amount: 10, currency: 'USD', reason: 'Fixture', idempotencyKey: 'request-1' };
    await service.creditUserWallet('a', body, admin as never);
    await expect(service.creditUserWallet('a', body, admin as never)).resolves.toMatchObject({ replayed: true });
    expect(wallet.usdBalance).toBe(52.5);
    expect(tx.transaction.create).toHaveBeenCalledTimes(1);
    expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
    await expect(service.creditUserWallet('a', { ...body, currency: 'CDF' }, admin as never)).rejects.toThrow('Clé déjà utilisée');
  });
  it.each([0, -1, NaN, Infinity, 0.5, 1.005])('rejects invalid amounts without a movement: %s', async amount => {
    const { tx, service } = setup();
    await expect(service.creditUserWallet('a', { amount, currency: 'USD', reason: 'Fixture' }, admin as never)).rejects.toThrow();
    expect(tx.wallet.update).not.toHaveBeenCalled();
  });
});

describe('Ledger currency provenance', () => {
  it('uses the destination currency for an exchange credit and never guesses an unknown one', () => {
    expect(ledgerDenomination({ entryType: 'EXCHANGE', metadata: '{"currency":"USD"}', transaction: { currency: 'CDF' } })).toMatchObject({ currency: 'USD', currencySource: 'metadata' });
    expect(ledgerDenomination({ entryType: 'EXCHANGE', transaction: { currency: 'CDF' } }).currency).toBeNull();
    expect(ledgerDenomination({ metadata: 'invalid' }).currency).toBeNull();
  });
  it('labels the known historical USD-to-CDF admin conversion without changing its amounts', () => {
    expect(ledgerDenomination({ entryType: 'ADMIN_CREDIT', metadata: '{"currency":"CDF"}', transaction: { currency: 'CDF', metadata: '{"amountCDF":28000}' } })).toMatchObject({ currency: 'CDF', currencyWarning: null });
    expect(ledgerDenomination({ entryType: 'ADMIN_CREDIT', metadata: '{"currency":"USD"}', transaction: { currency: 'USD', metadata: '{"amountCDF":28000}' } })).toMatchObject({ currency: 'CDF', currencySource: 'legacy_conversion' });
  });
});
