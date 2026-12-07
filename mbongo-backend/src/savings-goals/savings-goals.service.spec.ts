import { SavingsGoalsService } from './savings-goals.service';

function fixture() {
  const goal = { id: 'goal', userId: 'owner', name: 'Projet', currency: 'USD', status: 'ACTIVE', savedAmount: 10, targetAmount: 100 };
  const tx = {
    savingsGoal: { findFirst: jest.fn().mockImplementation(async () => ({ ...goal })), updateMany: jest.fn().mockResolvedValue({ count: 1 }), update: jest.fn().mockImplementation(async ({ data }) => { if (data.status) goal.status = data.status; return goal; }), findUniqueOrThrow: jest.fn().mockResolvedValue(goal) },
    wallet: { findUnique: jest.fn().mockResolvedValue({ id: 'wallet', balance: 0, usdBalance: 30 }), updateMany: jest.fn().mockResolvedValue({ count: 1 }), update: jest.fn().mockResolvedValue({ id: 'wallet', balance: 0, usdBalance: 40 }) },
    walletLedgerEntry: { create: jest.fn() },
  };
  const prisma = { $transaction: jest.fn(work => work(tx)) };
  return { goal, tx, service: new SavingsGoalsService(prisma as never) };
}

describe('savings money movements', () => {
  it('debits the USD pocket for a USD goal and records the currency', async () => {
    const { service, tx } = fixture();
    await service.deposit('owner', 'goal', { amount: 5 });
    expect(tx.wallet.updateMany).toHaveBeenCalledWith({ where: { userId: 'owner', usdBalance: { gte: 5 } }, data: { usdBalance: { decrement: 5 } } });
    expect(tx.walletLedgerEntry.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ metadata: JSON.stringify({ goalId: 'goal', currency: 'USD' }) }) }));
  });

  it('rejects a deposit when the conditional debit fails', async () => {
    const { service, tx } = fixture(); tx.wallet.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.deposit('owner', 'goal', { amount: 5 })).rejects.toThrow('Solde insuffisant');
    expect(tx.savingsGoal.update).not.toHaveBeenCalled();
  });

  it('does not credit the wallet when a concurrent savings withdrawal already consumed the funds', async () => {
    const { service, tx } = fixture(); tx.savingsGoal.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.withdraw('owner', 'goal', { amount: 10 })).rejects.toThrow('Solde épargne insuffisant');
    expect(tx.wallet.update).not.toHaveBeenCalled();
  });

  it('refunds a cancelled goal once, in its original currency', async () => {
    const { service, tx } = fixture();
    await service.cancel('owner', 'goal'); await service.cancel('owner', 'goal');
    expect(tx.wallet.update).toHaveBeenCalledTimes(1);
    expect(tx.wallet.update).toHaveBeenCalledWith({ where: { userId: 'owner' }, data: { usdBalance: { increment: 10 } } });
  });
});
