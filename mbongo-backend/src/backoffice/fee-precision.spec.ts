import { BackofficeService } from './backoffice.service';

describe('fee and rate precision at administrative writes', () => {
  it.each(['MONEY_REQUEST', 'TONTINE_PAYOUT'])(
    'requires a dedicated refund for %s',
    async (type) => {
      const db = {
        transaction: { findUnique: jest.fn().mockResolvedValue({ type }) },
        $transaction: jest.fn(),
      };
      const service = new BackofficeService(
        db as never,
        {} as never,
        {} as never,
        {} as never,
        undefined as never,
        undefined,
      );
      await expect(
        service.updateTransactionStatus(
          'qa',
          { status: 'REVERSED', reason: 'Motif de test QA' },
          {} as never,
        ),
      ).rejects.toThrow('remboursement dédié');
      expect(db.$transaction).not.toHaveBeenCalled();
    },
  );
  const setup = () => {
    const db = {
      transactionFee: {
        findUnique: jest.fn().mockResolvedValue({ id: 'transfer' }),
        update: jest.fn().mockResolvedValue({}),
      },
      currency: { update: jest.fn().mockResolvedValue({ id: 'EUR' }) },
    };
    return {
      db,
      service: new BackofficeService(
        db as never,
        {} as never,
        {} as never,
        {} as never,
        undefined as never,
        undefined,
      ),
    };
  };
  it.each([
    { fixedFee: 0.001 },
    { fixedFee: -1 },
    { dailyLimit: Infinity },
    { percentFee: 0.1234567 },
    { agentPercentCommission: -0.1 },
  ])(
    'rejects values that would be rounded or create negative fees: %j',
    async (body) => {
      const { db, service } = setup();
      await expect(service.updateFee('transfer', body)).rejects.toThrow();
      expect(db.transactionFee.update).not.toHaveBeenCalled();
    },
  );
  it('accepts zero fees, exact cents and six-place percentages without changing the submitted tariff', async () => {
    const { db, service } = setup();
    const body = {
      fixedFee: 0,
      maxAmount: 5000.25,
      percentFee: 0.123456,
      agentPercentCommission: 0.654321,
    };
    await service.updateFee('transfer', body);
    expect(db.transactionFee.update).toHaveBeenCalledWith({
      where: { id: 'transfer' },
      data: body,
    });
  });
  it('preserves an eight-place rate and rejects a ninth place before writing', async () => {
    const { db, service } = setup();
    await service.updateExchangeRate('EUR', 0.91234567);
    expect(db.currency.update).toHaveBeenCalledWith({
      where: { id: 'EUR' },
      data: { rate: 0.91234567 },
    });
    db.currency.update.mockClear();
    await expect(
      service.updateExchangeRate('EUR', 0.912345678),
    ).rejects.toThrow();
    await expect(
      service.updateCurrency('EUR', { rate: 0.912345678 }),
    ).rejects.toThrow();
    expect(db.currency.update).not.toHaveBeenCalled();
  });
});
