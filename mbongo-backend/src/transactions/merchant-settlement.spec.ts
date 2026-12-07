import { MerchantSettlementService } from './merchant-settlement.service';

describe('merchant payment input safeguards', () => {
  it.each(['Carte', 'NFC', 'Liquide', 'Visage', 'Main'])(
    'rejects unsupported %s before opening a transaction',
    async (method) => {
      const db = { $transaction: jest.fn() };
      await expect(
        new MerchantSettlementService(db as never).pay({
          userId: 'client',
          merchantId: 'merchant',
          method,
          amount: 5000,
          expectedFee: 0,
          idempotencyKey: 'payment-1',
        }),
      ).rejects.toThrow('Seul le paiement');
      expect(db.$transaction).not.toHaveBeenCalled();
    },
  );
  it.each([0, -1, 0.001, Infinity, NaN])(
    'rejects invalid amount %s before any movement',
    async (amount) => {
      const db = { $transaction: jest.fn() };
      await expect(
        new MerchantSettlementService(db as never).pay({
          userId: 'client',
          merchantId: 'merchant',
          method: 'WALLET',
          amount,
          expectedFee: 0,
          idempotencyKey: 'payment-1',
        }),
      ).rejects.toThrow('Montant invalide');
      expect(db.$transaction).not.toHaveBeenCalled();
    },
  );
  it('requires a key and the confirmed fee', async () => {
    const db = { $transaction: jest.fn() };
    await expect(
      new MerchantSettlementService(db as never).pay({
        userId: 'client',
        merchantId: 'merchant',
        method: 'WALLET',
        amount: 5,
        expectedFee: 0,
        idempotencyKey: '',
      }),
    ).rejects.toThrow('Clé et frais');
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
