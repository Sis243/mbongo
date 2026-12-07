import { TontineService } from './tontine.service';
import { decimal } from '../common/money';

function fixture() {
  const tontine = { id: 'tontine', createdBy: 'owner', name: 'Équipe', status: 'ACTIVE', currency: 'USD', amount: 10,
    members: [{ userId: 'owner' }], rounds: [{ id: 'round', roundNumber: 1, collectedAmount: 0, targetAmount: 20 }] };
  const tx = {
    tontine: { findUnique: jest.fn().mockImplementation(async () => ({ ...tontine })), update: jest.fn().mockImplementation(async ({ data }) => { tontine.status = data.status; return tontine; }) },
    tontineRound: { count: jest.fn().mockResolvedValue(0), updateMany: jest.fn(), update: jest.fn(), findFirst: jest.fn().mockResolvedValue(null) },
    tontineContribution: { findMany: jest.fn().mockResolvedValue([{ roundId: 'round', userId: 'owner', amount: 10 }]), findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn() },
    transaction: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 'movement' }) },
    tontineMember: { update: jest.fn() },
    wallet: { findUnique: jest.fn().mockResolvedValue({ id: 'wallet', usdBalance: 30, balance: 0 }), update: jest.fn().mockResolvedValue({ id: 'wallet', usdBalance: 40, balance: 0 }), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    walletLedgerEntry: { create: jest.fn() },
  };
  const prisma = { $transaction: jest.fn(work => work(tx)) };
  return { tontine, tx, service: new TontineService(prisma as never) };
}

describe('tontine settlement and refunds', () => {
  it('refunds contributions only once when cancelling before the first distribution', async () => {
    const { service, tx } = fixture();
    await service.cancel('tontine', 'owner'); await service.cancel('tontine', 'owner');
    expect(tx.wallet.update).toHaveBeenCalledTimes(1);
    expect(tx.wallet.update).toHaveBeenCalledWith({ where: { userId: 'owner' }, data: { usdBalance: { increment: 10 } } });
    expect(tx.walletLedgerEntry.create).toHaveBeenCalledTimes(1);
  });

  it('prohibits unilateral cancellation after a beneficiary has already received a pot', async () => {
    const { service, tx } = fixture(); tx.tontineRound.count.mockResolvedValue(1);
    await expect(service.cancel('tontine', 'owner')).rejects.toThrow('Annulation impossible');
    expect(tx.wallet.update).not.toHaveBeenCalled();
    expect(tx.tontine.update).not.toHaveBeenCalled();
  });

  it('rejects cancellation by another member', async () => {
    const { service, tx } = fixture();
    await expect(service.cancel('tontine', 'other')).rejects.toThrow('Seul le créateur');
    expect(tx.wallet.update).not.toHaveBeenCalled();
  });

  it('uses conditional USD debits and does not record contributions on insufficient balance', async () => {
    const { service, tx } = fixture(); tx.wallet.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.contribute('tontine', 'owner')).rejects.toThrow('Solde insuffisant');
    expect(tx.wallet.updateMany).toHaveBeenCalledWith({ where: { userId: 'owner', usdBalance: { gte: decimal(10) } }, data: { usdBalance: { decrement: decimal(10) } } });
    expect(tx.tontineContribution.upsert).not.toHaveBeenCalled();
  });

  it('cannot finish a round without a beneficiary wallet', async () => {
    const { service, tx, tontine } = fixture(); tontine.rounds[0].collectedAmount = 10;
    tx.wallet.findUnique.mockResolvedValueOnce({ id: 'wallet', usdBalance: 30, balance: 0 }).mockResolvedValueOnce(null as never);
    await expect(service.contribute('tontine', 'owner')).rejects.toThrow('Portefeuille bénéficiaire introuvable');
    expect(tx.tontine.update).not.toHaveBeenCalled();
  });

  it('accumulates a partial contribution without distributing the pot', async () => {
    const { service, tx } = fixture();
    tx.tontineContribution.findUnique.mockResolvedValue({ amount: decimal(3) } as never);
    const result = await service.contribute('tontine', 'owner', 'round', 2.5, 'partial-request-0001');
    expect(String(result.paid)).toBe('2.5');
    expect('remaining' in result && String(result.remaining)).toBe('4.5');
    expect(result.roundComplete).toBe(false);
    expect(tx.wallet.update).not.toHaveBeenCalled();
    expect(tx.tontineContribution.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { amount: { increment: decimal(2.5) }, paidAt: expect.any(Date) } }));
  });

  it.each([0, -1, 1.001, Number.NaN])('rejects invalid partial amount %s before any debit', async amount => {
    const { service, tx } = fixture();
    await expect(service.contribute('tontine', 'owner', 'round', amount, 'partial-request-0001')).rejects.toThrow('Montant invalide');
    expect(tx.wallet.updateMany).not.toHaveBeenCalled();
  });

  it('rejects overpayment and missing operation keys', async () => {
    const { service, tx } = fixture();
    tx.tontineContribution.findUnique.mockResolvedValue({ amount: decimal(8) } as never);
    await expect(service.contribute('tontine', 'owner', 'round', 3, 'partial-request-0001')).rejects.toThrow('dépasse');
    await expect(service.contribute('tontine', 'owner', 'round', 1)).rejects.toThrow('clé');
    expect(tx.wallet.updateMany).not.toHaveBeenCalled();
  });

  it('replays a confirmed contribution even after the tour has advanced', async () => {
    const { service, tx, tontine } = fixture(); tontine.status = 'COMPLETED';
    tx.transaction.findUnique.mockResolvedValue({ type: 'TONTINE_CONTRIBUTION', senderId: 'owner', amount: decimal(5), metadata: JSON.stringify({ tontineId: 'tontine', roundId: 'round', roundComplete: true }) } as never);
    await expect(service.contribute('tontine', 'owner', 'round', 5, 'partial-request-0001')).resolves.toMatchObject({ ok: true, replayed: true });
    await expect(service.contribute('tontine', 'owner', 'round', 6, 'partial-request-0001')).rejects.toThrow('autre cotisation');
    expect(tx.wallet.updateMany).not.toHaveBeenCalled();
  });

  it('allows only the creator to reorder each member once before starting', async () => {
    const { service, tx, tontine } = fixture(); tontine.status = 'PENDING';
    await expect(service.setOrder('tontine', 'other', ['owner'])).rejects.toThrow('créateur');
    await expect(service.setOrder('tontine', 'owner', ['unknown'])).rejects.toThrow('chaque membre');
    await expect(service.setOrder('tontine', 'owner', ['owner', 'owner'])).rejects.toThrow('chaque membre');
    await expect(service.setOrder('tontine', 'owner', ['owner'])).resolves.toEqual({ ok: true });
    expect(tx.tontineMember.update).toHaveBeenCalledTimes(1);
    tontine.status = 'ACTIVE';
    await expect(service.setOrder('tontine', 'owner', ['owner'])).rejects.toThrow('figé');
  });
});
