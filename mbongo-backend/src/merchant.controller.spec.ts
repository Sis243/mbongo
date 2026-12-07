import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { MerchantController } from './merchant.controller';

describe('Merchant ownership boundaries (isolated database doubles)', () => {
  const caller = { userId: 'owner-a', phone: 'untrusted-token-phone' };
  const make = () => {
    const db = {
    businessApplication: { findFirst: jest.fn().mockResolvedValue({ id: 'approved-by-direction' }) },
      user: { findUnique: jest.fn().mockResolvedValue({ id: 'owner-a', phone: '+243100', status: 'ACTIVE' }), update: jest.fn() },
      merchant: { findMany: jest.fn().mockResolvedValue([{ id: 'merchant-a', status: 'ACTIVE' }]) },
      merchantReceipt: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null), groupBy: jest.fn().mockResolvedValue([]) },
      merchantTerminal: { findMany: jest.fn().mockResolvedValue([]) },
      merchantRole: { findMany: jest.fn().mockResolvedValue([]) },
    };
    return { db, controller: new MerchantController(db as never) };
  };

  it('scopes receipts, terminals and staff to the persisted owner phone', async () => {
    const { db, controller } = make();
    await controller.listReceipts(caller);
    await controller.listTerminals(caller);
    await controller.listRoles(caller);
    expect(db.merchant.findMany).toHaveBeenCalledWith({ where: { phone: '+243100' }, take: 2 });
    for (const delegate of [db.merchantReceipt, db.merchantTerminal, db.merchantRole]) {
      expect(delegate.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { merchantId: 'merchant-a' } }));
    }
  });

  it('returns no foreign receipt, using the same response as a missing receipt', async () => {
    const { db, controller } = make();
    await expect(controller.getReceipt('receipt-of-b', caller)).rejects.toBeInstanceOf(NotFoundException);
    expect(db.merchantReceipt.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'receipt-of-b', merchantId: 'merchant-a' } }));
  });

  it.each(['SUSPENDED', 'BLOCKED'])('rejects a currently %s user even with a valid JWT', async status => {
    const { db, controller } = make();
    db.user.findUnique.mockResolvedValue({ id: 'owner-a', phone: '+243100', status });
    await expect(controller.listReceipts(caller)).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.merchantReceipt.findMany).not.toHaveBeenCalled();
  });

  it.each([[], [{ id: 'a', status: 'SUSPENDED' }], [{ id: 'a', status: 'ACTIVE' }, { id: 'b', status: 'ACTIVE' }]])('denies missing, suspended or ambiguous merchant assignments: %j', async (...rows) => {
    const { db, controller } = make();
    db.merchant.findMany.mockResolvedValue(rows as never);
    await expect(controller.regenerateApiKey(caller)).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('keeps successful daily receipts separated by currency', async () => {
    const { db, controller } = make();
    db.merchantReceipt.groupBy.mockResolvedValue([
      { currency: 'CDF', _sum: { amount: 5000 }, _count: 2 },
      { currency: 'USD', _sum: { amount: 10 }, _count: 1 },
    ] as never);
    const result = await controller.getMyMerchant(caller);
    expect(result).toMatchObject({ dailyVolume: 5000, dailyCurrency: 'CDF', dailyCount: 3, dailyVolumes: [
      { currency: 'CDF', amount: 5000, count: 2 }, { currency: 'USD', amount: 10, count: 1 },
    ] });
    expect(db.merchantReceipt.groupBy).toHaveBeenCalledWith(expect.objectContaining({ by: ['currency'], where: expect.objectContaining({ merchantId: 'merchant-a', status: 'SUCCESS' }) }));
  });
});
