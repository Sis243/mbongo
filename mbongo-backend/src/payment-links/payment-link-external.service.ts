import type { CinetpayVerifyResult } from '../cinetpay/cinetpay.service';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, timingSafeEqual } from 'crypto';
import { type Transaction } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CinetpayService,
  CinetpayNotInitiatedError,
} from '../cinetpay/cinetpay.service';
import { PaymentLinksService } from './payment-links.service';
import {
  GuestPaymentAttemptDto,
  GuestPaymentStartDto,
} from './payment-link-external.dto';
import {
  financialTransaction,
  balanceField,
} from '../common/financial-transaction';
import { decimal } from '../common/money';
import { isProductionLike } from '../config/runtime-config';
import { paymentLinkAddress } from './payment-link-address';

const hash = (value: string) =>
  createHash('sha256').update(value).digest('hex');
function meta(row: Transaction): Record<string, unknown> {
  try {
    return JSON.parse(row.metadata ?? '{}') as Record<string, unknown>;
  } catch {
    return {};
  }
}
@Injectable()
export class PaymentLinkExternalService {
  constructor(
    private readonly db: PrismaService,
    private readonly links: PaymentLinksService,
    private readonly provider: CinetpayService,
  ) {}
  isEnabled() {
    return (
      process.env.PAYMENT_LINK_EXTERNAL_ENABLED === 'true' &&
      this.provider.isConfigured() &&
      (!isProductionLike() ||
        process.env.CINETPAY_SETTLEMENT_VERIFIED === 'true')
    );
  }
  private key(linkId: string, body: GuestPaymentAttemptDto) {
    if (
      !/^[a-f0-9]{64}$/.test(body.guestToken ?? '') ||
      !/^[a-zA-Z0-9-]{16,80}$/.test(body.idempotencyKey ?? '')
    )
      throw new BadRequestException('Tentative de paiement invalide');
    return `payment-link-guest:${linkId}:${hash(body.guestToken)}:${body.idempotencyKey}`;
  }
  private response(row: Transaction) {
    const data = meta(row);
    return {
      status: row.status,
      reference: row.reference,
      title: data.title,
      receiverName: data.receiverName,
      currency: row.currency,
      amount: row.amount.toNumber(),
      fee: row.fee.toNumber(),
      total: row.amount.plus(row.fee).toNumber(),
      paymentUrl:
        row.status === 'PENDING' && typeof data.paymentUrl === 'string'
          ? data.paymentUrl
          : null,
      receipt:
        row.status === 'SUCCESS'
          ? {
              reference: row.reference,
              amount: row.amount.toNumber(),
              fee: row.fee.toNumber(),
              total: row.amount.plus(row.fee).toNumber(),
              currency: row.currency,
            }
          : null,
    };
  }
  async quote(linkId: string) {
    return financialTransaction(this.db, async (tx) => {
      const p = await this.links.prepare(tx, linkId);
      let available = this.isEnabled();
      let unavailableReason = available
        ? ''
        : 'Le paiement externe n’est pas encore activé.';
      if (available)
        try {
          this.provider.assertAmount(p.total.toNumber(), p.link.currency);
        } catch {
          available = false;
          unavailableReason =
            'Ce montant ne peut pas être réglé par ce prestataire. Utilisez le wallet MBONGO.';
        }
      return {
        id: p.link.id,
        title: p.link.title,
        receiverName: p.receiver.name,
        receiverId: p.receiver.id,
        currency: p.link.currency,
        amount: p.link.amount.toNumber(),
        fee: p.fee.toNumber(),
        total: p.total.toNumber(),
        externalAvailable: available,
        unavailableReason,
        environment: process.env.CINETPAY_ENVIRONMENT ?? 'sandbox',
        appUrl: `mbongo://mbongo.app/pay?id=${encodeURIComponent(linkId)}`,
      };
    });
  }
  async start(linkId: string, body: GuestPaymentStartDto) {
    const returnUrl = paymentLinkAddress(linkId);
    const key = this.key(linkId, body);
    const customerName = body.customerName.trim();
    const customerEmail = body.customerEmail.trim().toLowerCase();
    const customerPhone = body.customerPhone.trim();
    if (customerName.length < 2)
      throw new BadRequestException('Nom du payeur obligatoire');
    const requestHash = hash(
      JSON.stringify([
        linkId,
        body.expectedAmount,
        body.expectedFee,
        body.expectedCurrency,
        body.expectedReceiverId,
        customerName,
        customerEmail,
        customerPhone,
      ]),
    );
    const prepared = await financialTransaction(
      this.db,
      async (tx) => {
        const prior = await tx.transaction.findUnique({
          where: { idempotencyKey: key },
        });
        if (prior) {
          const stored = meta(prior);
          if (
            prior.type !== 'PAYMENT_LINK_EXTERNAL' ||
            stored.linkId !== linkId ||
            stored.requestHash !== requestHash
          )
            throw new BadRequestException(
              'Cette tentative correspond à un autre paiement',
            );
          return { row: prior, replayed: true };
        }
        if (!this.isEnabled())
          throw new ServiceUnavailableException(
            'Paiement externe indisponible pour le moment',
          );
        const p = await this.links.prepare(tx, linkId);
        if (
          !p.fee.equals(body.expectedFee) ||
          !p.link.amount.equals(body.expectedAmount) ||
          p.link.currency !== body.expectedCurrency ||
          p.receiver.id !== body.expectedReceiverId
        )
          throw new BadRequestException(
            'Le devis a changé. Actualisez et confirmez le paiement.',
          );
        this.provider.assertAmount(p.total.toNumber(), p.link.currency);
        const row = await tx.transaction.create({
          data: {
            type: 'PAYMENT_LINK_EXTERNAL',
            status: 'PENDING',
            receiverId: p.receiver.id,
            amount: p.link.amount,
            fee: p.fee,
            currency: p.link.currency,
            reference: this.provider.generateTransactionId(),
            idempotencyKey: key,
            metadata: JSON.stringify({
              source: 'CinetPay',
              feeMode: 'EXTERNAL_ADDED_TO_PAYER',
              linkId,
              title: p.link.title,
              receiverName: p.receiver.name,
              guestTokenHash: hash(body.guestToken),
              requestHash,
              feeCollected: false,
              providerStatus: 'INITIATING',
            }),
          },
        });
        const claim = await tx.paymentLink.updateMany({
          where: {
            id: linkId,
            status: 'ACTIVE',
            pendingTransactionId: null,
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          },
          data: { pendingTransactionId: row.id },
        });
        if (claim.count !== 1)
          throw new BadRequestException(
            'Un paiement est déjà en cours pour ce lien',
          );
        return { row, replayed: false };
      },
      true,
    );
    if (prepared.replayed) return this.response(prepared.row);
    const row = prepared.row;
    const data = meta(row);
    try {
      const checkout = await this.provider.initiateCheckout({
        transactionId: row.reference!,
        amount: row.amount.plus(row.fee).toNumber(),
        currency: row.currency,
        description: String(data.title),
        customerName,
        customerSurname: 'Client',
        customerEmail,
        customerPhone,
        returnUrl,
      });
      const stored = await this.db.transaction.update({
        where: { id: row.id },
        data: {
          metadata: JSON.stringify({
            ...data,
            notifyToken: checkout.notifyToken,
            paymentUrl: checkout.paymentUrl,
            providerStatus: 'PENDING',
          }),
        },
      });
      return this.response(stored);
    } catch (error) {
      if (error instanceof CinetpayNotInitiatedError) {
        await financialTransaction(this.db, async (tx) => {
          const changed = await tx.transaction.updateMany({
            where: { id: row.id, status: 'PENDING' },
            data: {
              status: 'FAILED',
              metadata: JSON.stringify({
                ...data,
                providerStatus: 'NOT_INITIATED',
              }),
            },
          });
          if (changed.count)
            await tx.paymentLink.updateMany({
              where: { id: linkId, pendingTransactionId: row.id },
              data: { pendingTransactionId: null },
            });
        });
        throw error;
      }
      await this.db.transaction.updateMany({
        where: { id: row.id, status: 'PENDING' },
        data: {
          metadata: JSON.stringify({
            ...data,
            providerStatus: 'INITIATION_UNKNOWN',
          }),
        },
      });
      throw new ServiceUnavailableException(
        'Le résultat est en cours de vérification. Conservez cette tentative et ne recommencez pas le paiement.',
      );
    }
  }
  async status(linkId: string, body: GuestPaymentAttemptDto) {
    const key = this.key(linkId, body);
    const row = await this.db.transaction.findUnique({
      where: { idempotencyKey: key },
    });
    if (
      !row ||
      row.type !== 'PAYMENT_LINK_EXTERNAL' ||
      meta(row).linkId !== linkId
    )
      throw new NotFoundException('Tentative introuvable pour ce navigateur');
    if (row.status === 'PENDING' && this.provider.isConfigured())
      await this.confirm(row.reference!, '', true);
    return this.response(
      await this.db.transaction.findUniqueOrThrow({ where: { id: row.id } }),
    );
  }
  async confirm(
    reference: string,
    notifyToken: string,
    trustedStatusRead = false,
  ): Promise<boolean> {
    const row = await this.db.transaction.findFirst({
      where: { reference, type: 'PAYMENT_LINK_EXTERNAL' },
    });
    if (!row) return false;
    if (row.status !== 'PENDING') return true;
    const data = meta(row);
    const stored = typeof data.notifyToken === 'string' ? data.notifyToken : '';
    if (
      !trustedStatusRead &&
      (!stored ||
        !notifyToken ||
        notifyToken.length > 2048 ||
        Buffer.byteLength(stored) !== Buffer.byteLength(notifyToken) ||
        !timingSafeEqual(Buffer.from(stored), Buffer.from(notifyToken)))
    )
      return true;
    let proof: CinetpayVerifyResult;
    try {
      proof = await this.provider.verifyPayment(reference);
    } catch {
      return true;
    }
    if (
      proof.transactionId !== reference ||
      !['ACCEPTED', 'FAILED'].includes(proof.status)
    )
      return true;
    const accepted = proof.status === 'ACCEPTED';
    if (
      accepted &&
      (!Number.isFinite(proof.amount) ||
        proof.amount !== row.amount.plus(row.fee).toNumber() ||
        proof.currency !== row.currency)
    )
      return true;
    await financialTransaction(this.db, async (tx) => {
      const current = await tx.transaction.findUniqueOrThrow({
        where: { id: row.id },
      });
      if (current.status !== 'PENDING') return;
      const link = await tx.paymentLink.findUnique({
        where: { pendingTransactionId: row.id },
      });
      if (
        !link ||
        link.id !== data.linkId ||
        link.status !== 'ACTIVE' ||
        link.userId !== row.receiverId ||
        link.currency !== row.currency ||
        !link.amount.equals(row.amount)
      )
        throw new BadRequestException(
          'Régularisation du lien requise avant règlement',
        );
      if (!accepted) {
        await tx.transaction.update({
          where: { id: row.id },
          data: {
            status: 'FAILED',
            metadata: JSON.stringify({ ...data, providerStatus: 'FAILED' }),
          },
        });
        await tx.paymentLink.update({
          where: { id: link.id },
          data: { pendingTransactionId: null },
        });
        return;
      }
      const wallet = await tx.wallet.findUnique({
        where: { userId: row.receiverId! },
      });
      if (!wallet)
        throw new BadRequestException('Wallet de règlement indisponible');
      const field = balanceField(row.currency);
      const updated = await tx.wallet.update({
        where: { id: wallet.id },
        data: { [field]: { increment: row.amount } },
      });
      await tx.transaction.update({
        where: { id: row.id },
        data: {
          status: 'SUCCESS',
          metadata: JSON.stringify({
            ...data,
            providerStatus: 'COMPLETED',
            feeCollected: true,
          }),
        },
      });
      await tx.paymentLink.update({
        where: { id: link.id },
        data: {
          status: 'PAID',
          paidAt: new Date(),
          paidByUserId: null,
          transactionId: row.id,
          pendingTransactionId: null,
        },
      });
      await tx.paymentLinkSettlement.create({
        data: { linkId: link.id, transactionId: row.id },
      });
      await tx.walletLedgerEntry.create({
        data: {
          walletId: wallet.id,
          transactionId: row.id,
          entryType: 'PAYMENT_LINK_EXTERNAL',
          direction: 'CREDIT',
          amount: row.amount,
          balanceBefore: decimal(wallet[field]),
          balanceAfter: updated[field],
          metadata: JSON.stringify({
            currency: row.currency,
            linkId: link.id,
            source: 'CinetPay',
          }),
        },
      });
      await tx.userInboxItem.create({
        data: {
          userId: row.receiverId!,
          type: 'CREDIT',
          title: 'Lien de paiement encaissé',
          body: `${row.amount.toFixed(2)} ${row.currency} reçus pour ${link.title}.`,
          data: JSON.stringify({ txId: row.id, linkId: link.id }),
        },
      });
    });
    return true;
  }
}
