import { AnalyticsController } from './analytics.controller';
import { decimal } from '../common/money';

describe('spending analytics', () => {
  it('keeps USD cents in category, monthly and budget totals', async () => {
    const prisma = {
      transaction: { findMany: jest.fn().mockResolvedValue([0.1, 0.2].map(amount => ({ senderId: 'user', type: 'TRANSFER', amount: decimal(amount), createdAt: new Date(), currency: 'USD' }))) },
      monthlyBudget: { findMany: jest.fn().mockResolvedValue([{ id: 'budget', category: 'Transferts', limitAmount: decimal(0.6) }]) },
    };
    const result = await new AnalyticsController(prisma as never).getSpending({ userId: 'user', phone: '' }, '1', 'USD');
    expect(result.totalSpent).toBe(0.3);
    expect(result.categories[0]).toMatchObject({ amount: 0.3, budget: 0.6, budgetPercent: 50 });
    expect(result.monthly[0].amount).toBe(0.3);
  });
  it('separates currencies and recognizes withdrawals and international transfers', async () => {
    const prisma = {
      transaction: { findMany: jest.fn().mockResolvedValue([
        { senderId: 'user', type: 'WITHDRAW:CASH', amount: 100, createdAt: new Date('2026-11-05'), currency: 'CDF' },
        { senderId: 'user', type: 'INTERNATIONAL_TRANSFER', amount: 200, createdAt: new Date('2026-11-05'), currency: 'CDF' },
      ]) },
      monthlyBudget: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const controller = new AnalyticsController(prisma as never);
    const result = await controller.getSpending({ userId: 'user', phone: '000' }, '3');
    expect(prisma.transaction.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ currency: 'CDF' }) }));
    expect(result.categories.map(c => c.name)).toEqual(['International', 'Retraits']);
    expect(result.totalSpent).toBe(300);
    await expect(controller.getSpending({ userId: 'user', phone: '000' }, 'invalid')).rejects.toThrow('Période invalide');
  });
});
