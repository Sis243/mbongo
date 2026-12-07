import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { type Transaction } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CinetpayService } from '../cinetpay/cinetpay.service';
import { InboxService } from '../inbox/inbox.service';
import { cashQuote, confirmCashFee } from '../common/cash-fees';
import { financialTransaction } from '../common/financial-transaction';
import { decimal } from '../common/money';
import { CinetpayDepositDto } from './dto/cash-quote.dto';

export class CinetpayCheckout {
  constructor(
    private readonly db: PrismaService,
    private readonly provider: CinetpayService,
    private readonly inbox: InboxService,
  ) {}

  private response(transaction: Transaction) {
    const meta = JSON.parse(transaction.metadata ?? '{}') as Record<
      string,
      unknown
    >;
    return {
      id: transaction.id,
      status: transaction.status,
      amount: transaction.amount.toNumber(),
      fee: transaction.fee.toNumber(),
      currency: transaction.currency,
      total: transaction.amount.plus(transaction.fee).toNumber(),
      pendingConfirmation: transaction.status === 'PENDING',
      paymentUrl: typeof meta.paymentUrl === 'string' ? meta.paymentUrl : null,
    };
  }

  async start(userId: string, body: CinetpayDepositDto) {
    const currency = body.currency ?? 'CDF';
    const description = body.description?.trim() || 'Dépôt MBONGO';
    const key = body.idempotencyKey?.trim()
      ? `cinetpay:${userId}:${body.idempotencyKey.trim()}`
      : undefined;
    const user = await this.db.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== 'ACTIVE')
      throw new NotFoundException('Compte utilisateur actif introuvable');
    const result = await financialTransaction(
      this.db,
      async (tx) => {
        if (key) {
          const existing = await tx.transaction.findUnique({
            where: { idempotencyKey: key },
          });
          if (existing) {
            const metadata = JSON.parse(existing.metadata ?? '{}') as Record<
              string,
              unknown
            >;
            if (
              existing.type !== 'DEPOSIT_CINETPAY' ||
              existing.receiverId !== userId ||
              !existing.amount.equals(body.amount) ||
              existing.currency !== currency ||
              metadata.description !== description
            )
              throw new BadRequestException(
                'Cette clé correspond à un autre dépôt',
              );
            confirmCashFee(existing.fee, body.expectedFee);
            return { transaction: existing, replayed: true };
          }
        }
        const quote = await cashQuote(tx, 'add-money', body.amount, currency);
        confirmCashFee(quote.fee, body.expectedFee);
        this.provider.assertAmount?.(quote.total.toNumber(), currency);
        const transaction = await tx.transaction.create({
          data: {
            type: 'DEPOSIT_CINETPAY',
            status: 'PENDING',
            amount: quote.amount,
            fee: quote.fee,
            currency,
            receiverId: userId,
            idempotencyKey: key,
            reference: this.provider.generateTransactionId(),
            metadata: JSON.stringify({
              source: 'CinetPay',
              currency,
              description,
              feeMode: 'ADDED_TO_DEPOSIT',
              providerAmount: quote.total.toNumber(),
              feeCollected: false,
              providerStatus: 'INITIATING',
            }),
          },
        });
        return { transaction, replayed: false };
      },
      true,
    );
    if (result.replayed) return this.response(result.transaction);
    const transaction = result.transaction;
    const meta = JSON.parse(transaction.metadata!) as Record<string, unknown>;
    try {
      const checkout = await this.provider.initiateCheckout({
        transactionId: transaction.reference!,
        amount: decimal(transaction.amount).plus(transaction.fee).toNumber(),
        currency,
        description,
        customerName: user.name?.split(' ')[0],
        customerSurname: user.name?.split(' ').slice(1).join(' ') || user.name,
        customerPhone: user.phone,
        customerEmail: user.email ?? undefined,
      });
      const stored = await this.db.transaction.update({
        where: { id: transaction.id },
        data: {
          metadata: JSON.stringify({
            ...meta,
            notifyToken: checkout.notifyToken,
            paymentUrl: checkout.paymentUrl,
            providerStatus: 'PENDING',
          }),
        },
      });
      await this.inbox
        .push(
          userId,
          'SYSTEM',
          'Dépôt en attente',
          'Votre wallet sera crédité après confirmation du paiement, frais compris.',
          { txId: transaction.id },
        )
        .catch(() => undefined);
      return this.response(stored);
    } catch {
      // A lost response can hide an accepted provider initiation. Never create
      // another checkout for the same key or turn this uncertainty into credit.
      await this.db.transaction.updateMany({
        where: { id: transaction.id, status: 'PENDING' },
        data: {
          metadata: JSON.stringify({
            ...meta,
            providerStatus: 'INITIATION_UNKNOWN',
          }),
        },
      });
      throw new ServiceUnavailableException(
        'Résultat du dépôt indisponible. Conservez cette tentative et vérifiez son historique avant un nouveau paiement.',
      );
    }
  }
}
