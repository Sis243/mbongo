import { publicTransactionMetadata } from './public-transaction-metadata';

it('keeps financial history while hiding external payment credentials without mutating stored metadata', () => {
  const stored = {
    notifyToken: 'secret',
    guestTokenHash: 'hash',
    requestHash: 'request',
    paymentUrl: 'https://provider.invalid/private',
    linkId: 'invoice',
    feeCollected: true,
  };
  expect(publicTransactionMetadata(stored, 'PAYMENT_LINK_EXTERNAL')).toEqual({
    linkId: 'invoice',
    feeCollected: true,
  });
  expect(stored.notifyToken).toBe('secret');
  expect(publicTransactionMetadata(stored, 'DEPOSIT').paymentUrl).toBe(
    stored.paymentUrl,
  );
});
