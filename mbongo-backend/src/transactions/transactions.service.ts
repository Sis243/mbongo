import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { FcmService } from '../notifications/fcm.service';
import { InboxService } from '../inbox/inbox.service';
import { BrevoEmailService } from '../common/brevo-email.service';
import { CreateAirtimePurchaseDto } from './dto/create-airtime-purchase.dto';
import { CreateBillPaymentDto } from './dto/create-bill-payment.dto';
import { CreateDepositDto } from './dto/create-deposit.dto';
import { CreateInternationalTransferDto } from './dto/create-international-transfer.dto';
import { CreateMerchantPaymentDto } from './dto/create-merchant-payment.dto';
import { CreateMoneyRequestDto } from './dto/create-money-request.dto';
import { CreateTransferDto } from './dto/create-transfer.dto';
import { CreateTvPaymentDto } from './dto/create-tv-payment.dto';
import { CreateWithdrawalDto } from './dto/create-withdrawal.dto';
import { CreateWithdrawalCodeDto, RedeemWithdrawalCodeDto } from './dto/create-withdrawal-code.dto';
import type { SmsAdapter } from '../sms/sms-adapter.interface';
import { CinetpayService } from '../cinetpay/cinetpay.service';

const DEFAULT_FEE_RULES: Record<string, { maxAmount: number; fixedFee: number; percentFee: number; agentFixedCommission: number; agentPercentCommission: number }> = {
  'add-money':    { maxAmount: 5_000_000,  fixedFee: 0, percentFee: 0.5, agentFixedCommission: 0, agentPercentCommission: 0.25 },
  withdrawal:     { maxAmount: 5_000_000,  fixedFee: 0, percentFee: 1,   agentFixedCommission: 0, agentPercentCommission: 0.5  },
  transfer:       { maxAmount: 15_000_000, fixedFee: 0, percentFee: 0.5, agentFixedCommission: 0, agentPercentCommission: 0.25 },
  'virtual-card': { maxAmount: 10_000_000, fixedFee: 0, percentFee: 1,   agentFixedCommission: 0, agentPercentCommission: 0.5  },
  'payment-link': { maxAmount: 5_000_000,  fixedFee: 0, percentFee: 1,   agentFixedCommission: 0, agentPercentCommission: 0.5  },
  airtime:        { maxAmount: 1_000_000,  fixedFee: 0, percentFee: 0,   agentFixedCommission: 0, agentPercentCommission: 0    },
  tv:             { maxAmount: 2_000_000,  fixedFee: 0, percentFee: 0,   agentFixedCommission: 0, agentPercentCommission: 0    },
  merchant:       { maxAmount: 5_000_000,  fixedFee: 0, percentFee: 0,   agentFixedCommission: 0, agentPercentCommission: 0    },
  'bill-pay':     { maxAmount: 10_000_000, fixedFee: 0, percentFee: 0,   agentFixedCommission: 0, agentPercentCommission: 0    },
};

@Injectable()
export class TransactionsService {
  private readonly logger = new Logger(TransactionsService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly fcm: FcmService,
    private readonly inbox: InboxService,
    @Inject('SMS_ADAPTER') private readonly sms: SmsAdapter,
    @Optional() private readonly brevoEmail: BrevoEmailService,
    @Optional() private readonly cinetpay: CinetpayService,
  ) {}

  private async loadFeeRule(feeId: string) {
    const dbFee = await this.prisma.transactionFee?.findUnique({
      where: { id: feeId, isActive: true },
    });
    if (dbFee) {
      return {
        maxAmount: dbFee.maxAmount,
        fixedFee: dbFee.fixedFee,
        percentFee: dbFee.percentFee,
        agentFixedCommission: dbFee.agentFixedCommission,
        agentPercentCommission: dbFee.agentPercentCommission,
      };
    }
    return DEFAULT_FEE_RULES[feeId] ?? DEFAULT_FEE_RULES['add-money'];
  }

  private calculateFee(amount: number, rule: { fixedFee: number; percentFee: number }) {
    return Number((rule.fixedFee + amount * (rule.percentFee / 100)).toFixed(2));
  }

  async listForUser(userId?: string) {
    const transactions = await this.prisma.transaction.findMany({
      where: userId
        ? {
            OR: [{ senderId: userId }, { receiverId: userId }],
          }
        : undefined,
      orderBy: {
        createdAt: 'desc',
      },
    });

    const userIds = new Set<string>();
    for (const t of transactions) {
      if (t.senderId) userIds.add(t.senderId);
      if (t.receiverId) userIds.add(t.receiverId);
    }
    const users = userIds.size > 0
      ? await this.prisma.user.findMany({
          where: { id: { in: Array.from(userIds) } },
          select: { id: true, name: true, phone: true },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    return transactions.map((t) => {
      const isCredit = !!userId && t.receiverId === userId;
      const sender = t.senderId ? (userMap.get(t.senderId) ?? null) : null;
      const receiver = t.receiverId ? (userMap.get(t.receiverId) ?? null) : null;
      const counterpartyName = isCredit ? (sender?.name ?? null) : (receiver?.name ?? null);
      const counterpartyPhone = isCredit ? (sender?.phone ?? null) : (receiver?.phone ?? null);
      return {
        ...this.serializeTransaction(t),
        senderName: sender?.name ?? null,
        receiverName: receiver?.name ?? null,
        counterpartyName,
        counterpartyPhone,
        isCredit,
      };
    });
  }

  async listActiveCashAgents() {
    const agents = await this.prisma.cashAgent.findMany({
      where: { status: 'ACTIVE' },
      orderBy: [{ location: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        code: true,
        name: true,
        phone: true,
        location: true,
        dailyCashInLimit: true,
        dailyCashOutLimit: true,
      },
    });

    return agents.map((agent) => ({
      ...agent,
      dailyCashInLimit: Number(agent.dailyCashInLimit),
      dailyCashOutLimit: Number(agent.dailyCashOutLimit),
    }));
  }

  async createTransfer(body: CreateTransferDto) {
    const senderId = this.requireUserId(body.senderId);
    const feeRule = await this.loadFeeRule('transfer');
    this.assertAmountWithin(body.amount, feeRule.maxAmount);
    const idempotencyKey = this.normalizeIdempotencyKey(body.idempotencyKey);
    const existingTransaction = await this.findIdempotentTransaction(senderId, idempotencyKey);
    if (existingTransaction) return this.serializeTransaction(existingTransaction);

    const receiverUserId = await this.resolveReceiverId(body);
    await this.assertKycApproved(senderId);

    if (senderId === receiverUserId) {
      throw new BadRequestException('Le transfert vers le meme compte est interdit');
    }

    const [senderWallet, receiverWallet] = await Promise.all([
      this.prisma.wallet.findUnique({ where: { userId: senderId } }),
      this.prisma.wallet.findUnique({ where: { userId: receiverUserId } }),
    ]);

    if (!senderWallet || !receiverWallet) {
      throw new NotFoundException('Wallet emetteur ou recepteur introuvable');
    }

    const txCurrency = body.currency === 'USD' ? 'USD' : 'CDF';
    // Si USD, convertir en CDF pour le wallet (wallets sont CDF-based)
    let cdfAmount = body.amount;
    let cdfRate = 1;
    if (txCurrency === 'USD') {
      const rateRow = await this.prisma.currency.findUnique({ where: { id: 'CDF' } });
      cdfRate = Number(rateRow?.rate ?? 2800);
      cdfAmount = Number((body.amount * cdfRate).toFixed(2));
    }

    const fee = this.calculateFee(cdfAmount, feeRule);
    const totalDebit = Number((cdfAmount + fee).toFixed(2));

    // Early UX check — the atomic guard is inside the $transaction via debitWallet
    if (senderWallet.balance < totalDebit) {
      throw new BadRequestException('Solde insuffisant (montant + frais)');
    }

    const createdTx = await this.prisma.$transaction(async (tx) => {
      // Re-read sender wallet inside transaction for a consistent snapshot
      const freshSenderWallet = await tx.wallet.findUnique({ where: { id: senderWallet.id } });
      if (!freshSenderWallet) throw new NotFoundException('Wallet emetteur introuvable');
      // Débiter montant + frais (en CDF) de l'expéditeur
      const updatedSenderWallet = await this.debitWallet(tx, freshSenderWallet, totalDebit);

      const updatedReceiverWallet = await tx.wallet.update({
        where: { id: receiverWallet.id },
        data: {
          balance: {
            increment: cdfAmount,
          },
        },
      });

      const transaction = await tx.transaction.create({
        data: {
          type: body.description?.trim() ? `TRANSFER:${body.description.trim()}` : 'TRANSFER',
          status: 'SUCCESS',
          amount: body.amount,   // montant dans la devise originale
          fee,
          currency: txCurrency,
          idempotencyKey: idempotencyKey ?? undefined,
          senderId,
          receiverId: receiverUserId,
          reference: this.createReference('TRF'),
          metadata: JSON.stringify({
            description: body.description?.trim() ?? '',
            ...(txCurrency === 'USD' && { amountCDF: cdfAmount, rate: cdfRate }),
          }),
        },
      });

      await tx.walletLedgerEntry.createMany({
        data: [
          {
            walletId: senderWallet.id,
            transactionId: transaction.id,
            entryType: 'TRANSFER',
            direction: 'DEBIT',
            amount: body.amount,
            balanceBefore: freshSenderWallet.balance,
            balanceAfter: updatedSenderWallet.balance,
            description: body.description?.trim() ?? 'Transfert sortant',
            metadata: JSON.stringify({ receiverId: receiverUserId }),
          },
          {
            walletId: receiverWallet.id,
            transactionId: transaction.id,
            entryType: 'TRANSFER',
            direction: 'CREDIT',
            amount: body.amount,
            balanceBefore: receiverWallet.balance,
            balanceAfter: updatedReceiverWallet.balance,
            description: body.description?.trim() ?? 'Transfert entrant',
            metadata: JSON.stringify({ senderId }),
          },
        ],
      });

      return transaction;
    });

    // Notifications — non-bloquant, hors transaction Prisma
    const [senderUser, receiverUser] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: senderId }, select: { name: true, phone: true, fcmToken: true } }),
      this.prisma.user.findUnique({ where: { id: receiverUserId }, select: { name: true, phone: true, fcmToken: true } }),
    ]);
    const amountFmt = body.amount.toLocaleString();
    const cdfFmt = txCurrency === 'USD' ? ` (≈${cdfAmount.toLocaleString()} CDF)` : '';

    // Envoyeur — TRANSFER_OUT
    const outTitle = 'Virement envoyé';
    const outBody = `Vous avez envoyé ${amountFmt} ${txCurrency}${cdfFmt} à ${receiverUser?.name ?? 'un utilisateur'}`;
    this.inbox.push(senderId, 'TRANSFER_OUT', outTitle, outBody, { txId: createdTx.id, amount: body.amount }).catch(() => undefined);
    if (senderUser?.fcmToken) {
      this.fcm.send({ token: senderUser.fcmToken, title: outTitle, body: outBody, data: { type: 'TRANSFER_OUT', txId: createdTx.id } }).catch(() => {});
    }
    if (senderUser?.phone) {
      this.sms.send(senderUser.phone, `MBONGO: -${amountFmt} ${txCurrency} vers ${receiverUser?.name ?? 'beneficiaire'}. Ref ${createdTx.reference}`).catch(() => {});
    }

    // Receveur — TRANSFER_IN
    const inTitle = 'Virement reçu';
    const inBody = `${senderUser?.name ?? 'Un utilisateur'} vous a envoyé ${amountFmt} ${txCurrency}${cdfFmt}`;
    this.inbox.push(receiverUserId, 'TRANSFER_IN', inTitle, inBody, { txId: createdTx.id, amount: body.amount }).catch(() => undefined);
    if (receiverUser?.fcmToken) {
      this.fcm.send({ token: receiverUser.fcmToken, title: inTitle, body: inBody, data: { type: 'TRANSFER_IN', txId: createdTx.id } }).catch(() => {});
    }
    if (receiverUser?.phone) {
      this.sms.send(receiverUser.phone, `MBONGO: +${amountFmt} ${txCurrency} de ${senderUser?.name ?? 'expediteur'}. Ref ${createdTx.reference}`).catch(() => {});
    }

    return this.serializeTransaction(createdTx);
  }

  async createDeposit(body: CreateDepositDto) {
    const userId = this.requireUserId(body.userId);
    const feeRule = await this.loadFeeRule('add-money');
    this.assertAmountWithin(body.amount, feeRule.maxAmount);
    const source = body.source?.trim() || 'MBONGO';
    const description = body.description?.trim() ?? '';
    const idempotencyKey = this.normalizeIdempotencyKey(body.idempotencyKey);
    const existingTransaction = await this.findIdempotentTransaction(userId, idempotencyKey);
    if (existingTransaction) return this.serializeTransaction(existingTransaction);

    const cashAgent = await this.findActiveCashAgent(body.agentId);
    await this.assertAgentDailyLimit(cashAgent, 'CASH_IN', body.amount);
    const agentName = cashAgent?.name ?? body.agentName?.trim() ?? '';
    const agentCommission = cashAgent ? this.calculateAgentCommission(body.amount, feeRule) : 0;

    if (this.isCashDepositSource(source) && !cashAgent) {
      throw new BadRequestException('Agent cash actif obligatoire pour un depot cash');
    }

    const wallet = await this.prisma.wallet.findUnique({
      where: { userId },
    });

    if (!wallet) {
      throw new NotFoundException('Wallet introuvable');
    }

    const fee = this.calculateFee(body.amount, feeRule);
    const reference = this.createReference('DEP');
    const metadata = {
      source,
      description,
      agentId: cashAgent?.id,
      agentName,
      agentCommission,
      providerStatus: 'PENDING',
    };

    const pendingTransaction = await this.prisma.transaction.create({
      data: {
        type: description ? `DEPOSIT:${description}` : 'DEPOSIT',
        status: 'PENDING',
        amount: body.amount,
        fee,
        idempotencyKey: idempotencyKey ?? undefined,
        receiverId: userId,
        agentId: cashAgent?.id,
        reference,
        metadata: JSON.stringify(metadata),
      },
    });

    if (this.shouldFailSandbox(metadata)) {
      const transaction = await this.prisma.transaction.update({
        where: { id: pendingTransaction.id },
        data: {
          status: 'FAILED',
          metadata: JSON.stringify({
            ...metadata,
            providerStatus: 'FAILED',
            failureReason: 'Sandbox provider refusal',
          }),
        },
      });

      return this.serializeTransaction(transaction);
    }

    const isUsd = body.currency === 'USD';
    const confirmedDeposit = await this.prisma.$transaction(async (tx) => {
      const updatedWallet = await tx.wallet.update({
        where: { id: wallet.id },
        data: isUsd
          ? { usdBalance: { increment: body.amount } }
          : { balance: { increment: body.amount } },
      });

      const transaction = await tx.transaction.update({
        where: { id: pendingTransaction.id },
        data: {
          status: 'SUCCESS',
          metadata: JSON.stringify({
            ...metadata,
            currency: body.currency ?? 'CDF',
            providerStatus: 'SUCCESS',
            settledAt: new Date().toISOString(),
          }),
        },
      });

      if (cashAgent && agentCommission > 0) {
        await tx.cashAgent.update({
          where: { id: cashAgent.id },
          data: {
            commissionBalance: {
              increment: agentCommission,
            },
          },
        });
      }

      await tx.walletLedgerEntry.create({
        data: {
          walletId: wallet.id,
          transactionId: transaction.id,
          entryType: 'DEPOSIT',
          direction: 'CREDIT',
          amount: body.amount,
          balanceBefore: isUsd ? wallet.usdBalance : wallet.balance,
          balanceAfter: isUsd ? updatedWallet.usdBalance : updatedWallet.balance,
          description: description || 'Depot wallet',
          metadata: JSON.stringify({ source, agentName, agentCommission, currency: body.currency ?? 'CDF' }),
        },
      });

      return transaction;
    });

    // Inbox + FCM — confirm deposit to user (non-blocking)
    const depositUser = await this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true, fcmToken: true } });
    const depCurrency = isUsd ? 'USD' : 'CDF';
    const depAmtFmt = isUsd ? `$${body.amount.toFixed(2)}` : `${body.amount.toLocaleString()} CDF`;
    const depTitle = 'Dépôt confirmé';
    const depBody = `${depAmtFmt} ont été crédités sur votre compte.`;
    this.inbox.push(userId, 'CREDIT', depTitle, depBody, { txId: confirmedDeposit.id, amount: body.amount, source: body.source, currency: depCurrency }).catch(() => undefined);
    if (depositUser?.fcmToken) {
      this.fcm.send({ token: depositUser.fcmToken, title: depTitle, body: depBody, data: { type: 'DEPOSIT_SUCCESS', txId: confirmedDeposit.id } }).catch(() => {});
    }
    if (depositUser?.phone) {
      this.sms.send(depositUser.phone, `MBONGO: +${depAmtFmt} credite sur votre compte.`).catch(() => {});
    }

    return this.serializeTransaction(confirmedDeposit);
  }

  // ── CinetPay Checkout ─────────────────────────────────────────────────────

  async createCinetpayDeposit(
    userId: string,
    body: { amount: number; currency?: string; description?: string },
  ) {
    if (!this.cinetpay?.isConfigured()) {
      throw new BadRequestException('CinetPay non configuré — vérifiez CINETPAY_API_KEY et CINETPAY_API_PASSWORD');
    }

    const feeRule = await this.loadFeeRule('add-money');
    this.assertAmountWithin(body.amount, feeRule.maxAmount);

    const currency = body.currency ?? 'CDF';
    const description = body.description?.trim() || 'Dépôt MBONGO';
    const fee = this.calculateFee(body.amount, feeRule);
    const cinetpayTxId = this.cinetpay.generateTransactionId();

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Utilisateur introuvable');

    // Crée la transaction en attente avec le cinetpayTxId comme référence
    const tx = await this.prisma.transaction.create({
      data: {
        type: 'DEPOSIT_CINETPAY',
        status: 'PENDING',
        amount: body.amount,
        fee,
        receiverId: userId,
        reference: cinetpayTxId,
        metadata: JSON.stringify({ source: 'CinetPay', currency, description, cinetpayTxId }),
      },
    });

    // Appel API CinetPay pour créer la session de paiement
    let checkout: Awaited<ReturnType<typeof this.cinetpay.initiateCheckout>>;
    try {
      checkout = await this.cinetpay!.initiateCheckout({
        transactionId: cinetpayTxId,
        amount: body.amount,
        currency,
        description,
        customerName: user.name?.split(' ')[0],
        customerSurname: user.name?.split(' ').slice(1).join(' ') || user.name,
        customerPhone: user.phone,
        customerEmail: user.email ?? undefined,
      });
    } catch (err) {
      // Annuler la transaction PENDING si CinetPay refuse
      await this.prisma.transaction.delete({ where: { id: tx.id } }).catch(() => {});
      throw err;
    }

    // Stocke le notifyToken pour validation ultérieure du webhook
    if (checkout.notifyToken) {
      await this.prisma.transaction.update({
        where: { id: tx.id },
        data: { metadata: JSON.stringify({ source: 'CinetPay', currency, description, cinetpayTxId, notifyToken: checkout.notifyToken }) },
      });
    }

    // Notif: paiement en attente
    this.inbox.push(userId, 'SYSTEM', 'Paiement CinetPay en cours',
      'Complétez le paiement sur la page CinetPay. Votre compte sera crédité automatiquement.',
      { txId: tx.id, cinetpayTxId },
    ).catch(() => {});

    if (user.fcmToken) {
      this.fcm.send({
        token: user.fcmToken,
        title: 'Paiement CinetPay en attente',
        body: 'Ouvrez le lien pour finaliser votre dépôt.',
        data: { type: 'DEPOSIT_PENDING', txId: tx.id },
      }).catch(() => {});
    }

    return {
      ...this.serializeTransaction(tx),
      paymentUrl: checkout.paymentUrl,
      paymentToken: checkout.paymentToken,
      pendingConfirmation: true,
      message: 'Complétez le paiement sur la page CinetPay. Votre compte sera crédité automatiquement.',
    };
  }

  // Appelé par CinetpayController lors de la réception du webhook (nouvelle API CinetPay)
  async confirmCinetpayDeposit(merchantTxId: string, incomingNotifyToken: string) {
    const tx = await this.prisma.transaction.findFirst({
      where: { reference: merchantTxId, type: 'DEPOSIT_CINETPAY', status: 'PENDING' },
    });

    if (!tx) {
      this.logger.warn(`[CINETPAY-WEBHOOK] Transaction PENDING introuvable pour ${merchantTxId}`);
      return;
    }

    const userId = tx.receiverId!;
    const meta = JSON.parse(tx.metadata ?? '{}') as Record<string, unknown>;
    const isUsd = (meta.currency as string) === 'USD';

    // Validation du notify_token pour authentifier la notification
    const storedToken = meta.notifyToken as string | undefined;
    if (storedToken && storedToken !== incomingNotifyToken) {
      this.logger.warn(`[CINETPAY-WEBHOOK] notify_token invalide pour ${merchantTxId}`);
      return;
    }

    // Toujours re-vérifier le statut réel auprès de CinetPay (règle de sécurité)
    let verifiedStatus: 'ACCEPTED' | 'PENDING' | 'FAILED' = 'PENDING';
    try {
      const verify = await this.cinetpay!.verifyPayment(merchantTxId);
      verifiedStatus = verify.status;
    } catch (e) {
      this.logger.error(`[CINETPAY-WEBHOOK] Erreur vérification: ${e}`);
      return;
    }

    if (verifiedStatus === 'FAILED') {
      await this.prisma.transaction.update({
        where: { id: tx.id },
        data: { status: 'FAILED', metadata: JSON.stringify({ ...meta, providerStatus: 'FAILED' }) },
      });
      this.inbox.push(userId, 'SYSTEM', 'Paiement CinetPay échoué',
        'Le paiement CinetPay a échoué. Aucun montant n\'a été prélevé.',
        { txId: tx.id },
      ).catch(() => {});
      return;
    }

    if (verifiedStatus !== 'ACCEPTED') {
      this.logger.warn(`[CINETPAY-WEBHOOK] Statut non final: ${verifiedStatus} pour ${merchantTxId}`);
      return;
    }

    // ACCEPTED — montant = tx.amount (l'API CinetPay ne retourne plus le montant dans verify)
    const verifiedAmount = tx.amount;

    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    if (!wallet) {
      this.logger.error(`[CINETPAY-WEBHOOK] Wallet introuvable pour userId=${userId}`);
      return;
    }

    await this.prisma.$transaction(async (prisma) => {
      const updatedWallet = await prisma.wallet.update({
        where: { id: wallet.id },
        data: isUsd
          ? { usdBalance: { increment: verifiedAmount } }
          : { balance: { increment: verifiedAmount } },
      });
      await prisma.transaction.update({
        where: { id: tx.id },
        data: {
          status: 'SUCCESS',
          amount: verifiedAmount,
          metadata: JSON.stringify({ ...meta, providerStatus: 'COMPLETED', settledAt: new Date().toISOString() }),
        },
      });
      await prisma.walletLedgerEntry.create({
        data: {
          walletId: wallet.id,
          transactionId: tx.id,
          entryType: 'DEPOSIT',
          direction: 'CREDIT',
          amount: verifiedAmount,
          balanceBefore: isUsd ? wallet.usdBalance : wallet.balance,
          balanceAfter: isUsd ? updatedWallet.usdBalance : updatedWallet.balance,
          description: 'Dépôt CinetPay confirmé',
          metadata: JSON.stringify({ source: 'CinetPay', currency: meta.currency ?? 'CDF' }),
        },
      });
    });

    const currency = (meta.currency as string) ?? 'CDF';
    const amtFmt = isUsd ? `$${verifiedAmount.toFixed(2)}` : `${verifiedAmount.toLocaleString()} CDF`;
    const notifBody = `${amtFmt} via CinetPay ont été crédités sur votre compte.`;

    this.inbox.push(userId, 'CREDIT', 'Dépôt CinetPay confirmé ✓', notifBody, {
      txId: tx.id, amount: verifiedAmount, currency,
    }).catch(() => {});

    const depUser = await this.prisma.user.findUnique({ where: { id: userId }, select: { fcmToken: true, phone: true } });
    if (depUser?.fcmToken) {
      this.fcm.send({
        token: depUser.fcmToken,
        title: 'Dépôt confirmé ✓',
        body: notifBody,
        data: { type: 'DEPOSIT_SUCCESS', txId: tx.id },
      }).catch(() => {});
    }
    if (depUser?.phone) {
      this.sms.send(depUser.phone, `MBONGO: +${amtFmt} credite via CinetPay.`).catch(() => {});
    }

    this.logger.log(`[CINETPAY-WEBHOOK] Wallet crédité userId=${userId} montant=${verifiedAmount} ${currency}`);
  }

  async createWithdrawal(body: CreateWithdrawalDto) {
    const userId = this.requireUserId(body.userId);
    const feeRule = await this.loadFeeRule('withdrawal');
    this.assertAmountWithin(body.amount, feeRule.maxAmount);
    const channel = body.channel.trim().toUpperCase();
    const reference = body.reference.trim();
    const phone = body.phone?.trim() ?? '';
    const idempotencyKey = this.normalizeIdempotencyKey(body.idempotencyKey);
    const existingTransaction = await this.findIdempotentTransaction(userId, idempotencyKey);
    if (existingTransaction) return this.serializeTransaction(existingTransaction);
    const cashAgent = await this.findActiveCashAgent(body.agentId);
    await this.assertAgentDailyLimit(cashAgent, 'CASH_OUT', body.amount);
    const agentName = cashAgent?.name ?? body.agentName?.trim() ?? '';
    const agentCommission = cashAgent ? this.calculateAgentCommission(body.amount, feeRule) : 0;

    if (!channel || !reference) {
      throw new BadRequestException('Canal et reference de retrait obligatoires');
    }

    if (this.isCashWithdrawalChannel(channel) && !agentName) {
      throw new BadRequestException('Nom du guichet ou agent obligatoire pour un retrait cash');
    }

    await this.assertKycApproved(userId);

    const wallet = await this.prisma.wallet.findUnique({
      where: { userId },
    });

    if (!wallet) {
      throw new NotFoundException('Wallet introuvable');
    }

    // Early UX check — atomic guard is inside $transaction via debitWallet
    if (wallet.balance < body.amount) {
      throw new BadRequestException('Solde insuffisant');
    }

    const beneficiary =
      phone.length > 0
        ? phone
        : agentName.length > 0
          ? agentName
          : reference;

    const fee = this.calculateFee(body.amount, feeRule);
    const metadata = {
      channel,
      reference,
      phone,
      agentId: cashAgent?.id,
      agentName,
      agentCommission,
      beneficiary,
      providerStatus: 'PENDING',
    };

    const pendingTransaction = await this.prisma.transaction.create({
      data: {
        type: `WITHDRAW:${channel}`,
        status: 'PENDING',
        amount: body.amount,
        fee,
        idempotencyKey: idempotencyKey ?? undefined,
        senderId: userId,
        agentId: cashAgent?.id,
        reference: this.createReference('WDR'),
        metadata: JSON.stringify(metadata),
      },
    });

    if (this.shouldFailSandbox(metadata)) {
      const transaction = await this.prisma.transaction.update({
        where: { id: pendingTransaction.id },
        data: {
          status: 'FAILED',
          metadata: JSON.stringify({
            ...metadata,
            providerStatus: 'FAILED',
            failureReason: 'Sandbox provider refusal',
          }),
        },
      });

      return this.serializeTransaction(transaction);
    }

    const confirmedWithdrawal = await this.prisma.$transaction(async (tx) => {
      // Re-read inside transaction for consistent snapshot before debit
      const freshWallet = await tx.wallet.findUnique({ where: { id: wallet.id } });
      if (!freshWallet) throw new NotFoundException('Wallet introuvable');
      const updatedWallet = await this.debitWallet(tx, freshWallet, body.amount);

      const transaction = await tx.transaction.update({
        where: { id: pendingTransaction.id },
        data: {
          status: 'SUCCESS',
          metadata: JSON.stringify({
            ...metadata,
            providerStatus: 'SUCCESS',
            settledAt: new Date().toISOString(),
          }),
        },
      });

      if (cashAgent && agentCommission > 0) {
        await tx.cashAgent.update({
          where: { id: cashAgent.id },
          data: {
            commissionBalance: {
              increment: agentCommission,
            },
          },
        });
      }

      await tx.walletLedgerEntry.create({
        data: {
          walletId: wallet.id,
          transactionId: transaction.id,
          entryType: 'WITHDRAW',
          direction: 'DEBIT',
          amount: body.amount,
          balanceBefore: wallet.balance,
          balanceAfter: updatedWallet.balance,
          description: `${channel} - ${reference}`,
          metadata: JSON.stringify({
            phone,
            agentId: cashAgent?.id,
            agentName,
            agentCommission,
            beneficiary,
          }),
        },
      });

      return transaction;
    });

    // Inbox + FCM — confirm withdrawal to user (non-blocking)
    const withdrawUser = await this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true, fcmToken: true } });
    const wdTitle = 'Retrait effectué';
    const wdBody = `Retrait de ${body.amount.toLocaleString()} CDF traité avec succès.`;
    this.inbox.push(userId, 'DEBIT', wdTitle, wdBody, { txId: confirmedWithdrawal.id, amount: body.amount, channel: body.channel }).catch(() => undefined);
    if (withdrawUser?.fcmToken) {
      this.fcm.send({ token: withdrawUser.fcmToken, title: wdTitle, body: wdBody, data: { type: 'WITHDRAWAL_SUCCESS', txId: confirmedWithdrawal.id } }).catch(() => {});
    }
    if (withdrawUser?.phone) {
      this.sms.send(withdrawUser.phone, `MBONGO: -${body.amount.toLocaleString()} CDF retrait effectue. Ref ${confirmedWithdrawal.reference}`).catch(() => {});
    }

    return this.serializeTransaction(confirmedWithdrawal);
  }

  async createAirtimePurchase(body: CreateAirtimePurchaseDto) {
    const userId = this.requireUserId(body.userId);
    const feeRule = await this.loadFeeRule('airtime');
    const result = await this.createExpenseMovement({
      userId,
      amount: body.amount,
      feeRule,
      transactionType: `AIRTIME:${body.operatorName}`,
      entryType: 'AIRTIME',
      description: `Recharge ${body.operatorName} - ${body.phone}`,
      idempotencyKey: this.normalizeIdempotencyKey(body.idempotencyKey),
      metadata: {
        operatorName: body.operatorName,
        phone: body.phone,
      },
    });

    const txResult = result as unknown as { id: string; status: string };
    if (txResult.status === 'SUCCESS') {
      const airtimeTitle = 'Recharge effectuée';
      const airtimeBody = `Recharge ${body.operatorName} de ${body.amount.toLocaleString()} CDF traitée.`;
      this.inbox.push(userId, 'DEBIT', airtimeTitle, airtimeBody, { txId: txResult.id, amount: body.amount, operator: body.operatorName }).catch(() => undefined);
      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true, fcmToken: true } });
      if (user?.fcmToken) {
        this.fcm.send({ token: user.fcmToken, title: airtimeTitle, body: airtimeBody, data: { type: 'AIRTIME_SUCCESS', txId: txResult.id } }).catch(() => {});
      }
      if (user?.phone) {
        this.sms.send(user.phone, `MBONGO: Recharge ${body.operatorName} ${body.amount.toLocaleString()} CDF vers ${body.phone}.`).catch(() => {});
      }
    }
    return result;
  }

  async createTvPayment(body: CreateTvPaymentDto) {
    const userId = this.requireUserId(body.userId);
    const feeRule = await this.loadFeeRule('tv');
    const result = await this.createExpenseMovement({
      userId,
      amount: body.amount,
      feeRule,
      transactionType: `TV:${body.providerName}`,
      entryType: 'TV',
      description: `${body.providerName} - ${body.bouquetName} - ${body.subscriberId}`,
      idempotencyKey: this.normalizeIdempotencyKey(body.idempotencyKey),
      metadata: {
        providerName: body.providerName,
        bouquetName: body.bouquetName,
        subscriberId: body.subscriberId,
      },
    });

    const txResult = result as unknown as { id: string; status: string };
    if (txResult.status === 'SUCCESS') {
      const tvTitle = 'Abonnement TV payé';
      const tvBody = `Abonnement ${body.providerName} renouvelé avec succès.`;
      this.inbox.push(userId, 'DEBIT', tvTitle, tvBody, { txId: txResult.id, amount: body.amount, provider: body.providerName }).catch(() => undefined);
      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true, fcmToken: true } });
      if (user?.fcmToken) {
        this.fcm.send({ token: user.fcmToken, title: tvTitle, body: tvBody, data: { type: 'TV_PAYMENT_SUCCESS', txId: txResult.id } }).catch(() => {});
      }
      if (user?.phone) {
        this.sms.send(user.phone, `MBONGO: Abo ${body.providerName} ${body.amount.toLocaleString()} CDF confirme.`).catch(() => {});
      }
    }
    return result;
  }

  async createMerchantPayment(body: CreateMerchantPaymentDto) {
    const userId = this.requireUserId(body.userId);
    const feeRule = await this.loadFeeRule('merchant');
    return this.createExpenseMovement({
      userId,
      amount: body.amount,
      feeRule,
      transactionType: `MERCHANT:${body.method}`,
      entryType: 'MERCHANT_PAYMENT',
      description: `${body.merchant} - ${body.method}`,
      idempotencyKey: this.normalizeIdempotencyKey(body.idempotencyKey),
      metadata: {
        merchant: body.merchant,
        merchantId: body.merchantId ?? '',
        method: body.method,
        terminalLabel: body.terminalLabel ?? '',
        location: body.location ?? '',
      },
    });
  }

  async createBillPayment(body: CreateBillPaymentDto) {
    const userId = this.requireUserId(body.userId);
    const feeRule = await this.loadFeeRule('bill-pay');
    const result = await this.createExpenseMovement({
      userId,
      amount: body.amount,
      feeRule,
      transactionType: `BILL:${body.methodName}`,
      entryType: 'BILL_PAY',
      description: `${body.methodName} - ref: ${body.reference}`,
      idempotencyKey: this.normalizeIdempotencyKey(body.idempotencyKey),
      metadata: {
        methodId: body.methodId,
        methodName: body.methodName,
        reference: body.reference,
      },
    });

    // Inbox + FCM push confirmation — non-blocking
    const txResult = result as unknown as { id: string; status: string };
    if (txResult.status === 'SUCCESS') {
      const billTitle = 'Paiement effectué';
      const billBody = `Paiement ${body.methodName} traité avec succès.`;
      this.inbox.push(userId, 'DEBIT', billTitle, billBody, { txId: txResult.id, amount: body.amount, method: body.methodName }).catch(() => undefined);
      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true, fcmToken: true } });
      if (user?.fcmToken) {
        this.fcm.send({ token: user.fcmToken, title: billTitle, body: billBody, data: { type: 'BILL_PAYMENT_SUCCESS', txId: txResult.id } }).catch(() => {});
      }
      if (user?.phone) {
        this.sms.send(user.phone, `MBONGO: Paiement ${body.methodName} ${body.amount.toLocaleString()} CDF effectue.`).catch(() => {});
      }
    }

    return result;
  }

  async createInternationalTransfer(body: CreateInternationalTransferDto) {
    const senderId = this.requireUserId(body.senderId);
    await this.assertKycApproved(senderId);
    const idempotencyKey = this.normalizeIdempotencyKey(body.idempotencyKey);
    const existing = await this.findIdempotentTransaction(senderId, idempotencyKey);
    if (existing) return this.serializeTransaction(existing);

    const transaction = await this.prisma.transaction.create({
      data: {
        type: 'INTERNATIONAL_TRANSFER',
        status: 'PENDING',
        amount: body.amount,
        fee: 0,
        idempotencyKey: idempotencyKey ?? undefined,
        senderId,
        reference: this.createReference('INT'),
        metadata: JSON.stringify({
          beneficiary: body.beneficiary,
          country: body.country,
          reason: body.reason,
          providerStatus: 'PENDING_COMPLIANCE',
        }),
      },
    });
    return this.serializeTransaction(transaction);
  }

  async createMoneyRequest(body: CreateMoneyRequestDto) {
    const requesterId = this.requireUserId(body.requesterId);
    const idempotencyKey = this.normalizeIdempotencyKey(body.idempotencyKey);
    const existing = await this.findIdempotentTransaction(requesterId, idempotencyKey);
    if (existing) return this.serializeTransaction(existing);

    let targetUserId: string | undefined;
    if (body.targetId?.trim()) {
      targetUserId = body.targetId.trim();
    } else if (body.targetPhone?.trim()) {
      const user = await this.prisma.user.findUnique({ where: { phone: body.targetPhone.trim() } });
      if (user) targetUserId = user.id;
    }

    const transaction = await this.prisma.transaction.create({
      data: {
        type: 'MONEY_REQUEST',
        status: 'PENDING',
        amount: body.amount,
        fee: 0,
        idempotencyKey: idempotencyKey ?? undefined,
        senderId: requesterId,
        receiverId: targetUserId ?? undefined,
        reference: this.createReference('REQ'),
        metadata: JSON.stringify({
          reason: body.reason ?? '',
          channel: body.channel ?? 'Mbongo',
          targetPhone: body.targetPhone ?? '',
        }),
      },
    });

    if (targetUserId) {
      const [requesterUser, targetUser] = await Promise.all([
        this.prisma.user.findUnique({ where: { id: requesterId }, select: { name: true } }),
        this.prisma.user.findUnique({ where: { id: targetUserId }, select: { fcmToken: true } }),
      ]);
      const reqName = requesterUser?.name ?? 'Quelqu\'un';
      const amountFmt = body.amount.toLocaleString();
      const notifTitle = 'Demande d\'argent';
      const notifBody = `${reqName} vous demande ${amountFmt} CDF${body.reason ? ' — ' + body.reason : ''}`;
      this.inbox.push(targetUserId, 'MONEY_REQUEST', notifTitle, notifBody, { txId: transaction.id }).catch(() => undefined);
      if (targetUser?.fcmToken) {
        this.fcm.send({ token: targetUser.fcmToken, title: notifTitle, body: notifBody, data: { type: 'MONEY_REQUEST', txId: transaction.id } }).catch(() => {});
      }
    }

    return this.serializeTransaction(transaction);
  }

  async listPendingApprovals(userId: string) {
    const transactions = await this.prisma.transaction.findMany({
      where: {
        receiverId: userId,
        status: 'PENDING',
        type: 'MONEY_REQUEST',
      },
      orderBy: { createdAt: 'desc' },
    });
    return transactions.map((t) => this.serializeTransaction(t));
  }

  async processApproval(transactionId: string, userId: string, action: 'approve' | 'reject') {
    const transaction = await this.prisma.transaction.findUnique({ where: { id: transactionId } });
    if (!transaction || transaction.receiverId !== userId || transaction.status !== 'PENDING') {
      throw new BadRequestException('Approbation introuvable ou non autorisee');
    }

    if (action === 'reject') {
      const updated = await this.prisma.transaction.update({
        where: { id: transactionId },
        data: { status: 'FAILED' },
      });
      return this.serializeTransaction(updated);
    }

    const senderId = transaction.senderId!;
    const senderWallet = await this.prisma.wallet.findUnique({ where: { userId: userId } });
    if (!senderWallet || senderWallet.balance < transaction.amount) {
      throw new BadRequestException('Solde insuffisant');
    }

    return this.prisma.$transaction(async (tx) => {
      await this.debitWallet(tx, senderWallet, transaction.amount);
      const requesterWallet = await this.prisma.wallet.findUnique({ where: { userId: senderId } });
      if (requesterWallet) {
        await tx.wallet.update({
          where: { id: requesterWallet.id },
          data: { balance: { increment: transaction.amount } },
        });
      }
      const updated = await tx.transaction.update({
        where: { id: transactionId },
        data: { status: 'SUCCESS' },
      });
      return this.serializeTransaction(updated);
    });
  }

  private async resolveReceiverId(body: CreateTransferDto) {
    if ((body.receiverId?.trim().length ?? 0) > 0) {
      return body.receiverId!.trim();
    }

    if ((body.receiverPhone?.trim().length ?? 0) == 0) {
      throw new BadRequestException('Le beneficiaire est obligatoire');
    }

    const receiver = await this.prisma.user.findUnique({
      where: {
        phone: body.receiverPhone!.trim(),
      },
    });

    if (!receiver) {
      throw new NotFoundException('Aucun utilisateur Mbongo lie a ce numero');
    }

    return receiver.id;
  }

  private async createExpenseMovement(args: {
    userId: string;
    amount: number;
    feeRule: { maxAmount: number; fixedFee: number; percentFee: number };
    transactionType: string;
    entryType: string;
    description: string;
    idempotencyKey?: string;
    metadata: Record<string, string | undefined>;
  }) {
    this.assertAmountWithin(args.amount, args.feeRule.maxAmount);
    const { idempotencyKey } = args;
    const existingTransaction = await this.findIdempotentTransaction(args.userId, idempotencyKey);
    if (existingTransaction) return this.serializeTransaction(existingTransaction);

    await this.assertKycApproved(args.userId);

    const wallet = await this.prisma.wallet.findUnique({
      where: { userId: args.userId },
    });

    if (!wallet) {
      throw new NotFoundException('Wallet introuvable');
    }

    if (wallet.balance < args.amount) {
      throw new BadRequestException('Solde insuffisant');
    }

    const fee = this.calculateFee(args.amount, args.feeRule);
    const metadata = {
      ...args.metadata,
      providerStatus: 'PENDING',
    };

    const pendingTransaction = await this.prisma.transaction.create({
      data: {
        type: args.transactionType,
        status: 'PENDING',
        amount: args.amount,
        fee,
        idempotencyKey: idempotencyKey ?? undefined,
        senderId: args.userId,
        reference: this.createReference(args.entryType),
        metadata: JSON.stringify(metadata),
      },
    });

    if (this.shouldFailSandbox(metadata)) {
      const transaction = await this.prisma.transaction.update({
        where: { id: pendingTransaction.id },
        data: {
          status: 'FAILED',
          metadata: JSON.stringify({
            ...metadata,
            providerStatus: 'FAILED',
            failureReason: 'Sandbox provider refusal',
          }),
        },
      });

      return this.serializeTransaction(transaction);
    }

    return this.prisma.$transaction(async (tx) => {
      const freshWallet = await tx.wallet.findUnique({ where: { id: wallet.id } });
      if (!freshWallet) throw new NotFoundException('Wallet introuvable');
      const updatedWallet = await this.debitWallet(tx, freshWallet, args.amount);

      const transaction = await tx.transaction.update({
        where: { id: pendingTransaction.id },
        data: {
          status: 'SUCCESS',
          metadata: JSON.stringify({
            ...metadata,
            providerStatus: 'SUCCESS',
            settledAt: new Date().toISOString(),
          }),
        },
      });

      await tx.walletLedgerEntry.create({
        data: {
          walletId: wallet.id,
          transactionId: transaction.id,
          entryType: args.entryType,
          direction: 'DEBIT',
          amount: args.amount,
          balanceBefore: wallet.balance,
          balanceAfter: updatedWallet.balance,
          description: args.description,
          metadata: JSON.stringify(args.metadata),
        },
      });

      return this.serializeTransaction(transaction);
    });
  }

  private createReference(prefix: string) {
    return `MBG-${prefix}-${randomUUID().slice(0, 8).toUpperCase()}`;
  }

  private shouldFailSandbox(metadata: Record<string, unknown>) {
    return Object.values(metadata).some((value) =>
      typeof value === 'string' &&
      (value.toLowerCase().includes('fail') || value.toLowerCase().includes('echec')),
    );
  }

  private requireUserId(userId?: string) {
    if (!userId) {
      throw new BadRequestException('Utilisateur obligatoire');
    }

    return userId;
  }

  private normalizeIdempotencyKey(value?: string | null) {
    const clean = value?.trim().replace(/["\\]/g, '');
    return clean ? clean : undefined;
  }

  private findIdempotentTransaction(userId: string, idempotencyKey?: string) {
    if (!idempotencyKey) return null;

    return this.prisma.transaction.findFirst({
      where: {
        idempotencyKey,
        OR: [{ senderId: userId }, { receiverId: userId }],
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  private assertAmountWithin(amount: number, maxAmount: number) {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Montant invalide');
    }

    if (amount > maxAmount) {
      throw new BadRequestException(`Montant superieur au plafond autorise (${maxAmount})`);
    }
  }

  private isCashWithdrawalChannel(channel: string) {
    return ['CASH', 'AGENT', 'GUICHET'].includes(channel.toUpperCase());
  }

  private isCashDepositSource(source: string) {
    const normalized = source.toUpperCase();
    return ['CASH', 'AGENT', 'GUICHET', 'AGENT CASH'].includes(normalized);
  }

  private calculateAgentCommission(amount: number, rule: { agentFixedCommission: number; agentPercentCommission: number }) {
    const commission = rule.agentFixedCommission + amount * (rule.agentPercentCommission / 100);
    return Number(commission.toFixed(2));
  }

  private async findActiveCashAgent(agentId?: string | null) {
    const clean = agentId?.trim();
    if (!clean) return null;

    // Accept UUID id OR phone number
    const agent = await this.prisma.cashAgent.findFirst({
      where: { OR: [{ id: clean }, { phone: clean }] },
    });

    if (!agent) {
      throw new NotFoundException('Agent cash introuvable');
    }

    if (agent.status !== 'ACTIVE') {
      throw new BadRequestException('Agent cash suspendu');
    }

    return agent;
  }

  private async assertAgentDailyLimit(
    agent: { id: string; dailyCashInLimit: number; dailyCashOutLimit: number } | null,
    operation: 'CASH_IN' | 'CASH_OUT',
    amount: number,
  ) {
    if (!agent) return;

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const aggregate = await this.prisma.transaction.aggregate({
      where: {
        agentId: agent.id,
        status: 'SUCCESS',
        type: {
          startsWith: operation === 'CASH_IN' ? 'DEPOSIT' : 'WITHDRAW',
        },
        createdAt: {
          gte: startOfDay,
        },
      },
      _sum: {
        amount: true,
      },
    });

    const currentVolume = aggregate._sum.amount ?? 0;
    const limit = operation === 'CASH_IN' ? agent.dailyCashInLimit : agent.dailyCashOutLimit;

    if (currentVolume + amount > limit) {
      throw new BadRequestException('Plafond journalier agent depasse');
    }
  }

  private async debitWallet(
    tx: {
      wallet: {
        updateMany: (args: {
          where: { id: string; balance: { gte: number } };
          data: { balance: { decrement: number } };
        }) => Promise<{ count: number }>;
        findUnique: (args: { where: { id: string } }) => Promise<{ balance: number } | null>;
      };
    },
    wallet: { id: string; balance: number },
    amount: number,
  ) {
    const debit = await tx.wallet.updateMany({
      where: {
        id: wallet.id,
        balance: { gte: amount },
      },
      data: {
        balance: {
          decrement: amount,
        },
      },
    });

    if (debit.count !== 1) {
      throw new BadRequestException('Solde insuffisant');
    }

    const updatedWallet = await tx.wallet.findUnique({
      where: { id: wallet.id },
    });

    if (!updatedWallet) {
      throw new NotFoundException('Wallet introuvable');
    }

    return updatedWallet;
  }

  private async assertKycApproved(userId: string) {
    const latestSubmission = await this.prisma.kycSubmission.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: { status: true },
    });

    if (latestSubmission?.status !== 'APPROVED') {
      throw new BadRequestException('Verification KYC validee obligatoire pour cette operation');
    }
  }

  private serializeTransaction(transaction: {
    metadata?: string | null;
    createdAt?: Date | string;
    updatedAt?: Date | string;
    [key: string]: unknown;
  }) {
    return {
      ...transaction,
      metadata: this.parseJsonObject(transaction.metadata),
      createdAt: this.serializeDate(transaction.createdAt),
      updatedAt: this.serializeDate(transaction.updatedAt),
    };
  }

  private serializeDate(value?: Date | string) {
    if (!value) return value;
    return value instanceof Date ? value.toISOString() : value;
  }

  private parseJsonObject(value?: string | null): Record<string, unknown> {
    if (!value) return {};

    try {
      const parsed = JSON.parse(value) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  async transferWalletToAccount(userId: string, accountId: string, amount: number) {
    if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestException('Montant invalide');

    const [wallet, account] = await Promise.all([
      this.prisma.wallet.findUnique({ where: { userId } }),
      this.prisma.linkedBankAccount.findFirst({ where: { id: accountId, userId } }),
    ]);
    if (!wallet) throw new NotFoundException('Wallet introuvable');
    if (!account) throw new NotFoundException('Compte bancaire introuvable');
    if (wallet.balance < amount) throw new BadRequestException('Solde wallet insuffisant');

    const [tx] = await this.prisma.$transaction([
      this.prisma.transaction.create({
        data: {
          type: 'WALLET_TO_ACCOUNT',
          status: 'SUCCESS',
          amount,
          fee: 0,
          senderId: userId,
          reference: this.createReference('WTA'),
          metadata: JSON.stringify({ accountNumber: account.accountNumber, bankName: account.bankName }),
        },
      }),
      this.prisma.wallet.update({ where: { userId }, data: { balance: { decrement: amount } } }),
      this.prisma.linkedBankAccount.update({ where: { id: accountId }, data: { balance: { increment: amount } } }),
    ]);
    return this.serializeTransaction(tx);
  }

  async transferAccountToWallet(userId: string, accountId: string, amount: number) {
    if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestException('Montant invalide');

    const [wallet, account] = await Promise.all([
      this.prisma.wallet.findUnique({ where: { userId } }),
      this.prisma.linkedBankAccount.findFirst({ where: { id: accountId, userId } }),
    ]);
    if (!wallet) throw new NotFoundException('Wallet introuvable');
    if (!account) throw new NotFoundException('Compte bancaire introuvable');
    if (account.balance < amount) throw new BadRequestException('Solde compte insuffisant');

    const [tx] = await this.prisma.$transaction([
      this.prisma.transaction.create({
        data: {
          type: 'ACCOUNT_TO_WALLET',
          status: 'SUCCESS',
          amount,
          fee: 0,
          receiverId: userId,
          reference: this.createReference('ATW'),
          metadata: JSON.stringify({ accountNumber: account.accountNumber, bankName: account.bankName }),
        },
      }),
      this.prisma.linkedBankAccount.update({ where: { id: accountId }, data: { balance: { decrement: amount } } }),
      this.prisma.wallet.update({ where: { userId }, data: { balance: { increment: amount } } }),
    ]);
    return this.serializeTransaction(tx);
  }

  // ── Échange de devises ────────────────────────────────────────────────────
  async createExchange(body: { userId?: string; fromCurrency: string; toCurrency: string; amount: number; idempotencyKey?: string }) {
    const userId = this.requireUserId(body.userId);
    const from = body.fromCurrency.trim().toUpperCase();
    const to = body.toCurrency.trim().toUpperCase();

    if (from === to) throw new BadRequestException('Les devises source et cible doivent être différentes');

    const [fromCur, toCur] = await Promise.all([
      this.prisma.currency.findUnique({ where: { id: from } }),
      this.prisma.currency.findUnique({ where: { id: to } }),
    ]);

    if (!fromCur || !toCur) throw new NotFoundException('Devise introuvable');
    if (!fromCur.isEnabled || !toCur.isEnabled) throw new BadRequestException('Devise non disponible');

    await this.assertKycApproved(userId);

    const idempotencyKey = this.normalizeIdempotencyKey(body.idempotencyKey);
    const existing = await this.findIdempotentTransaction(userId, idempotencyKey);
    if (existing) return this.serializeTransaction(existing);

    // Taux : chaque currency.rate = "unités de cette devise pour 1 USD"
    // from → USD → to
    const amountInUsd = body.amount / fromCur.rate;
    const convertedAmount = Number((amountInUsd * toCur.rate).toFixed(2));
    const appliedRate = Number((toCur.rate / fromCur.rate).toFixed(6));

    // Le wallet est en CDF — le débit s'effectue en CDF
    const cdfRate = (await this.prisma.currency.findUnique({ where: { id: 'CDF' } }))?.rate ?? 2800;
    const cdfDebit = from === 'CDF'
      ? body.amount
      : Number((amountInUsd * cdfRate).toFixed(2));

    const feeRule = await this.loadFeeRule('transfer');
    const fee = this.calculateFee(cdfDebit, feeRule);
    const totalDebit = Number((cdfDebit + fee).toFixed(2));

    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    if (!wallet) throw new NotFoundException('Wallet introuvable');
    if (wallet.balance < totalDebit) throw new BadRequestException('Solde insuffisant (montant + frais)');

    const createdTx = await this.prisma.$transaction(async (tx) => {
      const fresh = await tx.wallet.findUnique({ where: { id: wallet.id } });
      if (!fresh) throw new NotFoundException('Wallet introuvable');
      const updated = await this.debitWallet(tx, fresh, totalDebit);

      const transaction = await tx.transaction.create({
        data: {
          type: `EXCHANGE`,
          status: 'SUCCESS',
          amount: body.amount,
          fee,
          idempotencyKey: idempotencyKey ?? undefined,
          senderId: userId,
          reference: this.createReference('EXC'),
          currency: from,
          metadata: JSON.stringify({
            fromCurrency: from,
            toCurrency: to,
            fromAmount: body.amount,
            toAmount: convertedAmount,
            appliedRate,
          }),
        },
      });

      await tx.walletLedgerEntry.create({
        data: {
          walletId: wallet.id,
          transactionId: transaction.id,
          entryType: 'EXCHANGE',
          direction: 'DEBIT',
          amount: cdfDebit,
          balanceBefore: fresh.balance,
          balanceAfter: updated.balance,
          description: `Échange ${from} → ${to}`,
          metadata: JSON.stringify({ fromCurrency: from, toCurrency: to, convertedAmount }),
        },
      });

      return transaction;
    });

    return {
      ...this.serializeTransaction(createdTx),
      convertedAmount,
      fromCurrency: from,
      toCurrency: to,
      appliedRate,
    };
  }

  // ── Withdrawal codes (cardless cash) ────────────────────────────────────

  async generateWithdrawalCode(userId: string, body: CreateWithdrawalCodeDto) {
    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    if (!wallet) throw new NotFoundException('Wallet introuvable');
    if (wallet.balance < body.amount) throw new BadRequestException('Solde insuffisant');

    // Cancel any existing PENDING code for this user
    await this.prisma.withdrawalCode.updateMany({
      where: { userId, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });

    const code = String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000); // 2 hours

    const record = await this.prisma.withdrawalCode.create({
      data: {
        code,
        userId,
        amount: body.amount,
        currency: body.currency ?? 'CDF',
        expiresAt,
      },
    });

    // Envoyer le code par SMS + email (non bloquant)
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { phone: true, email: true, name: true, fcmToken: true },
    });
    const amtFmt = `${record.amount.toLocaleString()} ${record.currency}`;
    const recipientPhone = body.recipientPhone?.trim();
    const hasRecipient = !!recipientPhone;

    // SMS à l'émetteur (toujours)
    const senderSmsText = hasRecipient
      ? `MBONGO: Vous avez envoyé un code retrait de ${amtFmt} au ${recipientPhone}. Code: ${code}. Valide 2h.`
      : `MBONGO: Votre code retrait est ${code}. Montant: ${amtFmt}. Valide 2h. Ne le partagez JAMAIS.`;
    if (user?.phone) {
      this.sms.send(user.phone, senderSmsText).catch((e: Error) => this.logger.warn(`Withdrawal code SMS (sender) failed: ${e.message}`));
    }

    // SMS au destinataire (si numéro fourni)
    if (hasRecipient) {
      const recipientSmsText = `MBONGO: ${user?.name ?? 'Un utilisateur'} vous envoie ${amtFmt} en especes. Code DAB: ${code}. Valide 2h. Presentez ce code dans un DAB ou agent MBONGO.`;
      this.sms.send(recipientPhone!, recipientSmsText).catch((e: Error) => this.logger.warn(`Withdrawal code SMS (recipient) failed: ${e.message}`));
    }

    // Email à l'émetteur
    if (user?.email && this.brevoEmail) {
      this.brevoEmail.send({
        to: { email: user.email, name: user.name ?? '' },
        subject: `Code retrait MBONGO — ${amtFmt}`,
        htmlContent: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:32px"><h2 style="color:#C9A84C">Mbongo</h2><p>Bonjour ${user.name ?? 'Client'},</p><p>${hasRecipient ? `Vous avez généré un code retrait pour <strong>${recipientPhone}</strong>.` : 'Votre code retrait sans carte est :'}</p><div style="font-size:42px;font-weight:bold;letter-spacing:10px;color:#111;padding:20px;background:#f5f5f5;border-radius:8px;text-align:center">${code}</div><p>Montant : <strong>${amtFmt}</strong></p><p style="color:#c00;font-weight:bold">Ce code est valable 2 heures.</p><p style="color:#666;font-size:13px">L'équipe Mbongo</p></div>`,
        textContent: `Code retrait MBONGO : ${code} — Montant : ${amtFmt} — Valide 2h`,
      }).catch((e: Error) => this.logger.warn(`Withdrawal code email failed: ${e.message}`));
    }
    // FCM push
    if (user?.fcmToken) {
      this.fcm.send({ token: user.fcmToken, title: 'Code retrait généré', body: `Code ${code} — ${amtFmt} — valide 2h`, data: { type: 'WITHDRAWAL_CODE', code } }).catch(() => {});
    }
    // Inbox notification
    this.inbox.push(userId, 'DEBIT', 'Code retrait généré', `Code ${code} — ${amtFmt} — valide 2h${hasRecipient ? ` → ${recipientPhone}` : ''}`, { code, amount: record.amount }).catch(() => undefined);

    return {
      code: record.code,
      amount: record.amount,
      currency: record.currency,
      expiresAt: record.expiresAt,
    };
  }

  async redeemWithdrawalCode(body: RedeemWithdrawalCodeDto, agentUserId: string) {
    const record = await this.prisma.withdrawalCode.findUnique({ where: { code: body.code.trim() } });
    if (!record) throw new NotFoundException('Code introuvable ou invalide');
    if (record.status !== 'PENDING') throw new BadRequestException('Ce code a déjà été utilisé ou annulé');
    if (new Date() > record.expiresAt) {
      await this.prisma.withdrawalCode.update({ where: { id: record.id }, data: { status: 'EXPIRED' } });
      throw new BadRequestException('Ce code a expiré');
    }

    const wallet = await this.prisma.wallet.findUnique({ where: { userId: record.userId } });
    if (!wallet || wallet.balance < record.amount) throw new BadRequestException('Solde insuffisant');

    const agentUser = await this.prisma.user.findUnique({ where: { id: agentUserId }, select: { phone: true, name: true } });
    const reference = this.createReference('WDC');

    await this.prisma.$transaction([
      this.prisma.wallet.update({
        where: { id: wallet.id },
        data: { balance: { decrement: record.amount } },
      }),
      this.prisma.transaction.create({
        data: {
          senderId: record.userId,
          type: 'WITHDRAWAL',
          status: 'SUCCESS',
          amount: record.amount,
          currency: record.currency,
          reference,
          metadata: JSON.stringify({
            source: 'withdrawal_code',
            code: record.code,
            agentPhone: agentUser?.phone ?? body.agentPhone ?? '',
          }),
        },
      }),
      this.prisma.withdrawalCode.update({
        where: { id: record.id },
        data: { status: 'USED', usedAt: new Date(), usedByAgent: agentUser?.phone ?? body.agentPhone },
      }),
    ]);

    return { success: true, amount: record.amount, currency: record.currency, reference };
  }

  async getMyWithdrawalCodes(userId: string) {
    const codes = await this.prisma.withdrawalCode.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return { data: codes };
  }
}
