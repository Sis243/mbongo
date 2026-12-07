import { balanceField, financialTransaction, positiveAmount } from './financial-transaction';

describe('financial transaction boundaries', () => {
  it('retries rolled-back serialization conflicts with serializable isolation', async () => {
    const work = jest.fn().mockResolvedValue('settled');
    const prisma = { $transaction: jest.fn().mockRejectedValueOnce({ code: 'P2034' }).mockImplementation(work => work({})) };
    await expect(financialTransaction(prisma as never, work)).resolves.toBe('settled');
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(prisma.$transaction).toHaveBeenLastCalledWith(work, { isolationLevel: 'Serializable' });
  });

  it('does not retry business errors or arbitrary failures', async () => {
    const prisma = { $transaction: jest.fn().mockRejectedValue(new Error('Solde insuffisant')) };
    await expect(financialTransaction(prisma as never, jest.fn())).rejects.toThrow('Solde insuffisant');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('bounds conflict retries and requires a new user attempt afterwards', async () => {
    const prisma = { $transaction: jest.fn().mockRejectedValue({ code: 'P2034' }) };
    await expect(financialTransaction(prisma as never, jest.fn())).rejects.toThrow('Opération concurrente');
    expect(prisma.$transaction).toHaveBeenCalledTimes(3);
  });

  it('maps currencies to separate balances and rejects unsupported currencies and invalid amounts', () => {
    expect(balanceField('USD')).toBe('usdBalance');
    expect(balanceField('CDF')).toBe('balance');
    expect(() => balanceField('EUR')).toThrow();
    for (const amount of [0, -1, NaN, Infinity]) expect(() => positiveAmount(amount)).toThrow();
  });
});
