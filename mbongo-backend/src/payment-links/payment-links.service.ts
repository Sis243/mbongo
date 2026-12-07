import { paymentLinkAddress } from './payment-link-address';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type PaymentLink, type Transaction } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { decimal, exactAmount } from '../common/money';
import {
  balanceField,
  financialTransaction,
} from '../common/financial-transaction';
import { requireActiveUser } from '../common/business-access';
import { readExchangeRates } from '../exchange/exchange-rates';
import { CreatePaymentLinkDto, PayPaymentLinkDto } from './payment-link.dto';

@Injectable()
export class PaymentLinksService {
  constructor(private readonly prisma: PrismaService) {}
  private async eligible(tx: Prisma.TransactionClient, userId: string) {
    const user = await requireActiveUser(tx, userId);
    const kyc = await tx.kycSubmission.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: { status: true },
    });
    if (kyc?.status !== 'APPROVED')
      throw new BadRequestException(
        'KYC approuvé obligatoire pour payer ou recevoir un lien',
      );
    return user;
  }
  private view(link: PaymentLink) {
    return {
      id:link.id,userId:link.userId,title:link.title,amount:link.amount,currency:link.currency,status:link.status,
      description:link.description,expiresAt:link.expiresAt,paidAt:link.paidAt,createdAt:link.createdAt,updatedAt:link.updatedAt,
      processing:!!link.pendingTransactionId,
      paymentUrl:`mbongo://mbongo.app/pay?id=${encodeURIComponent(link.id)}`,
      publicUrl:paymentLinkAddress(link.id),
    };
  }

  async create(userId: string, dto: CreatePaymentLinkDto, adminId?: string) {
    exactAmount(dto.amount);
    balanceField(dto.currency ?? 'CDF');
    if (!dto.title?.trim()) throw new BadRequestException('Titre requis');
    const expiry = dto.expiresAt ? new Date(dto.expiresAt) : null;
    if (expiry && (!Number.isFinite(expiry.getTime()) || expiry <= new Date()))
      throw new BadRequestException('Expiration future obligatoire');
    return financialTransaction(this.prisma, async (tx) => {
      await this.eligible(tx, userId);
      if (!(await tx.wallet.findUnique({ where: { userId } })))
        throw new BadRequestException('Wallet bénéficiaire indisponible');
      return this.view(
        await tx.paymentLink.create({
          data: {
            userId,
            title: dto.title.trim(),
            amount: dto.amount,
            currency: dto.currency ?? 'CDF',
            description: dto.description?.trim(),
            expiresAt: expiry,
            createdByAdminId: adminId,
          },
        }),
      );
    });
  }
  async listMine(userId: string) {
    const links = await this.prisma.paymentLink.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { settlement: { include: { transaction: true } } },
    });
    return {
      links: links.map((link) => ({
        ...this.view(link),
        status:
          link.status === 'ACTIVE' &&
          link.expiresAt &&
          link.expiresAt <= new Date()
            ? 'EXPIRED'
            : link.status,
        settled: !!link.settlement,
        receipt: link.settlement
          ? this.receipt(link.settlement.transaction, true)
          : null,
      })),
    };
  }
  async deleteOne(userId: string, id: string) {
    const changed = await this.prisma.paymentLink.updateMany({
      where: { id, userId, status: 'ACTIVE', pendingTransactionId:null },
      data: { status: 'CLOSED' },
    });
    if (!changed.count)
      throw new BadRequestException(
        'Seul votre lien actif peut être fermé. Les paiements sont conservés.',
      );
    return { ok: true };
  }
  private receipt(movement: Transaction, replayed: boolean) {
    return {
      id: movement.id,
      status: movement.status,
      reference: movement.reference,
      amount: movement.amount.toNumber(),
      fee: movement.fee.toNumber(),
      total: movement.amount.plus(movement.fee).toNumber(),
      currency: movement.currency,
      replayed,
    };
  }
  async prepare(
    tx: Prisma.TransactionClient,
    id: string,
    payerId?: string,
  ) {
    if (payerId) await this.eligible(tx, payerId);
    const link = await tx.paymentLink.findUnique({ where: { id } });
    if (!link) throw new NotFoundException('Lien introuvable');
    if (!link.userId)
      throw new BadRequestException(
        'Ce lien historique ne possède pas de bénéficiaire de règlement',
      );
    if (link.userId === payerId)
      throw new BadRequestException(
        'Vous ne pouvez pas payer votre propre lien',
      );
    if (
      link.status !== 'ACTIVE' ||
      (link.expiresAt && link.expiresAt <= new Date())
    )
      throw new BadRequestException('Lien déjà payé, fermé ou expiré');
    if (link.pendingTransactionId) throw new BadRequestException('Un paiement externe est en cours de vérification pour ce lien');
    const receiver = await this.eligible(tx, link.userId);
    const field = balanceField(link.currency);
    const rule = await tx.transactionFee.findUnique({
      where: { id: 'payment-link' },
    });
    if (rule && (!rule.isActive || rule.currency !== 'CDF'))
      throw new BadRequestException(
        'Encaissement des liens désactivé ou tarif invalide',
      );
    const rate =
      link.currency === 'USD'
        ? decimal((await readExchangeRates(tx)).referenceRate)
        : decimal(1);
    const cdf = link.amount.times(rate);
    if (
      cdf.lessThan(rule?.minAmount ?? 0) ||
      cdf.greaterThan(rule?.maxAmount ?? 5_000_000)
    )
      throw new BadRequestException('Montant hors des limites de paiement');
    const fee = decimal(rule?.fixedFee ?? 0)
      .div(rate)
      .plus(link.amount.times(rule?.percentFee ?? 1).div(100))
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    if (!fee.isFinite() || fee.isNegative())
      throw new BadRequestException('Frais invalides');
    return { link, receiver, fee, total: link.amount.plus(fee), field };
  }
  async checkout(id: string, payerId: string) {
    return financialTransaction(this.prisma, async (tx) => {
      await requireActiveUser(tx, payerId);
      const existing = await tx.paymentLink.findUnique({
        where: { id },
        include: { settlement: { include: { transaction: true } } },
      });
      if (existing?.settlement) {
        if (existing.paidByUserId !== payerId && existing.userId !== payerId)
          throw new BadRequestException('Ce lien est déjà payé');
        return {
          ...this.view(existing),
          settled: true,
          receipt: this.receipt(existing.settlement.transaction, true),
        };
      }
      const p = await this.prepare(tx, id, payerId);
      return {
        id: p.link.id,
        title: p.link.title,
        description: p.link.description,
        amount: p.link.amount.toNumber(),
        currency: p.link.currency,
        receiverId: p.receiver.id,
        receiverName: p.receiver.name,
        fee: p.fee.toNumber(),
        total: p.total.toNumber(),
        status: 'ACTIVE',
        settled: false,
      };
    });
  }
  async pay(id: string, payerId: string, body: PayPaymentLinkDto) {
    if (!body.idempotencyKey?.trim() || !Number.isFinite(body.expectedFee))
      throw new BadRequestException(
        'Confirmation et clé de paiement obligatoires',
      );
    const key = `payment-link:${payerId}:${body.idempotencyKey.trim()}`;
    return financialTransaction(
      this.prisma,
      async (tx) => {
        await requireActiveUser(tx, payerId);
        const prior = await tx.transaction.findUnique({
          where: { idempotencyKey: key },
          include: { paymentLinkSettlement: true },
        });
        if (prior) {
          if (
            prior.paymentLinkSettlement?.linkId !== id ||
            prior.senderId !== payerId ||
            prior.receiverId !== body.expectedReceiverId ||
            !prior.amount.equals(body.expectedAmount) ||
            prior.currency !== body.expectedCurrency ||
            !prior.fee.equals(body.expectedFee)
          )
            throw new BadRequestException(
              'Cette clé correspond à un autre paiement',
            );
          return this.receipt(prior, true);
        }
        const p = await this.prepare(tx, id, payerId);
        if (
          !p.fee.equals(body.expectedFee) ||
          !p.link.amount.equals(body.expectedAmount) ||
          p.link.currency !== body.expectedCurrency ||
          p.receiver.id !== body.expectedReceiverId
        )
          throw new BadRequestException(
            'Le devis a changé. Actualisez et confirmez le paiement.',
          );
        const payerWallet = await tx.wallet.findUnique({
          where: { userId: payerId },
        });
        const receiverWallet = await tx.wallet.findUnique({
          where: { userId: p.receiver.id },
        });
        if (!payerWallet || !receiverWallet)
          throw new BadRequestException('Wallet de règlement indisponible');
        const claim = await tx.paymentLink.updateMany({
          where: {
            id,
            status: 'ACTIVE',
            pendingTransactionId: null,
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          },
          data: { status: 'PAID', paidAt: new Date(), paidByUserId: payerId },
        });
        if (claim.count !== 1)
          throw new BadRequestException('Lien déjà payé, fermé ou expiré');
        const debit = await tx.wallet.updateMany({
          where: { id: payerWallet.id, [p.field]: { gte: p.total } },
          data: { [p.field]: { decrement: p.total } },
        });
        if (debit.count !== 1)
          throw new BadRequestException(
            'Solde insuffisant pour le montant et les frais',
          );
        await tx.wallet.update({
          where: { id: receiverWallet.id },
          data: { [p.field]: { increment: p.link.amount } },
        });
        const movement = await tx.transaction.create({
          data: {
            type: 'PAYMENT_LINK',
            status: 'SUCCESS',
            senderId: payerId,
            receiverId: p.receiver.id,
            amount: p.link.amount,
            fee: p.fee,
            currency: p.link.currency,
            idempotencyKey: key,
            reference: 'PL-' + randomUUID(),
            metadata: JSON.stringify({
              linkId: id,
              title: p.link.title,
              feeMode: 'ADDED_TO_PAYER',
              currency: p.link.currency,
            }),
          },
        });
        await tx.paymentLinkSettlement.create({
          data: { linkId: id, transactionId: movement.id },
        });
        await tx.paymentLink.update({
          where: { id },
          data: { transactionId: movement.id },
        });
        await tx.walletLedgerEntry.createMany({
          data: [
            {
              walletId: payerWallet.id,
              transactionId: movement.id,
              entryType: 'PAYMENT_LINK',
              direction: 'DEBIT',
              amount: p.total,
              balanceBefore: payerWallet[p.field],
              balanceAfter: decimal(payerWallet[p.field]).minus(p.total),
              metadata: JSON.stringify({
                currency: p.link.currency,
                linkId: id,
                fee: p.fee.toNumber(),
              }),
            },
            {
              walletId: receiverWallet.id,
              transactionId: movement.id,
              entryType: 'PAYMENT_LINK',
              direction: 'CREDIT',
              amount: p.link.amount,
              balanceBefore: receiverWallet[p.field],
              balanceAfter: decimal(receiverWallet[p.field]).plus(
                p.link.amount,
              ),
              metadata: JSON.stringify({
                currency: p.link.currency,
                linkId: id,
              }),
            },
          ],
        });
        await tx.userInboxItem.create({
          data: {
            userId: p.receiver.id,
            type: 'CREDIT',
            title: 'Lien de paiement encaissé',
            body: `${p.link.amount.toFixed(2)} ${p.link.currency} reçus pour ${p.link.title}.`,
            data: JSON.stringify({ txId: movement.id, linkId: id }),
          },
        });
        return this.receipt(movement, false);
      },
      true,
    );
  }
}
