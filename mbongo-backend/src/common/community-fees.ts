import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { decimal } from './money';
import { readExchangeRates } from '../exchange/exchange-rates';

export type CommunityFeePolicy = {
  percentFee: Prisma.Decimal;
  fixedFee: Prisma.Decimal;
};

export async function communityFeePolicy(
  db: Prisma.TransactionClient,
  id: 'tontine' | 'money-request',
  currency: string,
): Promise<CommunityFeePolicy> {
  if (!['CDF', 'USD'].includes(currency))
    throw new BadRequestException('Devise non prise en charge');
  const rule = await db.transactionFee.findUnique({ where: { id } });
  if (rule && (!rule.isActive || rule.currency !== 'CDF'))
    throw new BadRequestException('Service désactivé ou tarification invalide');
  const percentFee = decimal(rule?.percentFee ?? (id === 'tontine' ? 0.5 : 1));
  let fixedFee = decimal(rule?.fixedFee ?? 0);
  if (
    percentFee.isNegative() ||
    percentFee.greaterThanOrEqualTo(100) ||
    !percentFee.isFinite() ||
    fixedFee.isNegative() ||
    !fixedFee.isFinite()
  )
    throw new BadRequestException('Tarification communautaire invalide');
  if (currency === 'USD' && fixedFee.greaterThan(0))
    fixedFee = fixedFee.div((await readExchangeRates(db)).referenceRate);
  return {
    percentFee,
    fixedFee: fixedFee.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
  };
}

export function communityFee(
  amount: Prisma.Decimal.Value,
  policy: CommunityFeePolicy,
) {
  return decimal(amount)
    .times(policy.percentFee)
    .div(100)
    .plus(policy.fixedFee)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export function confirmCommunityFee(
  policy: CommunityFeePolicy,
  accepted?: { acceptedFeePercent?: number; acceptedFixedFee?: number },
) {
  // Old free groups remain usable by older clients. A paid policy always
  // requires explicit confirmation of the policy shown by the server.
  if (
    policy.percentFee.isZero() &&
    policy.fixedFee.isZero() &&
    accepted?.acceptedFeePercent === undefined &&
    accepted?.acceptedFixedFee === undefined
  )
    return;
  if (
    !Number.isFinite(accepted?.acceptedFeePercent) ||
    !Number.isFinite(accepted?.acceptedFixedFee) ||
    !policy.percentFee.equals(accepted!.acceptedFeePercent!) ||
    !policy.fixedFee.equals(accepted!.acceptedFixedFee!)
  )
    throw new BadRequestException(
      'Confirmez les frais affichés. La tarification a peut-être changé ; actualisez le devis.',
    );
}
