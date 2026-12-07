import { Prisma } from '@prisma/client';

export const walletCurrencies = ['CDF', 'USD'] as const;
export type WalletCurrency = (typeof walletCurrencies)[number];

export function knownAmount(value: unknown): number | null {
  if (Prisma.Decimal.isDecimal(value))
    return value.isFinite() ? value.toNumber() : null;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function sumKnownAmounts(values: unknown[]): number | null {
  if (values.some((value) => knownAmount(value) === null)) return null;
  return values
    .reduce<Prisma.Decimal>(
      (sum, value) =>
        sum.plus(Prisma.Decimal.isDecimal(value) ? value : (value as number)),
      new Prisma.Decimal(0),
    )
    .toDecimalPlaces(2)
    .toNumber();
}

function object(value: unknown): Record<string, unknown> {
  try {
    const parsed: unknown =
      typeof value === 'string' ? JSON.parse(value) : value;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function ledgerDenomination(entry: {
  entryType?: string;
  metadata?: unknown;
  transaction?: { currency?: string; metadata?: unknown } | null;
}) {
  const metadata = object(entry.metadata);
  const transactionMetadata = object(entry.transaction?.metadata);
  // The previous admin credit explicitly converted USD to CDF and recorded the
  // CDF movement in the ledger. Describe it; never rewrite historical amounts.
  if (
    entry.entryType === 'ADMIN_CREDIT' &&
    entry.transaction?.currency === 'USD' &&
    knownAmount(transactionMetadata.amountCDF) !== null
  ) {
    return {
      currency: 'CDF' as string | null,
      currencySource: 'legacy_conversion',
      currencyWarning:
        'Crédit historique converti en CDF ; transaction d’origine en USD.',
    };
  }
  if (walletCurrencies.includes(metadata.currency as WalletCurrency))
    return {
      currency: String(metadata.currency),
      currencySource: 'metadata',
      currencyWarning: null,
    };
  if (
    entry.entryType !== 'EXCHANGE' &&
    walletCurrencies.includes(entry.transaction?.currency as WalletCurrency)
  ) {
    return {
      currency: entry.transaction!.currency!,
      currencySource: 'transaction',
      currencyWarning: null,
    };
  }
  return {
    currency: null,
    currencySource: 'unknown',
    currencyWarning: 'Devise du mouvement non déterminée.',
  };
}
