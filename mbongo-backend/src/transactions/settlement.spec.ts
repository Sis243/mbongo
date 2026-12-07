import { TransactionsService } from './transactions.service';

describe('CinetPay callback idempotency', () => {
  it('credits a pending deposit only once even when two verified callbacks arrive together', async () => {
    let claimed = false;
    const tx = {
      transaction: { updateMany: jest.fn(async () => { if (claimed) return { count: 0 }; claimed = true; return { count: 1 }; }), update: jest.fn() },
      wallet: { update: jest.fn().mockResolvedValue({ id: 'wallet', balance: 2500, usdBalance: 0 }) },
      walletLedgerEntry: { create: jest.fn() },
    };
    const prisma = {
      transaction: { findFirst: jest.fn().mockResolvedValue({ id: 'deposit', receiverId: 'user', amount: 2500, metadata: JSON.stringify({ currency: 'CDF', notifyToken: 'local-token' }) }) },
      wallet: { findUnique: jest.fn().mockResolvedValue({ id: 'wallet', balance: 0, usdBalance: 0 }) },
      user: { findUnique: jest.fn().mockResolvedValue({ fcmToken: 'device-test' }) },
      $transaction: jest.fn(work => work(tx)),
    };
    const inbox = { push: jest.fn().mockResolvedValue({}) };
    const provider = { verifyPayment: jest.fn().mockResolvedValue({ status: 'ACCEPTED', amount: 2500, currency: 'CDF', transactionId: 'reference' }) };
    let accept!: (result: { sent: number; failed: number }) => void;
    let started!: () => void;
    const sending = new Promise<void>(resolve => { started = resolve; });
    const fcm = { send: jest.fn(() => { started(); return new Promise(resolve => { accept = resolve; }); }) };
    const service = new TransactionsService(prisma as never, fcm as never, inbox as never, {} as never, null as never, provider as never);
    let finished = false;
    const callbacks = Promise.all([service.confirmCinetpayDeposit('reference', 'local-token'), service.confirmCinetpayDeposit('reference', 'local-token')])
      .then(() => { finished = true; });
    await sending;
    expect(tx.wallet.update).toHaveBeenCalledTimes(1);
    expect(finished).toBe(false);
    expect(fcm.send).toHaveBeenCalledWith(expect.objectContaining({ token: 'device-test', data: { type: 'DEPOSIT_SUCCESS', txId: 'deposit' } }));
    accept({ sent: 1, failed: 0 });
    await callbacks;
    expect(fcm.send).toHaveBeenCalledTimes(1);
    expect(tx.wallet.update).toHaveBeenCalledTimes(1);
    expect(tx.walletLedgerEntry.create).toHaveBeenCalledTimes(1);
    expect(inbox.push).toHaveBeenCalledTimes(1);
  });
});

describe('withdrawal code authorization', () => {
  it('never debits a wallet when the caller is not an active cash agent', async () => {
    const prisma = { businessApplication: { findFirst: jest.fn().mockResolvedValue({ id: 'approved' }) }, user: { findUnique: jest.fn().mockResolvedValue({ phone: '+243000000000', status: 'ACTIVE' }) }, cashAgent: { findMany: jest.fn().mockResolvedValue([]) }, $transaction: jest.fn() };
    const service = new TransactionsService(prisma as never, {} as never, {} as never, {} as never, null as never, null as never);
    await expect(service.redeemWithdrawalCode({ code: '123456', agentPhone: 'spoofed' }, 'caller')).rejects.toThrow('Compte agent actif');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
