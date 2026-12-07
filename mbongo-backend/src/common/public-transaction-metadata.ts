/** Remove provider credentials and browser secrets from every history surface. */
export function publicTransactionMetadata(
  value: Record<string, unknown>,
  type?: unknown,
): Record<string, unknown> {
  const result = { ...value };
  delete result.notifyToken;
  delete result.guestTokenHash;
  delete result.requestHash;
  if (type === 'PAYMENT_LINK_EXTERNAL') delete result.paymentUrl;
  return result;
}
