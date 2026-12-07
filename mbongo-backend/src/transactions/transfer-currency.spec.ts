import { TransactionsService } from './transactions.service';

describe('USD transfer settlement', () => {
  it('moves actual USD pockets and charges the converted fee in USD', async () => {
    const sender = { id: 'sender-wallet', balance: 0, usdBalance: 50 };
    const receiver = { id: 'receiver-wallet', balance: 0, usdBalance: 0 };
    const tx = {
      wallet: {
        findUnique: jest.fn().mockResolvedValueOnce(sender).mockResolvedValueOnce({ ...sender, usdBalance: 39.9 }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({ ...receiver, usdBalance: 10 }),
      },
      transaction: { create: jest.fn().mockResolvedValue({ id: 'transfer', amount: 10, fee: 0.1, currency: 'USD' }) },
      walletLedgerEntry: { createMany: jest.fn() },
    };
    const prisma = {
      // 225 FC = 0.10 USD at the reference rate, independently of buy/sell.
      appSetting: { findUnique: jest.fn().mockResolvedValue({ value: JSON.stringify({ referenceRate: 2250, buyRate: 2300, sellRate: 2250 }) }) },
      transactionFee: { findUnique: jest.fn().mockResolvedValue({ maxAmount: 15000000, fixedFee: 225, percentFee: 0 }) },
      currency: { findUnique: jest.fn().mockResolvedValue({ id: 'CDF', rate: 2500, isEnabled: true }) },
      kycSubmission: { findFirst: jest.fn().mockResolvedValue({ status: 'APPROVED' }) },
      wallet: { findUnique: jest.fn().mockResolvedValueOnce(sender).mockResolvedValueOnce(receiver) },
      user: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn(work => work(tx)),
    };
    const service = new TransactionsService(prisma as never, {} as never, { push: jest.fn().mockResolvedValue({}) } as never, {} as never, null as never, null as never);
    await service.createTransfer({ senderId: 'sender', receiverId: 'receiver', amount: 10, currency: 'USD' });
    expect(tx.wallet.updateMany).toHaveBeenCalledWith({ where: { id: 'sender-wallet', usdBalance: { gte: 10.1 } }, data: { usdBalance: { decrement: 10.1 } } });
    expect(tx.wallet.update).toHaveBeenCalledWith({ where: { id: 'receiver-wallet' }, data: { usdBalance: { increment: 10 } } });
  });
});
