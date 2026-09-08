import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export type ExchangeDirection = 'CDF_TO_USD' | 'USD_TO_CDF';

const DEFAULT_BUY_RATE = 2350;  // 1 USD coûte 2350 CDF pour l'utilisateur
const DEFAULT_SELL_RATE = 2250; // 1 USD rapporte 2250 CDF à l'utilisateur

@Injectable()
export class ExchangeService {
  constructor(private readonly prisma: PrismaService) {}

  async getRates() {
    const rate = await this.prisma.exchangeRate.findUnique({ where: { id: 'USD_CDF' } });
    return {
      baseCurrency: 'USD',
      quoteCurrency: 'CDF',
      buyRate: rate?.buyRate ?? DEFAULT_BUY_RATE,
      sellRate: rate?.sellRate ?? DEFAULT_SELL_RATE,
      description: 'Taux achat = CDF versés pour 1 USD. Taux vente = CDF reçus pour 1 USD.',
    };
  }

  async quote(userId: string, amount: number, direction: ExchangeDirection) {
    if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestException('Montant invalide');
    const rates = await this.getRates();

    let cdfAmount: number;
    let usdAmount: number;

    if (direction === 'CDF_TO_USD') {
      // Achète des USD avec des CDF — au taux d'achat (buyRate)
      cdfAmount = amount;
      usdAmount = parseFloat((cdfAmount / rates.buyRate).toFixed(4));
    } else {
      // Vend des USD pour obtenir des CDF — au taux de vente (sellRate)
      usdAmount = amount;
      cdfAmount = parseFloat((usdAmount * rates.sellRate).toFixed(2));
    }

    return { direction, cdfAmount, usdAmount, rate: direction === 'CDF_TO_USD' ? rates.buyRate : rates.sellRate };
  }

  async execute(userId: string, amount: number, direction: ExchangeDirection) {
    if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestException('Montant invalide');
    const rates = await this.getRates();

    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    if (!wallet) throw new BadRequestException('Portefeuille introuvable');

    if (direction === 'CDF_TO_USD') {
      const cdfCost = amount; // amount = CDF à dépenser
      const usdGain = parseFloat((cdfCost / rates.buyRate).toFixed(4));
      if (wallet.balance < cdfCost) throw new BadRequestException('Solde CDF insuffisant');

      const [updated, tx] = await this.prisma.$transaction([
        this.prisma.wallet.update({
          where: { userId },
          data: { balance: { decrement: cdfCost }, usdBalance: { increment: usdGain } },
        }),
        this.prisma.transaction.create({
          data: {
            type: 'EXCHANGE',
            status: 'SUCCESS',
            amount: cdfCost,
            fee: 0,
            currency: 'CDF',
            senderId: userId,
            receiverId: userId,
            metadata: JSON.stringify({ direction, cdfAmount: cdfCost, usdAmount: usdGain, rate: rates.buyRate }),
          },
        }),
      ]);

      return {
        success: true,
        direction,
        cdfSpent: cdfCost,
        usdReceived: usdGain,
        newCdfBalance: updated.balance,
        newUsdBalance: updated.usdBalance,
        transactionId: tx.id,
      };
    } else {
      // USD_TO_CDF
      const usdSold = amount; // amount = USD à vendre
      const cdfGain = parseFloat((usdSold * rates.sellRate).toFixed(2));
      if (wallet.usdBalance < usdSold) throw new BadRequestException('Solde USD insuffisant');

      const [updated, tx] = await this.prisma.$transaction([
        this.prisma.wallet.update({
          where: { userId },
          data: { usdBalance: { decrement: usdSold }, balance: { increment: cdfGain } },
        }),
        this.prisma.transaction.create({
          data: {
            type: 'EXCHANGE',
            status: 'SUCCESS',
            amount: cdfGain,
            fee: 0,
            currency: 'CDF',
            senderId: userId,
            receiverId: userId,
            metadata: JSON.stringify({ direction, usdAmount: usdSold, cdfAmount: cdfGain, rate: rates.sellRate }),
          },
        }),
      ]);

      return {
        success: true,
        direction,
        usdSold,
        cdfReceived: cdfGain,
        newCdfBalance: updated.balance,
        newUsdBalance: updated.usdBalance,
        transactionId: tx.id,
      };
    }
  }
}
