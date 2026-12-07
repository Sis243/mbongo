import type { MoneyValue } from '../common/money';
import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export const EXCHANGE_RATES_KEY = 'exchange_cdf_usd_rates';
// FC per USD. Buy/sell always describe the customer's action.
export type ExchangeRates = {
  referenceRate: number;
  buyRate: number;
  sellRate: number;
};

export function validateExchangeRates(value: ExchangeRates): ExchangeRates {
  for (const rate of [value?.referenceRate, value?.buyRate, value?.sellRate]) {
    if (
      typeof rate !== 'number' ||
      !Number.isFinite(rate) ||
      rate <= 0 ||
      Math.abs(rate * 100 - Math.round(rate * 100)) > 1e-6
    )
      throw new BadRequestException(
        'Les taux doivent être positifs, avec deux décimales maximum.',
      );
  }
  if (value.buyRate < value.sellRate)
    throw new BadRequestException(
      'Le taux d’achat client doit être supérieur ou égal au taux de vente client.',
    );
  return {
    referenceRate: value.referenceRate,
    buyRate: value.buyRate,
    sellRate: value.sellRate,
  };
}

export async function readExchangeRates(
  prisma: Pick<PrismaService, 'appSetting'>,
): Promise<ExchangeRates> {
  const row = await prisma.appSetting.findUnique({
    where: { key: EXCHANGE_RATES_KEY },
  });
  if (!row)
    throw new BadRequestException(
      'Configurez les taux de change dans le back-office avant toute conversion.',
    );
  try {
    return validateExchangeRates(JSON.parse(row.value ?? 'null'));
  } catch {
    throw new BadRequestException(
      'Configuration des taux de change indisponible.',
    );
  }
}

export function referenceCurrency<
  T extends { id: string; rate: MoneyValue; rateLabel: string },
>(currency: T, rates: ExchangeRates): Omit<T, 'rate'> & { rate: number } {
  if (currency.id === 'CDF')
    return {
      ...currency,
      rate: rates.referenceRate,
      rateLabel: `1 USD = ${rates.referenceRate} CDF`,
    };
  if (currency.id === 'USD')
    return { ...currency, rate: 1, rateLabel: '1 USD = 1 USD' };
  return { ...currency, rate: Number(currency.rate) };
}
