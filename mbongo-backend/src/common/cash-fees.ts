import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { decimal, exactAmount } from './money';
import { readExchangeRates } from '../exchange/exchange-rates';

export async function cashQuote(
  db: Prisma.TransactionClient,
  operation: 'add-money' | 'withdrawal',
  amount: number,
  currency = 'CDF',
  withAgent = false,
) {
  const principal = exactAmount(amount);
  if (!['CDF', 'USD'].includes(currency))
    throw new BadRequestException('Devise non prise en charge');
  const rule = await db.transactionFee.findUnique({ where: { id: operation } });
  if (rule && (!rule.isActive || rule.currency !== 'CDF'))
    throw new BadRequestException('Service désactivé ou tarification invalide');
  const referenceRate =
    currency === 'USD'
      ? decimal((await readExchangeRates(db)).referenceRate)
      : decimal(1);
  const amountCdf = principal.times(referenceRate);
  if (
    amountCdf.lessThan(rule?.minAmount ?? 0) ||
    amountCdf.greaterThan(rule?.maxAmount ?? 5_000_000)
  )
    throw new BadRequestException(
      'Montant hors des limites de cette opération',
    );
  if (
    operation === 'withdrawal' &&
    currency === 'CDF' &&
    principal.lessThan(500)
  )
    throw new BadRequestException('Montant minimum : 500,00 CDF');
  const fixed = decimal(rule?.fixedFee ?? 0);
  const percent = decimal(
    rule?.percentFee ?? (operation === 'add-money' ? 0.5 : 1),
  );
  const agentFixed = decimal(rule?.agentFixedCommission ?? 0);
  const agentPercent = decimal(
    rule?.agentPercentCommission ?? (operation === 'add-money' ? 0.25 : 0.5),
  );
  if (
    [fixed, percent, agentFixed, agentPercent].some(
      (value) => !value.isFinite() || value.isNegative(),
    )
  )
    throw new BadRequestException('Tarification invalide');
  const fee = fixed
    .div(referenceRate)
    .plus(principal.times(percent).div(100))
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const agentCommissionCdf = withAgent
    ? agentFixed
        .plus(amountCdf.times(agentPercent).div(100))
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
    : decimal(0);
  if (agentCommissionCdf.greaterThan(fee.times(referenceRate)))
    throw new BadRequestException(
      'La commission agent dépasse les frais prélevés. Corrigez la tarification.',
    );
  return {
    amount: principal,
    currency,
    fee,
    total: principal.plus(fee),
    referenceRate,
    agentCommissionCdf,
  };
}

export function confirmCashFee(fee: Prisma.Decimal, expectedFee?: number) {
  if (
    (!fee.isZero() || expectedFee !== undefined) &&
    (!Number.isFinite(expectedFee) || !fee.equals(expectedFee!))
  )
    throw new BadRequestException(
      'Confirmez les frais du devis avant de poursuivre. Le tarif a peut-être changé.',
    );
}

export function cashQuoteResponse(
  quote: Awaited<ReturnType<typeof cashQuote>>,
) {
  return {
    amount: quote.amount.toNumber(),
    currency: quote.currency,
    fee: quote.fee.toNumber(),
    total: quote.total.toNumber(),
    agentCommission: quote.agentCommissionCdf.toNumber(),
    agentCommissionCurrency: 'CDF',
  };
}
