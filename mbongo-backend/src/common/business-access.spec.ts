import { ForbiddenException } from '@nestjs/common';
import { requireCashAgent } from './business-access';

describe('Agent account authorization (isolated database doubles)', () => {
  const make = () => ({
    businessApplication: { findFirst: jest.fn().mockResolvedValue({ id: 'approved-by-direction' }) },
    user: { findUnique: jest.fn().mockResolvedValue({ id: 'user-a', phone: '+243100', status: 'ACTIVE' }) },
    cashAgent: { findMany: jest.fn().mockResolvedValue([{ id: 'agent-a', status: 'ACTIVE' }]) },
  });

  it('uses the current database identity to identify the agent', async () => {
    const db = make();
    await expect(requireCashAgent(db as never, 'user-a')).resolves.toMatchObject({ id: 'agent-a' });
    expect(db.cashAgent.findMany).toHaveBeenCalledWith({ where: { phone: '+243100', status: 'ACTIVE' }, take: 2 });
  });

  it('rejects suspended users before querying agent data', async () => {
    const db = make();
    db.user.findUnique.mockResolvedValue({ id: 'user-a', phone: '+243100', status: 'SUSPENDED' });
    await expect(requireCashAgent(db as never, 'user-a')).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.cashAgent.findMany).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'no assignment', agents: [] },
    { name: 'suspended agent', agents: [{ id: 'agent-a', status: 'SUSPENDED' }] },
    { name: 'ambiguous assignment', agents: [{ id: 'agent-a', status: 'ACTIVE' }, { id: 'agent-b', status: 'ACTIVE' }] },
  ])('refuses $name', async ({ agents }) => {
    const db = make();
    db.cashAgent.findMany.mockResolvedValue(agents);
    await expect(requireCashAgent(db as never, 'user-a')).rejects.toBeInstanceOf(ForbiddenException);
  });
});
