import { BackofficeService } from './backoffice.service';

describe('cash settlement accounting stays immutable through generic status edits', () => {
  it.each([
    {
      type: 'WITHDRAWAL',
      metadata: JSON.stringify({ source: 'withdrawal_code' }),
    },
    {
      type: 'DEPOSIT_CINETPAY',
      metadata: JSON.stringify({ feeMode: 'ADDED_TO_DEPOSIT' }),
    },
    {
      type: 'DEPOSIT',
      metadata: JSON.stringify({
        feeMode: 'ADDED_TO_DEPOSIT',
        simulated: true,
      }),
    },
  ])('requires dedicated reconciliation for %j', async (movement) => {
    const db = {
      transaction: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'cash',
          status: 'SUCCESS',
          ledgerEntries: [],
          ...movement,
        }),
      },
      $transaction: jest.fn(),
    };
    const service = new BackofficeService(
      db as never,
      {} as never,
      {} as never,
      {} as never,
      undefined as never,
      undefined,
    );
    await expect(
      service.updateTransactionStatus(
        'cash',
        { status: 'REVERSED', reason: 'QA' },
        {} as never,
      ),
    ).rejects.toThrow('régularisation dédiée');
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
