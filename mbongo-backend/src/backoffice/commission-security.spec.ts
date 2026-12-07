import { BackofficeService } from './backoffice.service';

describe('Commission settlement claim (isolated database double)', () => {
  it('records one payout when two callers read the same commission balance', async () => {
    let claimed = false;
    const tx = {
      cashAgent: {
        findUnique: jest.fn().mockResolvedValue({ id: 'agent', commissionBalance: 1500 }),
        updateMany: jest.fn(async () => { if (claimed) return { count: 0 }; claimed = true; return { count: 1 }; }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'agent', commissionBalance: 0 }),
      },
      cashAgentCommissionPayout: { create: jest.fn().mockResolvedValue({ id: 'payout' }) },
      auditLog: { create: jest.fn() },
    };
    const db = { $transaction: jest.fn(async work => work(tx)) };
    const service = new BackofficeService(db as never, {} as never, {} as never, {} as never, undefined as never, undefined as never);
    const admin = { sub: 'admin', phone: '+243100', roles: [], permissions: [], type: 'admin' } as const;
    const results = await Promise.allSettled([
      service.settleCashAgentCommission('agent', {}, admin as never),
      service.settleCashAgentCommission('agent', {}, admin as never),
    ]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(tx.cashAgentCommissionPayout.create).toHaveBeenCalledTimes(1);
    expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
    expect(db.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'Serializable' });
  });
});
