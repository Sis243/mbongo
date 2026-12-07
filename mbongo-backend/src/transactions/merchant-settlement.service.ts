import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { requireActiveUser, requireMerchant } from '../common/business-access';
import {
  balanceField,
  financialTransaction,
} from '../common/financial-transaction';
import { decimal, exactAmount } from '../common/money';
import { PrismaService } from '../prisma/prisma.service';
import { readExchangeRates } from '../exchange/exchange-rates';
import {
  CreateMerchantPaymentDto,
  MerchantPaymentQuoteDto,
} from './dto/create-merchant-payment.dto';

export class MerchantSettlementService {
  constructor(private readonly prisma: PrismaService) {}

  private validate(body: MerchantPaymentQuoteDto) {
    exactAmount(body.amount);
    balanceField(body.currency ?? 'CDF');
    if (!['WALLET', 'QR'].includes(body.method))
      throw new BadRequestException(
        'Seul le paiement depuis votre wallet est disponible',
      );
    if (
      !body.userId ||
      (!body.merchantId?.trim() && !body.merchantPhone?.trim())
    )
      throw new BadRequestException('Identifiant marchand obligatoire');
  }

  private async prepare(
    tx: Prisma.TransactionClient,
    body: MerchantPaymentQuoteDto,
  ) {
    await requireActiveUser(tx, body.userId!);
    const kyc = await tx.kycSubmission.findFirst({
      where: { userId: body.userId },
      orderBy: { createdAt: 'desc' },
      select: { status: true },
    });
    if (kyc?.status !== 'APPROVED')
      throw new BadRequestException(
        'Verification KYC validee obligatoire pour cette operation',
      );
    const candidates = body.merchantId?.trim()
      ? [
          await tx.merchant.findUnique({
            where: { id: body.merchantId.trim() },
          }),
        ].filter((item) => item !== null)
      : await tx.merchant.findMany({
          where: { phone: body.merchantPhone!.trim() },
          take: 2,
        });
    if (
      candidates.length !== 1 ||
      candidates[0].status !== 'ACTIVE' ||
      !candidates[0].phone
    )
      throw new BadRequestException(
        'Marchand actif et identification unique obligatoires',
      );
    const merchant = candidates[0];
    const owner = await tx.user.findUnique({
      where: { phone: merchant.phone! },
    });
    if (!owner || (await requireMerchant(tx, owner.id))?.id !== merchant.id)
      throw new BadRequestException(
        'Compte de règlement marchand indisponible',
      );
    if (body.merchantPhone && body.merchantPhone.trim() !== merchant.phone)
      throw new BadRequestException('Identité marchand incohérente');
    if (owner.id === body.userId)
      throw new BadRequestException(
        'Paiement vers votre propre compte interdit',
      );
    if (body.terminalId) {
      const terminal = await tx.merchantTerminal.findUnique({
        where: { id: body.terminalId },
      });
      if (
        !terminal ||
        terminal.merchantId !== merchant.id ||
        terminal.status !== 'ONLINE'
      )
        throw new BadRequestException('Terminal marchand indisponible');
    }
    const currency = body.currency ?? 'CDF';
    const rule = await tx.transactionFee.findUnique({
      where: { id: 'merchant' },
    });
    if (rule && (!rule.isActive || rule.currency !== 'CDF'))
      throw new BadRequestException(
        'Paiement marchand désactivé ou frais non configurés en CDF',
      );
    const rate =
      currency === 'USD'
        ? decimal((await readExchangeRates(tx)).referenceRate)
        : decimal(1);
    if (rate.lessThanOrEqualTo(0))
      throw new BadRequestException('Taux indisponible');
    const amount = exactAmount(body.amount);
    if (amount.times(rate).lessThan(rule?.minAmount ?? 0))
      throw new BadRequestException('Montant inférieur au minimum marchand');
    if (amount.times(rate).greaterThan(rule?.maxAmount ?? 5_000_000))
      throw new BadRequestException('Montant supérieur au plafond marchand');
    const fee = decimal(rule?.fixedFee ?? 0)
      .div(rate)
      .plus(amount.times(rule?.percentFee ?? 0).div(100))
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    if (fee.isNegative() || !fee.isFinite())
      throw new BadRequestException('Frais marchands invalides');
    return { merchant, owner, currency, amount, fee, total: amount.plus(fee) };
  }

  async quote(body: MerchantPaymentQuoteDto) {
    this.validate(body);
    return financialTransaction(this.prisma, async (tx) => {
      const p = await this.prepare(tx, body);
      return {
        merchantId: p.merchant.id,
        merchant: p.merchant.name,
        currency: p.currency,
        amount: p.amount.toNumber(),
        fee: p.fee.toNumber(),
        total: p.total.toNumber(),
      };
    });
  }

  async pay(body: CreateMerchantPaymentDto) {
    this.validate(body);
    const rawKey = body.idempotencyKey?.trim();
    if (
      !rawKey ||
      rawKey.length > 80 ||
      !Number.isFinite(body.expectedFee) ||
      body.expectedFee < 0
    )
      throw new BadRequestException('Clé et frais confirmés obligatoires');
    const key = `merchant:${body.userId}:${rawKey}`;
    return financialTransaction(
      this.prisma,
      async (tx) => {
        const existing = await tx.transaction.findUnique({
          where: { idempotencyKey: key },
        });
        if (existing) {
          const meta = this.metadata(existing.metadata);
          if (
            existing.type !== 'MERCHANT_PAY' ||
            existing.senderId !== body.userId ||
            !decimal(existing.amount).equals(body.amount) ||
            existing.currency !== (body.currency ?? 'CDF') ||
            !decimal(existing.fee).equals(body.expectedFee) ||
            (body.merchantId
              ? meta.merchantId !== body.merchantId.trim()
              : meta.merchantPhone !== body.merchantPhone?.trim()) ||
            meta.method !== body.method ||
            meta.terminalId !== (body.terminalId ?? null)
          )
            throw new BadRequestException(
              'Clé déjà utilisée pour un autre paiement',
            );
          return this.result(existing);
        }
        const p = await this.prepare(tx, body);
        if (!p.fee.equals(body.expectedFee))
          throw new BadRequestException(
            'Les frais ont changé. Vérifiez le nouveau devis.',
          );
        const field = balanceField(p.currency);
        const payer = await tx.wallet.findUnique({
          where: { userId: body.userId },
        });
        const recipient = await tx.wallet.findUnique({
          where: { userId: p.owner.id },
        });
        if (!payer || !recipient)
          throw new NotFoundException('Wallet client ou marchand introuvable');
        const debit = await tx.wallet.updateMany({
          where: { id: payer.id, [field]: { gte: p.total } },
          data: { [field]: { decrement: p.total } },
        });
        if (debit.count !== 1)
          throw new BadRequestException('Solde insuffisant (montant + frais)');
        const credited = await tx.wallet.update({
          where: { id: recipient.id },
          data: { [field]: { increment: p.amount } },
        });
        const debited = await tx.wallet.findUniqueOrThrow({
          where: { id: payer.id },
        });
        const receiptId = randomUUID();
        const transaction = await tx.transaction.create({
          data: {
            type: 'MERCHANT_PAY',
            status: 'SUCCESS',
            amount: p.amount,
            fee: p.fee,
            currency: p.currency,
            senderId: body.userId,
            receiverId: p.owner.id,
            idempotencyKey: key,
            reference: `MBG-MER-${randomUUID()}`,
            metadata: JSON.stringify({
              merchantId: p.merchant.id,
              merchantPhone: p.merchant.phone,
              merchant: p.merchant.name,
              receiptId,
              method: body.method,
              terminalId: body.terminalId ?? null,
            }),
          },
        });
        await tx.merchantReceipt.create({
          data: {
            id: receiptId,
            transactionId: transaction.id,
            merchantId: p.merchant.id,
            terminalId: body.terminalId,
            method: body.method,
            amount: p.amount,
            currency: p.currency,
            status: 'SUCCESS',
            location: p.merchant.location,
            customerRef: transaction.reference,
          },
        });
        await tx.walletLedgerEntry.createMany({
          data: [
            {
              walletId: payer.id,
              transactionId: transaction.id,
              entryType: 'MERCHANT_PAY',
              direction: 'DEBIT',
              amount: p.total,
              balanceBefore: payer[field],
              balanceAfter: debited[field],
              metadata: JSON.stringify({
                currency: p.currency,
                fee: p.fee.toNumber(),
                merchantId: p.merchant.id,
              }),
            },
            {
              walletId: recipient.id,
              transactionId: transaction.id,
              entryType: 'MERCHANT_PAY',
              direction: 'CREDIT',
              amount: p.amount,
              balanceBefore: decimal(credited[field]).minus(p.amount),
              balanceAfter: credited[field],
              metadata: JSON.stringify({
                currency: p.currency,
                merchantId: p.merchant.id,
              }),
            },
          ],
        });
        if (body.terminalId)
          await tx.merchantTerminal.update({
            where: { id: body.terminalId },
            data: {
              transactionsCount: { increment: 1 },
              lastMethod: body.method,
              lastSeen: new Date(),
            },
          });
        return this.result(transaction);
      },
      true,
    );
  }

  private result(transaction: {
    id: string;
    amount: Prisma.Decimal;
    fee: Prisma.Decimal;
    currency: string;
    metadata: string | null;
    reference: string | null;
    status: string;
  }) {
    return {
      id: transaction.id,
      status: transaction.status,
      amount: Number(transaction.amount),
      fee: Number(transaction.fee),
      currency: transaction.currency,
      reference: transaction.reference,
      metadata: this.metadata(transaction.metadata),
    };
  }

  private metadata(value: string | null): Record<string, unknown> {
    try {
      const parsed: unknown = JSON.parse(value ?? '{}');
      return parsed !== null &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
}
