import { decimal } from '../common/money';
import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { balanceField, financialTransaction, positiveAmount } from '../common/financial-transaction';
import { readExchangeRates } from './exchange-rates';

export type ExchangeDirection = 'CDF_TO_USD' | 'USD_TO_CDF';

@Injectable()
export class ExchangeService {
  constructor(private readonly prisma: PrismaService) {}

  async getRates() {
    const currencies = await this.prisma.currency.findMany({ where: { id: { in: ['CDF', 'USD'] }, isEnabled: true } });
    const cdf = currencies.find(c => c.id === 'CDF');
    const usd = currencies.find(c => c.id === 'USD');
    if (!cdf || !usd || !decimal(cdf.rate).isFinite() || !decimal(usd.rate).isFinite() || decimal(cdf.rate).lessThanOrEqualTo(0) || decimal(usd.rate).lessThanOrEqualTo(0)) {
      throw new BadRequestException('Taux de change indisponible');
    }
    const rates = await readExchangeRates(this.prisma);
    return { baseCurrency: 'USD', quoteCurrency: 'CDF', ...rates,
      description: 'FC pour 1 USD : achat et vente du point de vue du client. Le taux de référence est indicatif.' };
  }

  async quote(_userId: string, amount: number, direction: ExchangeDirection) {
    positiveAmount(amount);
    if (!['CDF_TO_USD', 'USD_TO_CDF'].includes(direction)) throw new BadRequestException('Sens de change invalide');
    const rates = await this.getRates();
    // Never round a received amount upwards: repeated tiny conversions must
    // not create value through cent rounding.
    const floorCents = (value: import('@prisma/client').Prisma.Decimal) => value.toDecimalPlaces(2, 3).toNumber();
    const cdfAmount = direction === 'CDF_TO_USD' ? amount : floorCents(decimal(amount).times(rates.sellRate));
    const usdAmount = direction === 'CDF_TO_USD' ? floorCents(decimal(amount).div(rates.buyRate)) : amount;
    if (!Number.isFinite(cdfAmount) || !Number.isFinite(usdAmount)) throw new BadRequestException('Montant trop élevé pour cette conversion');
    if (cdfAmount <= 0 || usdAmount <= 0) throw new BadRequestException('Montant trop faible pour cette conversion');
    return { direction, cdfAmount, usdAmount, rate: direction === 'CDF_TO_USD' ? rates.buyRate : rates.sellRate };
  }

  async execute(userId: string, amount: number, direction: ExchangeDirection, idempotencyKey?: string, expectedRate?: number) {
    const quote = await this.quote(userId, amount, direction);
    const kyc = await this.prisma.kycSubmission.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } });
    if (kyc?.status !== 'APPROVED') throw new BadRequestException('Verification KYC validee obligatoire pour cette operation');
    const sourceCurrency = direction === 'CDF_TO_USD' ? 'CDF' : 'USD';
    const targetCurrency = sourceCurrency === 'CDF' ? 'USD' : 'CDF';
    const debitField = balanceField(sourceCurrency);
    const creditField = balanceField(targetCurrency);
    const credited = direction === 'CDF_TO_USD' ? quote.usdAmount : quote.cdfAmount;
    const key = idempotencyKey?.trim() ? `exchange:${userId}:${idempotencyKey.trim()}` : undefined;
    return financialTransaction(this.prisma, async tx => {
      if (key) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
        const existing = await tx.transaction.findUnique({ where: { idempotencyKey: key } });
        if (existing) {
          const previous = JSON.parse(existing.metadata ?? '{}');
          if (previous.direction !== direction || previous.sourceAmount !== amount) throw new BadRequestException('Clé déjà utilisée pour une autre conversion');
          return previous.result;
        }
      }
      if (expectedRate !== undefined && (!Number.isFinite(expectedRate) || Math.abs(expectedRate - quote.rate) > 1e-9)) {
        throw new BadRequestException('Le taux a changé. Vérifiez le nouveau devis avant de confirmer.');
      }
      const wallet = await tx.wallet.findUnique({ where: { userId } });
      if (!wallet) throw new BadRequestException('Portefeuille introuvable');
      const debit = await tx.wallet.updateMany({ where: { userId, [debitField]: { gte: amount } },
        data: { [debitField]: { decrement: amount }, [creditField]: { increment: credited } } });
      if (debit.count !== 1) throw new BadRequestException(`Solde ${sourceCurrency} insuffisant`);
      const updated = await tx.wallet.findUniqueOrThrow({ where: { userId } });
      const transaction = await tx.transaction.create({ data: { type: 'EXCHANGE', status: 'SUCCESS', amount, currency: sourceCurrency,
        senderId: userId, receiverId: userId, idempotencyKey: key, metadata: JSON.stringify(quote) } });
      const result = { success: true, ...quote, convertedAmount: credited, appliedRate: credited / amount,
        fromCurrency: sourceCurrency, toCurrency: targetCurrency, newCdfBalance: Number(updated.balance), newUsdBalance: Number(updated.usdBalance),
        ...(direction === 'CDF_TO_USD' ? { cdfSpent: amount, usdReceived: credited } : { usdSold: amount, cdfReceived: credited }),
        transactionId: transaction.id };
      await tx.transaction.update({ where: { id: transaction.id }, data: { metadata: JSON.stringify({ ...quote, sourceAmount: amount, result }) } });
      await tx.walletLedgerEntry.createMany({ data: [
        { walletId: wallet.id, transactionId: transaction.id, entryType: 'EXCHANGE', direction: 'DEBIT', amount,
          balanceBefore: wallet[debitField], balanceAfter: updated[debitField], description: `Change ${sourceCurrency} → ${targetCurrency}`, metadata: JSON.stringify({ currency: sourceCurrency }) },
        { walletId: wallet.id, transactionId: transaction.id, entryType: 'EXCHANGE', direction: 'CREDIT', amount: credited,
          balanceBefore: wallet[creditField], balanceAfter: updated[creditField], description: `Change ${sourceCurrency} → ${targetCurrency}`, metadata: JSON.stringify({ currency: targetCurrency }) },
      ] });
      return result;
    });
  }
}
