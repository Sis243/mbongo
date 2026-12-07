import { TransactionsService } from './transactions.service';

describe('money request wallet history', () => {
  it('shows a debit for the payer and a credit for the requester, with the right counterparty', async () => {
    const row = { id: 'request', type: 'MONEY_REQUEST', senderId: 'requester', receiverId: 'payer', amount: 1.5, currency: 'USD', status: 'SUCCESS' };
    const db = {
      transaction: { findMany: jest.fn().mockResolvedValue([row]) },
      user: { findMany: jest.fn().mockResolvedValue([{ id: 'requester', name: 'Marie', phone: '111' }, { id: 'payer', name: 'Paul', phone: '222' }]) },
    };
    const service = new TransactionsService(db as never, {} as never, {} as never, {} as never, null as never, null as never);
    expect((await service.listForUser('payer'))[0]).toMatchObject({ isCredit: false, counterpartyName: 'Marie', counterpartyPhone: '111' });
    expect((await service.listForUser('requester'))[0]).toMatchObject({ isCredit: true, counterpartyName: 'Paul', counterpartyPhone: '222' });
  });
});
