import { decimal, type MoneyValue } from '../common/money';
import { cadecoreUnavailable } from '../core-banking/cadecore-core-banking.adapter';
import { Prisma } from '@prisma/client';
import { ExchangeService } from '../exchange/exchange.service';
import { MerchantSettlementService } from './merchant-settlement.service';
import { MerchantPaymentQuoteDto } from './dto/create-merchant-payment.dto';
import { readExchangeRates } from '../exchange/exchange-rates';
import { communityFee, communityFeePolicy } from '../common/community-fees';
import { balanceField, financialTransaction, positiveAmount } from '../common/financial-transaction';
import { requireCashAgent, requireApprovedBusinessForPhone } from '../common/business-access';
import { isProductionLike } from '../config/runtime-config';
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID, randomInt, timingSafeEqual } from 'crypto';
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
import { CinetpayCheckout } from './cinetpay-checkout.service';
import { cashQuote, cashQuoteResponse, confirmCashFee } from '../common/cash-fees';
import { CinetpayDepositDto } from './dto/cash-quote.dto';
import { AgentCashDepositDto } from './dto/agent-cash-deposit.dto';
import { assertCashLimit } from '../common/agent-cash-limit';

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
      where: { id: feeId },
    });
    if (dbFee?.isActive === false) throw new BadRequestException('Ce service est désactivé dans la tarification');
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

  private calculateFee(amount: number, rule: { fixedFee: MoneyValue; percentFee: MoneyValue }) {
    if (decimal(rule.fixedFee).isNegative() || decimal(rule.percentFee).isNegative()) throw new BadRequestException('Règle de frais invalide');
    return decimal(rule.fixedFee).plus(decimal(amount).times(rule.percentFee).div(100)).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toNumber();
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
      // A money request stores the requester as sender and the payer as
      // receiver. The resulting money movement runs in the opposite direction.
      const isCredit = !!userId && (t.type === 'MONEY_REQUEST' ? t.senderId === userId : t.receiverId === userId);
      const sender = t.senderId ? (userMap.get(t.senderId) ?? null) : null;
      const receiver = t.receiverId ? (userMap.get(t.receiverId) ?? null) : null;
      const counterparty = t.senderId === userId ? receiver : sender;
      const counterpartyName = counterparty?.name ?? null;
      const counterpartyPhone = counterparty?.phone ?? null;
      return {
        ...this.serializeTransaction(t),
        senderName: sender?.name ?? null,
        receiverName: receiver?.name ?? null,
        counterpartyName,
        counterpartyPhone,
        isCredit,
        ...(t.type === 'SAVINGS_DEPOSIT' ? { description: 'Dépôt dans votre épargne' }
          : t.type === 'SAVINGS_WITHDRAW' ? { description: 'Retrait de votre épargne' } : {}),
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
    const field = balanceField(txCurrency);
    // Fee rules and limits are expressed in CDF; settlement remains in the selected currency.
    let cdfAmount = body.amount;
    let cdfRate = 1;
    if (txCurrency === 'USD') {
      const rateRow = await this.prisma.currency.findUnique({ where: { id: 'CDF' } });
      cdfRate = (await readExchangeRates(this.prisma)).referenceRate;
      if (!Number.isFinite(cdfRate) || cdfRate <= 0 || !rateRow?.isEnabled) throw new BadRequestException('Taux de change indisponible');
      cdfAmount = Number((body.amount * cdfRate).toFixed(2));
    }

    this.assertAmountWithin(cdfAmount, feeRule.maxAmount);
    const fee = Number((this.calculateFee(cdfAmount, feeRule) / cdfRate).toFixed(2));
    const totalDebit = decimal(body.amount).plus(fee).toNumber();

    // Early UX check — the atomic guard is inside the $transaction via debitWallet
    if (decimal(senderWallet[field]).lessThan(totalDebit)) {
      throw new BadRequestException('Solde insuffisant (montant + frais)');
    }

    const createdTx = await this.prisma.$transaction(async (tx) => {
      // Re-read sender wallet inside transaction for a consistent snapshot
      const freshSenderWallet = await tx.wallet.findUnique({ where: { id: senderWallet.id } });
      if (!freshSenderWallet) throw new NotFoundException('Wallet emetteur introuvable');
      // Débiter montant + frais (en CDF) de l'expéditeur
      const updatedSenderWallet = await this.debitWallet(tx, freshSenderWallet, totalDebit, txCurrency);

      const updatedReceiverWallet = await tx.wallet.update({
        where: { id: receiverWallet.id },
        data: {
          [field]: {
            increment: body.amount,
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
            amount: totalDebit,
            balanceBefore: decimal(updatedSenderWallet[field]).plus(totalDebit),
            balanceAfter: updatedSenderWallet[field],
            description: body.description?.trim() ?? 'Transfert sortant',
            metadata: JSON.stringify({ receiverId: receiverUserId, currency: txCurrency, fee }),
          },
          {
            walletId: receiverWallet.id,
            transactionId: transaction.id,
            entryType: 'TRANSFER',
            direction: 'CREDIT',
            amount: body.amount,
            balanceBefore: decimal(updatedReceiverWallet[field]).minus(body.amount),
            balanceAfter: updatedReceiverWallet[field],
            description: body.description?.trim() ?? 'Transfert entrant',
            metadata: JSON.stringify({ senderId, currency: txCurrency }),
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
    await this.inbox.push(senderId, 'TRANSFER_OUT', outTitle, outBody, { txId: createdTx.id, amount: body.amount }).catch(() => undefined);
    if (senderUser?.fcmToken) {
      await this.fcm.send({ token: senderUser.fcmToken, title: outTitle, body: outBody, data: { type: 'TRANSFER_OUT', txId: createdTx.id } }).catch(() => {});
    }
    if (senderUser?.phone) {
      this.sms.send(senderUser.phone, `MBONGO: -${amountFmt} ${txCurrency} vers ${receiverUser?.name ?? 'beneficiaire'}. Ref ${createdTx.reference}`).catch(() => {});
    }

    // Receveur — TRANSFER_IN
    const inTitle = 'Virement reçu';
    const inBody = `${senderUser?.name ?? 'Un utilisateur'} vous a envoyé ${amountFmt} ${txCurrency}${cdfFmt}`;
    await this.inbox.push(receiverUserId, 'TRANSFER_IN', inTitle, inBody, { txId: createdTx.id, amount: body.amount }).catch(() => undefined);
    if (receiverUser?.fcmToken) {
      await this.fcm.send({ token: receiverUser.fcmToken, title: inTitle, body: inBody, data: { type: 'TRANSFER_IN', txId: createdTx.id } }).catch(() => {});
    }
    if (receiverUser?.phone) {
      this.sms.send(receiverUser.phone, `MBONGO: +${amountFmt} ${txCurrency} de ${senderUser?.name ?? 'expediteur'}. Ref ${createdTx.reference}`).catch(() => {});
    }

    return this.serializeTransaction(createdTx);
  }

  async agentCashDeposit(agentUserId: string, body: AgentCashDepositDto) {
    if (body.cashReceived !== true || !body.idempotencyKey?.trim()) throw new BadRequestException('Confirmez les espèces reçues et la référence de la demande');
    const result = await financialTransaction(this.prisma, async tx => {
      const agent = await requireCashAgent(tx, agentUserId);
      const customer = await tx.user.findUnique({ where: { phone: body.phone.trim() } });
      if (!customer || customer.status !== 'ACTIVE' || customer.id === agentUserId) throw new BadRequestException('Client actif distinct de l’agent obligatoire');
      for (const id of [agentUserId, customer.id]) {
        const kyc = await tx.kycSubmission.findFirst({ where: { userId: id }, orderBy: { createdAt: 'desc' }, select: { status: true } });
        if (kyc?.status !== 'APPROVED') throw new BadRequestException('KYC approuvé obligatoire pour le client et l’agent');
      }
      const idempotencyKey = `agent-deposit:${agentUserId}:${body.idempotencyKey.trim()}`;
      const existing = await tx.transaction.findUnique({ where: { idempotencyKey } });
      if (existing) {
        if (existing.receiverId !== customer.id || existing.currency !== body.currency || !existing.amount.equals(body.amount) || this.parseJsonObject(existing.metadata).description !== (body.description?.trim() ?? '')) throw new BadRequestException('Cette clé correspond à un autre dépôt');
        confirmCashFee(existing.fee, body.expectedFee);
        return { transaction: existing, replayed: true };
      }
      const quote = await cashQuote(tx, 'add-money', body.amount, body.currency, true);
      confirmCashFee(quote.fee, body.expectedFee);
      await assertCashLimit(tx, agent, 'DEPOSIT', quote.amount, body.currency);
      const field = balanceField(body.currency);
      const source = await tx.wallet.findUniqueOrThrow({ where: { userId: agentUserId } });
      const target = await tx.wallet.findUniqueOrThrow({ where: { userId: customer.id } });
      const debit = await tx.wallet.updateMany({ where: { id: source.id, [field]: { gte: quote.total } }, data: { [field]: { decrement: quote.total } } });
      if (debit.count !== 1) throw new BadRequestException('Solde agent insuffisant pour le montant et les frais');
      const credited = await tx.wallet.update({ where: { id: target.id }, data: { [field]: { increment: quote.amount } } });
      const transaction = await tx.transaction.create({ data: { type: 'DEPOSIT_AGENT', status: 'SUCCESS', senderId: agentUserId, receiverId: customer.id,
        agentId: agent.id, amount: quote.amount, fee: quote.fee, currency: body.currency, reference: this.createReference('DAC'), idempotencyKey,
        metadata: JSON.stringify({ source: 'agent_cash', description: body.description?.trim() ?? '', cashReceived: true, totalPaid: quote.total.toNumber(), agentCommission: quote.agentCommissionCdf.toNumber(), agentCommissionCurrency: 'CDF', commissionReferenceRate: quote.referenceRate.toNumber() }) } });
      await tx.walletLedgerEntry.createMany({ data: [
        { walletId: source.id, transactionId: transaction.id, entryType: 'AGENT_CASH_IN', direction: 'DEBIT', amount: quote.total, balanceBefore: source[field], balanceAfter: decimal(source[field]).minus(quote.total), metadata: JSON.stringify({ currency: body.currency }) },
        { walletId: target.id, transactionId: transaction.id, entryType: 'DEPOSIT', direction: 'CREDIT', amount: quote.amount, balanceBefore: target[field], balanceAfter: credited[field], metadata: JSON.stringify({ currency: body.currency }) },
      ] });
      await tx.cashAgent.update({ where: { id: agent.id }, data: { commissionBalance: { increment: quote.agentCommissionCdf } } });
      return { transaction, replayed: false };
    }, true);
    if (!result.replayed) await this.inbox.push(result.transaction.receiverId!, 'CREDIT', 'Dépôt agent confirmé', `${body.amount} ${body.currency} crédités. Référence ${result.transaction.reference}`, { txId: result.transaction.id }).catch(() => undefined);
    return { ...this.serializeTransaction(result.transaction), replayed: result.replayed };
  }

  async createDeposit(body: CreateDepositDto) {
    if (isProductionLike()) throw new BadRequestException('Ce canal de dépôt direct n’est pas connecté. Utilisez un dépôt confirmé par le prestataire ou par un agent habilité.');
    const userId = this.requireUserId(body.userId);
    const source = body.source?.trim() || 'MBONGO';
    const description = body.description?.trim() ?? '';
    const currency = body.currency ?? 'CDF';
    const key = body.idempotencyKey?.trim() ? `deposit:${userId}:${body.idempotencyKey.trim()}` : undefined;
    const cashAgent = await this.findActiveCashAgent(body.agentId);
    if (this.isCashDepositSource(source) && !cashAgent) throw new BadRequestException('Agent cash actif obligatoire pour un depot cash');
    await this.assertAgentDailyLimit(cashAgent, 'CASH_IN', body.amount);
    const isUsd = currency === 'USD';
    const result = await financialTransaction(this.prisma, async tx => {
      if (key) {
        const existing = await tx.transaction.findUnique({ where: { idempotencyKey: key } });
        if (existing) {
          const meta = this.parseJsonObject(existing.metadata);
          if (existing.receiverId !== userId || !existing.type.startsWith('DEPOSIT') || !existing.amount.equals(body.amount) || existing.currency !== currency || meta.source !== source || meta.description !== description || existing.agentId !== (cashAgent?.id ?? null))
            throw new BadRequestException('Cette cle correspond a un autre depot');
          confirmCashFee(existing.fee, body.expectedFee);
          return { transaction: existing, replayed: true };
        }
      }
      const quote = await cashQuote(tx, 'add-money', body.amount, currency, !!cashAgent);
      confirmCashFee(quote.fee, body.expectedFee);
      const wallet = await tx.wallet.findUnique({ where: { userId } });
      if (!wallet) throw new NotFoundException('Wallet introuvable');
      const metadata = { source, description, currency, simulated: true, feeMode: 'ADDED_TO_DEPOSIT',
        totalPaid: quote.total.toNumber(), agentId: cashAgent?.id, agentName: cashAgent?.name ?? '',
        agentCommission: quote.agentCommissionCdf.toNumber(), agentCommissionCurrency: 'CDF', commissionReferenceRate: quote.referenceRate.toNumber() };
      const failed = this.shouldFailSandbox(metadata);
      const transaction = await tx.transaction.create({ data: {
        type: description ? `DEPOSIT:${description}` : 'DEPOSIT', status: failed ? 'FAILED' : 'SUCCESS',
        amount: quote.amount, fee: quote.fee, currency, idempotencyKey: key, receiverId: userId, agentId: cashAgent?.id,
        reference: this.createReference('DEP'), metadata: JSON.stringify({ ...metadata, feeCollected: !failed,
          providerStatus: failed ? 'FAILED' : 'SUCCESS' }),
      } });
      if (failed) return { transaction, replayed: false };
      const field = balanceField(currency);
      const updated = await tx.wallet.update({ where: { id: wallet.id }, data: { [field]: { increment: quote.amount } } });
      if (cashAgent && quote.agentCommissionCdf.greaterThan(0)) await tx.cashAgent.update({ where: { id: cashAgent.id },
        data: { commissionBalance: { increment: quote.agentCommissionCdf } } });
      await tx.walletLedgerEntry.create({ data: { walletId: wallet.id, transactionId: transaction.id, entryType: 'DEPOSIT',
        direction: 'CREDIT', amount: quote.amount, balanceBefore: wallet[field], balanceAfter: updated[field],
        description: description || 'Depot wallet', metadata: JSON.stringify(metadata) } });
      return { transaction, replayed: false };
    }, true);
    const confirmedDeposit = result.transaction;
    if (result.replayed || confirmedDeposit.status !== 'SUCCESS') return this.serializeTransaction(confirmedDeposit);

    // Inbox + FCM — confirm deposit to user (non-blocking)
    const depositUser = await this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true, fcmToken: true } });
    const depCurrency = isUsd ? 'USD' : 'CDF';
    const depAmtFmt = isUsd ? `$${body.amount.toFixed(2)}` : `${body.amount.toLocaleString()} CDF`;
    const depTitle = 'Dépôt confirmé';
    const depBody = `${depAmtFmt} ont été crédités sur votre compte.`;
    await this.inbox.push(userId, 'CREDIT', depTitle, depBody, { txId: confirmedDeposit.id, amount: body.amount, source: body.source, currency: depCurrency }).catch(() => undefined);
    if (depositUser?.fcmToken) {
      await this.fcm.send({ token: depositUser.fcmToken, title: depTitle, body: depBody, data: { type: 'DEPOSIT_SUCCESS', txId: confirmedDeposit.id } }).catch(() => {});
    }
    if (depositUser?.phone) {
      this.sms.send(depositUser.phone, `MBONGO: +${depAmtFmt} credite sur votre compte.`).catch(() => {});
    }

    return this.serializeTransaction(confirmedDeposit);
  }

  // ── CinetPay Checkout ─────────────────────────────────────────────────────

  async quoteDeposit(amount: number, currency = 'CDF') {
    return cashQuoteResponse(await cashQuote(this.prisma, 'add-money', amount, currency));
  }

  async quoteWithdrawalCode(amount: number, currency = 'CDF') {
    return cashQuoteResponse(await cashQuote(this.prisma, 'withdrawal', amount, currency, true));
  }

  async createCinetpayDeposit(userId: string, body: CinetpayDepositDto) {
    if (isProductionLike() && process.env.CINETPAY_SETTLEMENT_VERIFIED !== 'true') {
      throw new ServiceUnavailableException('Dépôts fournisseur indisponibles : validation du règlement requise');
    }
    if (!this.cinetpay?.isConfigured()) {
      throw new BadRequestException('CinetPay non configuré — vérifiez CINETPAY_API_KEY et CINETPAY_API_PASSWORD');
    }

    return new CinetpayCheckout(this.prisma, this.cinetpay, this.inbox).start(userId, body);
  }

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
    const feeCollected = meta.feeMode === 'ADDED_TO_DEPOSIT';

    // Validation du notify_token pour authentifier la notification
    const storedToken = meta.notifyToken as string | undefined;
    if (!storedToken || !incomingNotifyToken || Buffer.byteLength(storedToken) !== Buffer.byteLength(incomingNotifyToken) ||
      !timingSafeEqual(Buffer.from(storedToken), Buffer.from(incomingNotifyToken))) {
      this.logger.warn(`[CINETPAY-WEBHOOK] notify_token invalide pour ${merchantTxId}`);
      return;
    }

    // Toujours re-vérifier le statut réel auprès de CinetPay (règle de sécurité)
    const expectedProviderAmount = feeCollected ? decimal(tx.amount).plus(tx.fee) : decimal(tx.amount);
    let verifiedStatus: 'ACCEPTED' | 'PENDING' | 'FAILED' = 'PENDING';
    try {
      const verify = await this.cinetpay!.verifyPayment(merchantTxId);
      verifiedStatus = verify.status;
      if (verifiedStatus === 'ACCEPTED' && (verify.transactionId !== merchantTxId ||
        !Number.isFinite(verify.amount) || verify.amount !== expectedProviderAmount.toNumber() || verify.currency !== meta.currency)) {
        this.logger.warn('Confirmation fournisseur incomplète ou incohérente : aucun crédit');
        return;
      }
    } catch (e) {
      this.logger.error(`[CINETPAY-WEBHOOK] Erreur vérification: ${e}`);
      return;
    }

    if (verifiedStatus === 'FAILED') {
      await this.prisma.transaction.updateMany({
        where: { id: tx.id, status: 'PENDING' },
        data: { status: 'FAILED', metadata: JSON.stringify({ ...meta, providerStatus: 'FAILED' }) },
      });
      await this.inbox.push(userId, 'SYSTEM', 'Paiement CinetPay échoué',
        'Le paiement CinetPay a échoué. Aucun montant n\'a été prélevé.',
        { txId: tx.id },
      ).catch(() => {});
      return;
    }

    if (verifiedStatus !== 'ACCEPTED') {
      this.logger.warn(`[CINETPAY-WEBHOOK] Statut non final: ${verifiedStatus} pour ${merchantTxId}`);
      return;
    }

    // ACCEPTED only after provider reference, amount and currency match.
    const verifiedAmount = tx.amount;

    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    if (!wallet) {
      this.logger.error(`[CINETPAY-WEBHOOK] Wallet introuvable pour userId=${userId}`);
      return;
    }

    const credited = await this.prisma.$transaction(async (prisma) => {
      const claim = await prisma.transaction.updateMany({ where: { id: tx.id, status: 'PENDING' }, data: { status: 'SUCCESS' } });
      if (claim.count !== 1) return false;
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
          metadata: JSON.stringify({ ...meta, feeCollected, providerStatus: 'COMPLETED', settledAt: new Date().toISOString() }),
        },
      });
      await prisma.walletLedgerEntry.create({
        data: {
          walletId: wallet.id,
          transactionId: tx.id,
          entryType: 'DEPOSIT',
          direction: 'CREDIT',
          amount: verifiedAmount,
          balanceBefore: decimal(isUsd ? updatedWallet.usdBalance : updatedWallet.balance).minus(verifiedAmount),
          balanceAfter: isUsd ? updatedWallet.usdBalance : updatedWallet.balance,
          description: 'Dépôt CinetPay confirmé',
          metadata: JSON.stringify({ source: 'CinetPay', currency: meta.currency ?? 'CDF' }),
        },
      });
      return true;
    });
    if (!credited) return;

    const currency = (meta.currency as string) ?? 'CDF';
    const amtFmt = isUsd ? `$${verifiedAmount.toFixed(2)}` : `${verifiedAmount.toLocaleString()} CDF`;
    const notifBody = `${amtFmt} via CinetPay ont été crédités sur votre compte.`;

    await this.inbox.push(userId, 'CREDIT', 'Dépôt CinetPay confirmé ✓', notifBody, {
      txId: tx.id, amount: verifiedAmount, currency,
    }).catch(() => {});

    const depUser = await this.prisma.user.findUnique({ where: { id: userId }, select: { fcmToken: true, phone: true } });
    if (depUser?.fcmToken) {
      await this.fcm.send({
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
    if (isProductionLike()) throw new BadRequestException('Le retrait Mobile Money ou ATM n’est pas connecté. Pour un retrait cash, utilisez un code auprès d’un agent Mbongo habilité.');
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
    if (decimal(wallet.balance).lessThan(body.amount)) {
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
      const updatedWallet = await this.debitWallet(tx, freshWallet, decimal(body.amount).plus(fee).toNumber());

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
          amount: decimal(body.amount).plus(fee).toNumber(),
          balanceBefore: freshWallet.balance,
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
    await this.inbox.push(userId, 'DEBIT', wdTitle, wdBody, { txId: confirmedWithdrawal.id, amount: body.amount, channel: body.channel }).catch(() => undefined);
    if (withdrawUser?.fcmToken) {
      await this.fcm.send({ token: withdrawUser.fcmToken, title: wdTitle, body: wdBody, data: { type: 'WITHDRAWAL_SUCCESS', txId: confirmedWithdrawal.id } }).catch(() => {});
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
      await this.inbox.push(userId, 'DEBIT', airtimeTitle, airtimeBody, { txId: txResult.id, amount: body.amount, operator: body.operatorName }).catch(() => undefined);
      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true, fcmToken: true } });
      if (user?.fcmToken) {
        await this.fcm.send({ token: user.fcmToken, title: airtimeTitle, body: airtimeBody, data: { type: 'AIRTIME_SUCCESS', txId: txResult.id } }).catch(() => {});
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
      await this.inbox.push(userId, 'DEBIT', tvTitle, tvBody, { txId: txResult.id, amount: body.amount, provider: body.providerName }).catch(() => undefined);
      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true, fcmToken: true } });
      if (user?.fcmToken) {
        await this.fcm.send({ token: user.fcmToken, title: tvTitle, body: tvBody, data: { type: 'TV_PAYMENT_SUCCESS', txId: txResult.id } }).catch(() => {});
      }
      if (user?.phone) {
        this.sms.send(user.phone, `MBONGO: Abo ${body.providerName} ${body.amount.toLocaleString()} CDF confirme.`).catch(() => {});
      }
    }
    return result;
  }

  async createMerchantPayment(body: CreateMerchantPaymentDto) {
    return new MerchantSettlementService(this.prisma).pay(body);
  }

  async quoteMerchantPayment(body: MerchantPaymentQuoteDto) {
    return new MerchantSettlementService(this.prisma).quote(body);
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
      await this.inbox.push(userId, 'DEBIT', billTitle, billBody, { txId: txResult.id, amount: body.amount, method: body.methodName }).catch(() => undefined);
      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true, fcmToken: true } });
      if (user?.fcmToken) {
        await this.fcm.send({ token: user.fcmToken, title: billTitle, body: billBody, data: { type: 'BILL_PAYMENT_SUCCESS', txId: txResult.id } }).catch(() => {});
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
    positiveAmount(body.amount);
    const currency = body.currency ?? 'CDF';
    balanceField(currency);
    if (body.channel && body.channel.toLowerCase() !== 'mbongo') throw new BadRequestException('Les demandes utilisent le numéro de téléphone MBONGO du destinataire.');
    const idempotencyKey = this.normalizeIdempotencyKey(body.idempotencyKey);

    let targetUserId: string | undefined;
    if (body.targetId?.trim()) {
      targetUserId = body.targetId.trim();
    } else if (body.targetPhone?.trim()) {
      const user = await this.prisma.user.findUnique({ where: { phone: body.targetPhone.trim().replace(/[\s().-]/g, '') } });
      if (user) targetUserId = user.id;
    }

    if (!targetUserId) throw new NotFoundException('Aucun compte MBONGO trouvé pour ce numéro.');
    if (targetUserId === requesterId) throw new BadRequestException('Vous ne pouvez pas vous envoyer une demande.');
    const recipient = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!recipient || recipient.status !== 'ACTIVE') throw new BadRequestException('Le destinataire ne peut pas recevoir de demande.');
    const requester = await this.prisma.user.findUnique({ where: { id: requesterId } });

    const result = await financialTransaction(this.prisma, async tx => {
      if (idempotencyKey) {
        const existing = await tx.transaction.findUnique({ where: { idempotencyKey } });
        if (existing) {
          const metadata = this.parseJsonObject(existing.metadata);
          if (existing.type !== 'MONEY_REQUEST' || existing.senderId !== requesterId || existing.receiverId !== targetUserId || !decimal(existing.amount).equals(body.amount) || existing.currency !== currency || metadata.reason !== (body.reason?.trim() ?? '')) throw new BadRequestException('Cette clé correspond à une autre demande');
          return { transaction: existing, replayed: true };
        }
      }
      const policy = await communityFeePolicy(tx, 'money-request', currency);
      const fee = communityFee(body.amount, policy);
      const transaction = await tx.transaction.create({
      data: {
        currency,
        type: 'MONEY_REQUEST',
        status: 'PENDING',
        amount: body.amount,
        fee,
        idempotencyKey: idempotencyKey ?? undefined,
        senderId: requesterId,
        receiverId: targetUserId ?? undefined,
        reference: this.createReference('REQ'),
        metadata: JSON.stringify({
          requesterName: requester?.name ?? '',
          requesterPhone: requester?.phone ?? '',
          targetName: recipient.name ?? '',
          reason: body.reason?.trim() ?? '',
          channel: 'Mbongo',
          targetPhone: body.targetPhone ?? '',
          feePercent: policy.percentFee.toNumber(),
          fixedFee: policy.fixedFee.toNumber(),
          feeBearer: 'PAYER',
        }),
      },
    });

      return { transaction, replayed: false };
    }, true);
    const transaction = result.transaction;
    if (result.replayed) return this.serializeTransaction(transaction);

    if (targetUserId) {
      const [requesterUser, targetUser] = await Promise.all([
        this.prisma.user.findUnique({ where: { id: requesterId }, select: { name: true } }),
        this.prisma.user.findUnique({ where: { id: targetUserId }, select: { fcmToken: true } }),
      ]);
      const reqName = requesterUser?.name ?? 'Quelqu\'un';
      const amountFmt = body.amount.toLocaleString();
      const notifTitle = 'Demande d\'argent';
      const notifBody = `${reqName} vous demande ${amountFmt} ${currency}${body.reason ? ' — ' + body.reason : ''}`;
      await this.inbox.push(targetUserId, 'MONEY_REQUEST', notifTitle, notifBody, { txId: transaction.id }).catch(() => undefined);
      if (targetUser?.fcmToken) {
        await this.fcm.send({ token: targetUser.fcmToken, title: notifTitle, body: notifBody, data: { type: 'MONEY_REQUEST', txId: transaction.id } }).catch(() => {});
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
    return transactions.map((t) => {
      const result = this.serializeTransaction(t);
      return { ...result, requesterName: result.metadata.requesterName, requesterPhone: result.metadata.requesterPhone, reason: result.metadata.reason };
    });
  }

  async listMoneyRequests(userId: string) {
    const rows = await this.prisma.transaction.findMany({
      where: { type: 'MONEY_REQUEST', OR: [{ senderId: userId }, { receiverId: userId }] },
      orderBy: { createdAt: 'desc' }, take: 100,
    });
    return rows.map(row => ({ ...this.serializeTransaction(row), direction: row.senderId === userId ? 'SENT' : 'RECEIVED' }));
  }

  async cancelMoneyRequest(id: string, userId: string) {
    return financialTransaction(this.prisma, async tx => {
      const request = await tx.transaction.findUnique({ where: { id } });
      if (!request || request.type !== 'MONEY_REQUEST' || request.senderId !== userId) throw new NotFoundException('Demande introuvable');
      const metadata = this.parseJsonObject(request.metadata);
      if (metadata.cancelled === true) return this.serializeTransaction(request);
      if (request.status !== 'PENDING') throw new BadRequestException('Cette demande a déjà été traitée');
      return this.serializeTransaction(await tx.transaction.update({ where: { id }, data: {
        status: 'FAILED', metadata: JSON.stringify({ ...metadata, cancelled: true }),
      } }));
    });
  }

  async processApproval(transactionId: string, userId: string, action: 'approve' | 'reject', expectedFee?: number) {
    if (!['approve', 'reject'].includes(action)) throw new BadRequestException('Décision invalide');
    if (action === 'approve') await this.assertKycApproved(userId);
    const result = await financialTransaction(this.prisma, async tx => {
      const transaction = await tx.transaction.findUnique({ where: { id: transactionId } });
      if (!transaction || transaction.type !== 'MONEY_REQUEST' || transaction.receiverId !== userId) {
        throw new BadRequestException('Approbation introuvable ou non autorisee');
      }
      const expectedStatus = action === 'approve' ? 'SUCCESS' : 'FAILED';
      if (transaction.status === expectedStatus) return { transaction, replayed: true };
      if (transaction.status !== 'PENDING') throw new BadRequestException('Cette demande a déjà été traitée');
      if (!transaction.senderId || transaction.senderId === userId) throw new BadRequestException('Demande invalide');
      positiveAmount(Number(transaction.amount));
      const fee = decimal(transaction.fee ?? 0);
      if (!fee.isFinite() || fee.isNegative()) throw new BadRequestException('Frais de demande invalides');
      if (action === 'approve' && (!fee.isZero() || expectedFee !== undefined) &&
          (!Number.isFinite(expectedFee) || !fee.equals(expectedFee!))) throw new BadRequestException('Confirmez les frais affichés avant de payer cette demande.');
      const totalDebit = decimal(transaction.amount).plus(fee);
      const claim = await tx.transaction.updateMany({ where: { id: transactionId, status: 'PENDING' }, data: { status: action === 'approve' ? 'SUCCESS' : 'FAILED' } });
      if (claim.count !== 1) throw new BadRequestException('Demande déjà traitée');
      if (action === 'approve') {
        const field = balanceField(transaction.currency);
        const payer = await tx.wallet.findUnique({ where: { userId } });
        const payee = await tx.wallet.findUnique({ where: { userId: transaction.senderId! } });
        if (!payer || !payee) throw new NotFoundException('Portefeuille introuvable');
        const debit = await tx.wallet.updateMany({ where: { id: payer.id, [field]: { gte: totalDebit } }, data: { [field]: { decrement: totalDebit } } });
        if (debit.count !== 1) throw new BadRequestException('Solde insuffisant');
        const credited = await tx.wallet.update({ where: { id: payee.id }, data: { [field]: { increment: transaction.amount } } });
        await tx.walletLedgerEntry.createMany({ data: [
          { walletId: payer.id, transactionId, entryType: 'MONEY_REQUEST', direction: 'DEBIT', amount: totalDebit,
            balanceBefore: payer[field], balanceAfter: decimal(payer[field]).minus(totalDebit), metadata: JSON.stringify({ currency: transaction.currency, fee }) },
          { walletId: payee.id, transactionId, entryType: 'MONEY_REQUEST', direction: 'CREDIT', amount: transaction.amount,
            balanceBefore: decimal(credited[field]).minus(transaction.amount), balanceAfter: credited[field], metadata: JSON.stringify({ currency: transaction.currency }) },
        ] });
      }
      return { transaction: await tx.transaction.findUniqueOrThrow({ where: { id: transactionId } }), replayed: false };
    });
    if (!result.replayed && action === 'approve' && result.transaction.senderId) {
      try {
        const text = `Votre wallet a reçu ${result.transaction.amount} ${result.transaction.currency}.`;
        await this.inbox.push(result.transaction.senderId, 'CREDIT', 'Demande payée', text, { txId: transactionId });
        const payee = await this.prisma.user.findUnique({ where: { id: result.transaction.senderId }, select: { fcmToken: true } });
        if (payee?.fcmToken) await this.fcm.send({ token: payee.fcmToken, title: 'Demande payée', body: text, data: { type: 'TRANSFER_RECEIVED', txId: transactionId } });
      } catch { this.logger.warn('Notification de demande payée indisponible ; le paiement reste confirmé'); }
    }
    return this.serializeTransaction(result.transaction);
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
    feeRule: { maxAmount: MoneyValue; fixedFee: MoneyValue; percentFee: MoneyValue };
    transactionType: string;
    entryType: string;
    description: string;
    idempotencyKey?: string;
    metadata: Record<string, string | undefined>;
  }) {
    if (isProductionLike()) throw new BadRequestException('Fournisseur de paiement non activé pour ce service');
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

    if (decimal(wallet.balance).lessThan(args.amount)) {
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
      const updatedWallet = await this.debitWallet(tx, freshWallet, decimal(args.amount).plus(fee).toNumber());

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
          amount: decimal(args.amount).plus(fee).toNumber(),
          balanceBefore: freshWallet.balance,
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

  private assertAmountWithin(amount: number, maxAmount: MoneyValue) {
    positiveAmount(amount);

    if (decimal(amount).greaterThan(maxAmount)) {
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

  private calculateAgentCommission(amount: number, rule: { agentFixedCommission: MoneyValue; agentPercentCommission: MoneyValue }) {
    if (decimal(rule.agentFixedCommission).isNegative() || decimal(rule.agentPercentCommission).isNegative()) throw new BadRequestException('Règle de commission invalide');
    return decimal(rule.agentFixedCommission).plus(decimal(amount).times(rule.agentPercentCommission).div(100)).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toNumber();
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
    agent: { id: string; dailyCashInLimit: MoneyValue; dailyCashOutLimit: MoneyValue } | null,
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

    if (decimal(currentVolume).plus(amount).greaterThan(limit)) {
      throw new BadRequestException('Plafond journalier agent depasse');
    }
  }

  private async debitWallet(tx: Prisma.TransactionClient, wallet: { id: string }, amount: number, currency = 'CDF') {
    const field = balanceField(currency);
    const debit = await tx.wallet.updateMany({ where: { id: wallet.id, [field]: { gte: amount } }, data: { [field]: { decrement: amount } } });
    if (debit.count !== 1) throw new BadRequestException('Solde insuffisant');
    const updatedWallet = await tx.wallet.findUnique({ where: { id: wallet.id } });
    if (!updatedWallet) throw new NotFoundException('Wallet introuvable');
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

  private serializeTransaction<T extends {
    metadata?: string | null;
    createdAt?: Date | string;
    updatedAt?: Date | string;
    [key: string]: unknown;
  }>(transaction: T) {
    const metadata = this.parseJsonObject(transaction.metadata);
    delete metadata.notifyToken;
    delete metadata.guestTokenHash;
    delete metadata.requestHash;
    if (transaction.type === 'PAYMENT_LINK_EXTERNAL') delete metadata.paymentUrl;
    return {
      ...transaction,
      amount: Number(transaction.amount),
      fee: Number(transaction.fee ?? 0),
      metadata,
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
    return this.transferLinkedAccount(userId, accountId, amount, true);
  }

  async transferAccountToWallet(userId: string, accountId: string, amount: number) {
    return this.transferLinkedAccount(userId, accountId, amount, false);
  }

  private async transferLinkedAccount(userId: string, accountId: string, amount: number, toBank: boolean) {
    if (process.env.CORE_BANKING_PROVIDER === 'cadecore') cadecoreUnavailable();
    if (isProductionLike()) throw new BadRequestException('Virements bancaires indisponibles : règlement non activé');
    positiveAmount(amount);
    await this.assertKycApproved(userId);
    return financialTransaction(this.prisma, async db => {
      const wallet = await db.wallet.findUnique({ where: { userId } });
      const account = await db.linkedBankAccount.findFirst({ where: { id: accountId, userId } });
      if (!wallet || !account) throw new NotFoundException('Compte introuvable');
      if (account.currency !== 'CDF') throw new BadRequestException('Seuls les comptes CDF sont disponibles dans cette simulation');
      const walletChange = await db.wallet.updateMany({ where: { userId, ...(toBank ? { balance: { gte: amount } } : {}) },
        data: { balance: toBank ? { decrement: amount } : { increment: amount } } });
      const accountChange = await db.linkedBankAccount.updateMany({ where: { id: accountId, userId, ...(!toBank ? { balance: { gte: amount } } : {}) },
        data: { balance: toBank ? { increment: amount } : { decrement: amount } } });
      if (walletChange.count !== 1 || accountChange.count !== 1) throw new BadRequestException('Solde insuffisant');
      const movement = await db.transaction.create({ data: {
        type: toBank ? 'WALLET_TO_ACCOUNT' : 'ACCOUNT_TO_WALLET', status: 'SUCCESS', amount, currency: 'CDF',
        ...(toBank ? { senderId: userId } : { receiverId: userId }), reference: this.createReference(toBank ? 'WTA' : 'ATW'),
        metadata: JSON.stringify({ accountNumber: account.accountNumber, bankName: account.bankName, simulated: true }),
      } });
      await db.walletLedgerEntry.create({ data: { walletId: wallet.id, transactionId: movement.id, entryType: movement.type,
        direction: toBank ? 'DEBIT' : 'CREDIT', amount, balanceBefore: wallet.balance,
        balanceAfter: decimal(wallet.balance).plus(toBank ? -amount : amount), metadata: JSON.stringify({ currency: 'CDF', simulated: true }) } });
      return { ...this.serializeTransaction(movement), simulated: true };
    });
  }

  async createExchange(body: { userId?: string; fromCurrency: string; toCurrency: string; amount: number; idempotencyKey?: string }) {
    const userId = this.requireUserId(body.userId);
    const from = body.fromCurrency.trim().toUpperCase();
    const to = body.toCurrency.trim().toUpperCase();
    if (!((from === 'CDF' && to === 'USD') || (from === 'USD' && to === 'CDF'))) throw new BadRequestException('Seul le change CDF/USD est disponible');
    return new ExchangeService(this.prisma).execute(userId, body.amount, from === 'CDF' ? 'CDF_TO_USD' : 'USD_TO_CDF', body.idempotencyKey);
  }

  async generateWithdrawalCode(userId: string, body: CreateWithdrawalCodeDto) {
    await this.assertKycApproved(userId);
    if (!Number.isFinite(body.amount) || body.amount <= 0 || Math.abs(body.amount * 100 - Math.round(body.amount * 100)) > 0.000001) throw new BadRequestException('Montant invalide, deux décimales maximum');
    if ((body.currency ?? 'CDF') === 'CDF' && body.amount < 500) throw new BadRequestException('Montant minimum : 500,00 CDF');
    const assignedAgent = body.agentId ? await this.findActiveCashAgent(body.agentId) : null;
    if (assignedAgent) {
      await requireApprovedBusinessForPhone(this.prisma, assignedAgent.phone, 'AGENT');
      if (body.recipientPhone?.trim()) throw new BadRequestException('Un retrait agent ne doit pas être envoyé à un autre destinataire');
    }
    const currency = body.currency ?? 'CDF';
    const field = balanceField(currency);
    const key = body.idempotencyKey?.trim() ? `withdrawal-code:${userId}:${body.idempotencyKey.trim()}` : undefined;
    const result = await financialTransaction(this.prisma, async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`withdrawal-code:${userId}`}, 0))`;
      const owner = await tx.user.findUnique({ where: { id: userId }, select: { status: true } });
      if (owner?.status !== 'ACTIVE') throw new BadRequestException('Compte utilisateur actif obligatoire');
      if (key) {
        const existing = await tx.withdrawalCode.findUnique({ where: { idempotencyKey: key } });
        if (existing) {
          if (!existing.amount.equals(body.amount) || existing.currency !== currency || existing.assignedAgentId !== (assignedAgent?.id ?? null) ||
              (existing.recipientPhone ?? '') !== (body.recipientPhone?.trim() ?? '') || (existing.note ?? '') !== (body.note?.trim() ?? ''))
            throw new BadRequestException('Cette clé correspond à un autre retrait');
          confirmCashFee(existing.fee, body.expectedFee);
          return { record: existing, replayed: true };
        }
      }
      const quote = await cashQuote(tx, 'withdrawal', body.amount, currency, true);
      confirmCashFee(quote.fee, body.expectedFee);
      const wallet = await tx.wallet.findUnique({ where: { userId } });
      if (!wallet) throw new NotFoundException('Portefeuille introuvable');
      if (decimal(wallet[field]).lessThan(quote.total)) throw new BadRequestException('Solde insuffisant pour le montant et les frais');
      await tx.withdrawalCode.updateMany({ where: { userId, status: 'PENDING' }, data: { status: 'CANCELLED' } });
      const record = await tx.withdrawalCode.create({ data: {
        code: String(randomInt(100000, 1000000)), userId, amount: quote.amount, currency, fee: quote.fee,
        agentCommissionCdf: quote.agentCommissionCdf, commissionReferenceRate: quote.referenceRate,
        assignedAgentId: assignedAgent?.id, idempotencyKey: key, recipientPhone: body.recipientPhone?.trim(), note: body.note?.trim(),
        expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000),
      } });
      return { record, replayed: false };
    }, true);
    const record = result.record;
    const code = record.code;
    if (result.replayed) return { ...record, amount: record.amount.toNumber(), fee: record.fee.toNumber(), total: record.amount.plus(record.fee).toNumber(), replayed: true,
      agent: assignedAgent ? { id: assignedAgent.id, name: assignedAgent.name, phone: assignedAgent.phone, code: assignedAgent.code } : null };

    // Envoyer le code par SMS + email (non bloquant)
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { phone: true, email: true, name: true, fcmToken: true },
    });
    const amtFmt = `${Number(record.amount).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${record.currency}`;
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
      const recipientSmsText = `MBONGO: ${user?.name ?? 'Un utilisateur'} vous envoie ${amtFmt} en especes. Code retrait: ${code}. Valide 2h. Presentez ce code a un agent MBONGO habilite.`;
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
      await this.fcm.send({ token: user.fcmToken, title: 'Code retrait généré', body: `Code ${code} — ${amtFmt} — valide 2h`, data: { type: 'WITHDRAWAL_CODE', code } }).catch(() => {});
    }
    // Inbox notification
    await this.inbox.push(userId, 'SYSTEM', 'Code retrait généré', `Code ${code} — ${amtFmt} — valide 2h${hasRecipient ? ` → ${recipientPhone}` : ''}`, { code, amount: record.amount }).catch(() => undefined);

    return {
      code: record.code,
      amount: record.amount,
      currency: record.currency,
      fee: record.fee,
      total: record.amount.plus(record.fee),
      status: record.status,
      expiresAt: record.expiresAt,
      agent: assignedAgent ? { id: assignedAgent.id, name: assignedAgent.name, phone: assignedAgent.phone, code: assignedAgent.code } : null,
    };
  }

  async redeemWithdrawalCode(body: RedeemWithdrawalCodeDto, agentUserId: string) {
    await requireCashAgent(this.prisma, agentUserId);
    return financialTransaction(this.prisma, async tx => {
      const agent = await requireCashAgent(tx, agentUserId);
      const record = await tx.withdrawalCode.findUnique({ where: { code: body.code.trim() } });
      if (record?.status === 'USED' && record.usedByAgent === agent.phone && record.transactionId) {
        const previous = await tx.transaction.findUniqueOrThrow({ where: { id: record.transactionId } });
        return { success: true, amount: record.amount, currency: record.currency, fee: record.fee, total: record.amount.plus(record.fee),
          agentCommission: record.agentCommissionCdf, agentCommissionCurrency: 'CDF', reference: previous.reference, replayed: true };
      }
      if (!record || record.status !== 'PENDING' || record.expiresAt <= new Date()) throw new BadRequestException('Code invalide, expiré ou déjà utilisé');
      const agentKyc = await tx.kycSubmission.findFirst({ where: { userId: agentUserId }, orderBy: { createdAt: 'desc' }, select: { status: true } });
      if (agentKyc?.status !== 'APPROVED') throw new BadRequestException('KYC agent approuvé obligatoire');
      if (record.assignedAgentId && record.assignedAgentId !== agent.id) throw new BadRequestException('Ce retrait est réservé à un autre agent');
      if (record.userId === agentUserId) throw new BadRequestException('Un agent ne peut pas valider son propre retrait');
      const fee = decimal(record.fee ?? 0);
      const commission = decimal(record.agentCommissionCdf ?? 0);
      const total = decimal(record.amount).plus(fee);
      if ((!fee.isZero() || body.expectedAmount !== undefined) && (!Number.isFinite(body.expectedAmount) || !decimal(record.amount).equals(body.expectedAmount!)))
        throw new BadRequestException('Consultez et confirmez le montant à remettre au client');
      const owner = await tx.user.findUnique({ where: { id: record.userId }, select: { status: true } });
      const identity = await tx.kycSubmission.findFirst({ where: { userId: record.userId }, orderBy: { createdAt: 'desc' }, select: { status: true } });
      if (owner?.status !== 'ACTIVE' || identity?.status !== 'APPROVED') throw new BadRequestException('Le compte du client et son KYC doivent être actifs au moment du retrait');
      await assertCashLimit(tx, agent, 'WITHDRAWAL', record.amount, record.currency);
      const field = balanceField(record.currency);
      const claim = await tx.withdrawalCode.updateMany({ where: { id: record.id, status: 'PENDING', expiresAt: { gt: new Date() } },
        data: { status: 'USED', usedAt: new Date(), usedByAgent: agent.phone } });
      if (claim.count !== 1) throw new BadRequestException('Code déjà utilisé');
      const wallet = await tx.wallet.findUnique({ where: { userId: record.userId } });
      if (!wallet) throw new NotFoundException('Portefeuille introuvable');
      const debit = await tx.wallet.updateMany({ where: { id: wallet.id, [field]: { gte: total.toNumber() } }, data: { [field]: { decrement: total.toNumber() } } });
      if (debit.count !== 1) throw new BadRequestException('Solde insuffisant');
      const reference = this.createReference('WDC');
      const movement = await tx.transaction.create({ data: { senderId: record.userId, receiverId: agentUserId, agentId: agent.id, type: 'WITHDRAWAL', status: 'SUCCESS', amount: record.amount,
        currency: record.currency, fee, reference, metadata: JSON.stringify({ source: 'withdrawal_code', codeId: record.id, agentPhone: agent.phone,
          agentCommission: commission.toNumber(), agentCommissionCurrency: 'CDF', commissionReferenceRate: record.commissionReferenceRate }) } });
      if (commission.greaterThan(0)) await tx.cashAgent.update({ where: { id: agent.id }, data: { commissionBalance: { increment: commission } } });
      const agentWallet = await tx.wallet.findUniqueOrThrow({ where: { userId: agentUserId } });
      const fundedAgent = await tx.wallet.update({ where: { id: agentWallet.id }, data: { [field]: { increment: record.amount } } });
      await tx.walletLedgerEntry.create({ data: { walletId: agentWallet.id, transactionId: movement.id, entryType: 'AGENT_CASH_OUT', direction: 'CREDIT', amount: record.amount,
        balanceBefore: agentWallet[field], balanceAfter: fundedAgent[field], metadata: JSON.stringify({ currency: record.currency }) } });
      await tx.withdrawalCode.updateMany({ where: { id: record.id, status: 'USED' }, data: { transactionId: movement.id } });
      await tx.walletLedgerEntry.create({ data: { walletId: wallet.id, transactionId: movement.id, entryType: 'WITHDRAWAL_CODE', direction: 'DEBIT', amount: total.toNumber(),
        balanceBefore: wallet[field], balanceAfter: decimal(wallet[field]).minus(total), metadata: JSON.stringify({ currency: record.currency, fee: fee.toNumber() }) } });
      return { success: true, amount: record.amount, currency: record.currency, fee, total, agentCommission: commission,
        agentCommissionCurrency: 'CDF', reference, replayed: false };
    });
  }

  async previewWithdrawalCode(code: string, agentUserId: string) {
    const agent = await requireCashAgent(this.prisma, agentUserId);
    const record = await this.prisma.withdrawalCode.findUnique({ where: { code: code.trim() } });
    if (record?.status === 'USED' && record.usedByAgent === agent.phone && record.transactionId) {
      const movement = await this.prisma.transaction.findUniqueOrThrow({ where: { id: record.transactionId } });
      return { success: true, amount: record.amount, currency: record.currency, fee: record.fee, total: record.amount.plus(record.fee),
        agentCommission: record.agentCommissionCdf, agentCommissionCurrency: 'CDF', reference: movement.reference, replayed: true };
    }
    if (!record || record.status !== 'PENDING' || record.expiresAt <= new Date() || record.userId === agentUserId || (record.assignedAgentId && record.assignedAgentId !== agent.id))
      throw new BadRequestException('Code indisponible pour cet agent');
    return { amount: record.amount, currency: record.currency, fee: record.fee, total: record.amount.plus(record.fee),
      agentCommission: record.agentCommissionCdf, agentCommissionCurrency: 'CDF' };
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
