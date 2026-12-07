import { ExchangeService } from './exchange.service';

function fixture() {
  const wallet = { id: 'wallet', userId: 'user', balance: 50000, usdBalance: 10 };
  const tx = {
    $executeRaw: jest.fn(),
    wallet: { findUnique: jest.fn().mockResolvedValue(wallet), updateMany: jest.fn().mockResolvedValue({ count: 1 }), findUniqueOrThrow: jest.fn().mockResolvedValue({ ...wallet, balance: 23000, usdBalance: 20 }) },
    transaction: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 'exchange-1' }), update: jest.fn() },
    walletLedgerEntry: { createMany: jest.fn() },
  };
  const prisma = {
    appSetting: { findUnique: jest.fn().mockResolvedValue({ value: JSON.stringify({ referenceRate: 2250, buyRate: 2300, sellRate: 2250 }) }) },
    currency: { findMany: jest.fn().mockResolvedValue([{ id: 'CDF', rate: 2500, isEnabled: true }, { id: 'USD', rate: 1, isEnabled: true }]) },
    kycSubmission: { findFirst: jest.fn().mockResolvedValue({ status: 'APPROVED' }) },
    $transaction: jest.fn(work => work(tx)),
  };
  return { service: new ExchangeService(prisma as never), prisma, tx };
}

describe('exchange settlement', () => {
  it('does not settle at a rate different from the one confirmed by the user', async () => {
    const { service, tx } = fixture();
    await expect(service.execute('user', 23000, 'CDF_TO_USD', undefined, 2600)).rejects.toThrow('Le taux a changé');
    expect(tx.wallet.updateMany).not.toHaveBeenCalled();
  });
  it('uses the customer purchase rate and credits the USD pocket', async () => {
    const { service, tx } = fixture();
    await expect(service.execute('user', 23000, 'CDF_TO_USD')).resolves.toMatchObject({ usdReceived: 10, newUsdBalance: 20 });
    expect(tx.wallet.updateMany).toHaveBeenCalledWith({ where: { userId: 'user', balance: { gte: 23000 } }, data: { balance: { decrement: 23000 }, usdBalance: { increment: 10 } } });
    expect(tx.walletLedgerEntry.createMany.mock.calls[0][0].data).toHaveLength(2);
  });

  it('does not create a transaction or journal entry if a concurrent debit consumes the balance', async () => {
    const { service, tx } = fixture();
    tx.wallet.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.execute('user', 23000, 'CDF_TO_USD')).rejects.toThrow('Solde CDF insuffisant');
    expect(tx.transaction.create).not.toHaveBeenCalled();
    expect(tx.walletLedgerEntry.createMany).not.toHaveBeenCalled();
  });

  it('returns an already-settled result without a second debit and rejects key reuse for different input', async () => {
    const { service, tx } = fixture();
    const result = { transactionId: 'original' };
    tx.transaction.findUnique.mockResolvedValue({ metadata: JSON.stringify({ direction: 'CDF_TO_USD', sourceAmount: 23000, result }) } as never);
    await expect(service.execute('user', 23000, 'CDF_TO_USD', 'retry-key')).resolves.toEqual(result);
    expect(tx.wallet.updateMany).not.toHaveBeenCalled();
    await expect(service.execute('user', 30000, 'CDF_TO_USD', 'retry-key')).rejects.toThrow('Clé déjà utilisée');
  });

  it('rejects unavailable rates, missing KYC and conversions rounded to zero', async () => {
    const { service, prisma } = fixture();
    await expect(service.quote('user', 0.01, 'CDF_TO_USD')).rejects.toThrow('Montant trop faible');
    prisma.kycSubmission.findFirst.mockResolvedValue({ status: 'SUBMITTED' });
    await expect(service.execute('user', 23000, 'CDF_TO_USD')).rejects.toThrow('Verification KYC');
    prisma.currency.findMany.mockResolvedValue([]);
    await expect(service.getRates()).rejects.toThrow('Taux de change indisponible');
  });

  it('debits USD when selling dollars, without debiting CDF', async () => {
    const { service, tx } = fixture();
    await service.execute('user', 5, 'USD_TO_CDF');
    expect(tx.wallet.updateMany).toHaveBeenCalledWith({ where: { userId: 'user', usdBalance: { gte: 5 } }, data: { usdBalance: { decrement: 5 }, balance: { increment: 11250 } } });
  });
});
