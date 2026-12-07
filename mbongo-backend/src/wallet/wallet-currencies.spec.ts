import { WalletService } from './wallet.service';

describe('Wallet CDF/USD API contract with isolated database', () => {
  it('does not expose guest checkout credentials in summary or nested ledger transactions', async () => {
    const transaction = { type: 'PAYMENT_LINK_EXTERNAL', metadata: JSON.stringify({ notifyToken: 'private-provider-token', guestTokenHash: 'private-browser-hash', requestHash: 'private-consent-hash', paymentUrl: 'https://provider.invalid/private', linkId: 'invoice', feeCollected: true }) };
    const db = { wallet: { findUnique: jest.fn().mockResolvedValue({ id: 'wallet', userId: 'fixture', balance: 1000, usdBalance: 0 }) }, transaction: { findMany: jest.fn().mockResolvedValue([transaction]) }, walletLedgerEntry: { findMany: jest.fn().mockResolvedValue([{transaction}]) } };
    const service = new WalletService(db as never);
    const summary = await service.getWalletSummary('fixture');
    const ledger = await service.getWalletLedger('fixture');
    for (const result of [summary, ledger]) {
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain('private-');
      expect(serialized).not.toContain('provider.invalid');
      expect(serialized).toContain('invoice');
      expect(serialized).toContain('feeCollected');
    }
  });
  it.each([[125000, 42.5], [0, 15], [8000, 0]])('returns actual pockets CDF=%s and USD=%s without conversion', async (balance, usdBalance) => {
    const db = { wallet: { findUnique: jest.fn().mockResolvedValue({ id: 'wallet', userId: 'fixture', balance, usdBalance }) }, transaction: { findMany: jest.fn().mockResolvedValue([]) }, walletLedgerEntry: { findMany: jest.fn().mockResolvedValue([]) } };
    await expect(new WalletService(db as never).getWalletSummary('fixture')).resolves.toMatchObject({ balance, usdBalance, currency: 'CDF', balances: [{ currency: 'CDF', balance }, { currency: 'USD', balance: usdBalance }] });
  });
  it('does not turn a missing USD field into a confirmed zero', async () => {
    const db = { wallet: { findUnique: jest.fn().mockResolvedValue({ id: 'wallet', userId: 'fixture', balance: 8000 }) }, transaction: { findMany: jest.fn().mockResolvedValue([]) }, walletLedgerEntry: { findMany: jest.fn().mockResolvedValue([]) } };
    const result = await new WalletService(db as never).getWalletSummary('fixture');
    expect(result.balances[1].balance).toBeNull();
  });
});
