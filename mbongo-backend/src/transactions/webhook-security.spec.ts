import { TransactionsService } from './transactions.service';

describe('Provider settlement evidence (provider replaced by an isolated double)', () => {
  it('does not initiate a real deposit before provider settlement validation', async () => {
    const previousEnv = process.env.NODE_ENV;
    const previousFlag = process.env.CINETPAY_SETTLEMENT_VERIFIED;
    process.env.NODE_ENV = 'production'; delete process.env.CINETPAY_SETTLEMENT_VERIFIED;
    const provider = { initiateCheckout: jest.fn() };
    try {
      const service = new TransactionsService({} as never, {} as never, {} as never, {} as never, null as never, provider as never);
      await expect(service.createCinetpayDeposit('fictitious', { amount: 2500 })).rejects.toThrow('validation du règlement requise');
      expect(provider.initiateCheckout).not.toHaveBeenCalled();
    } finally {
      if (previousEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previousEnv;
      if (previousFlag === undefined) delete process.env.CINETPAY_SETTLEMENT_VERIFIED; else process.env.CINETPAY_SETTLEMENT_VERIFIED = previousFlag;
    }
  });
  it.each([
    { status: 'ACCEPTED' },
    { status: 'ACCEPTED', amount: 1, currency: 'CDF', transactionId: 'ref' },
    { status: 'ACCEPTED', amount: 2500, currency: 'USD', transactionId: 'ref' },
    { status: 'ACCEPTED', amount: 2500, currency: 'CDF', transactionId: 'other' },
  ])('never credits an incomplete or mismatched confirmation: %j', async confirmation => {
    const db = {
      transaction: { findFirst: jest.fn().mockResolvedValue({ id: 't', receiverId: 'user', amount: 2500, metadata: JSON.stringify({ currency: 'CDF', notifyToken: 'test-notification-token' }) }) },
      wallet: { findUnique: jest.fn() }, $transaction: jest.fn(),
    };
    const provider = { verifyPayment: jest.fn().mockResolvedValue(confirmation) };
    const service = new TransactionsService(db as never, {} as never, {} as never, {} as never, null as never, provider as never);
    await service.confirmCinetpayDeposit('ref', 'test-notification-token');
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.wallet.findUnique).not.toHaveBeenCalled();
  });

  it.each([undefined, 'other-token'])('does not even call the provider when authentication is missing or invalid', async storedToken => {
    const db = { transaction: { findFirst: jest.fn().mockResolvedValue({ receiverId: 'user', metadata: JSON.stringify({ currency: 'CDF', notifyToken: storedToken }) }) } };
    const provider = { verifyPayment: jest.fn() };
    const service = new TransactionsService(db as never, {} as never, {} as never, {} as never, null as never, provider as never);
    await service.confirmCinetpayDeposit('ref', 'test-notification-token');
    expect(provider.verifyPayment).not.toHaveBeenCalled();
  });
});
