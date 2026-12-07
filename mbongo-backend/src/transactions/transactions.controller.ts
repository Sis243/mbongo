import { BadRequestException, Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import type { JwtRequestUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { requireCashAgent } from '../common/business-access';
import { decimal } from '../common/money';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAirtimePurchaseDto } from './dto/create-airtime-purchase.dto';
import { CreateBillPaymentDto } from './dto/create-bill-payment.dto';
import { CreateDepositDto } from './dto/create-deposit.dto';
import { CreateInternationalTransferDto } from './dto/create-international-transfer.dto';
import { CreateMerchantPaymentDto, MerchantPaymentQuoteDto } from './dto/create-merchant-payment.dto';
import { CreateMoneyRequestDto } from './dto/create-money-request.dto';
import { ApproveMoneyRequestDto } from './dto/approve-money-request.dto';
import { CashQuoteDto } from './dto/cash-quote.dto';
import { CreateTransferDto } from './dto/create-transfer.dto';
import { CreateTvPaymentDto } from './dto/create-tv-payment.dto';
import { CreateWithdrawalDto } from './dto/create-withdrawal.dto';
import { CreateExchangeDto } from './dto/create-exchange.dto';
import { CreateWithdrawalCodeDto, RedeemWithdrawalCodeDto } from './dto/create-withdrawal-code.dto';
import { TransactionsService } from './transactions.service';
import { AgentCashDepositDto } from './dto/agent-cash-deposit.dto';

@ApiTags('Transactions')
@ApiBearerAuth('access-token')
@Controller('transactions')
@UseGuards(JwtAuthGuard)
export class TransactionsController {
  constructor(
    private readonly transactionsService: TransactionsService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  findMine(@CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.listForUser(user.userId);
  }

  @Get('cash-agents')
  listCashAgents() {
    return this.transactionsService.listActiveCashAgents();
  }

  @Get('agent/payouts')
  async getAgentPayouts(@CurrentUser() user: JwtRequestUser) {
    const agent = await requireCashAgent(this.prisma, user.userId);

    const payouts = await this.prisma.cashAgentCommissionPayout.findMany({
      where: { agentId: agent.id },
      orderBy: { createdAt: 'desc' },
    });

    const total = payouts.reduce((sum, p) => sum.plus(p.amount), decimal(0)).toNumber();
    return {
      payouts: payouts.map((p) => ({
        id: p.id,
        amount: p.amount,
        previousBalance: p.previousBalance,
        nextBalance: p.nextBalance,
        reference: p.reference,
        note: p.note,
        createdAt: p.createdAt.toISOString(),
      })),
      total,
    };
  }

  @Get('agent/profit-log')
  async getAgentProfitLog(@CurrentUser() user: JwtRequestUser) {
    const agent = await requireCashAgent(this.prisma, user.userId);

    const [txns, payouts] = await Promise.all([
      this.prisma.transaction.findMany({
        where: { agentId: agent.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: { id: true, type: true, amount: true, fee: true, currency: true, status: true, createdAt: true, reference: true, senderId: true, receiverId: true, metadata: true },
      }),
      this.prisma.cashAgentCommissionPayout.findMany({
        where: { agentId: agent.id },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ]);

    // Resolve client names/phones for agent transactions
    const userIds = [...new Set([...txns.map(t => t.senderId), ...txns.map(t => t.receiverId)].filter(Boolean))] as string[];
    const users = userIds.length > 0
      ? await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, phone: true } })
      : [];
    const userMap = Object.fromEntries(users.map(u => [u.id, u]));

    return {
      commissionBalance: agent.commissionBalance,
      commissionCurrency: 'CDF',
      floatAvailable: null,
      floatStatus: 'NOT_CONFIGURED',
      agentCode: agent.code,
      agentName: agent.name,
      phone: agent.phone,
      zone: agent.location,
      dailyCashInLimit: agent.dailyCashInLimit,
      dailyCashOutLimit: agent.dailyCashOutLimit,
      isActive: agent.status === 'ACTIVE',
      transactions: txns.map((t) => {
        const isDeposit = t.type.includes('DEPOSIT') || t.type.includes('CASH_IN') || t.type.includes('agent_cashin');
        const clientId = isDeposit ? t.receiverId : t.senderId;
        const client = clientId ? userMap[clientId] : null;
        let commission: number | null = null;
        try {
          const value: unknown = JSON.parse(t.metadata ?? '{}').agentCommission;
          if (typeof value === 'number' && Number.isFinite(value) && value >= 0) commission = value;
        } catch { /* Legacy metadata cannot establish an earned commission. */ }
        return {
          id: t.id,
          type: t.type,
          amount: t.amount,
          fee: t.fee,
          commission,
          currency: t.currency,
          status: t.status,
          createdAt: t.createdAt.toISOString(),
          reference: t.reference,
          clientName: client?.name ?? null,
          clientPhone: client?.phone ?? null,
        };
      }),
      payouts: payouts.map((p) => ({
        id: p.id,
        amount: p.amount,
        previousBalance: p.previousBalance,
        nextBalance: p.nextBalance,
        reference: p.reference,
        note: p.note,
        createdAt: p.createdAt.toISOString(),
      })),
    };
  }

  @Get('user/:userId')
  findForUser(@Param('userId') _userId: string, @CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.listForUser(user.userId);
  }

  @Post('transfer')
  createTransfer(@Body() body: CreateTransferDto, @CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.createTransfer({
      ...body,
      senderId: user.userId,
    });
  }

  @Post('agent/deposit')
  agentCashDeposit(@Body() body: AgentCashDepositDto, @CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.agentCashDeposit(user.userId, body);
  }

  @Post('deposit')
  createDeposit(@Body() body: CreateDepositDto, @CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.createDeposit({
      ...body,
      userId: user.userId,
    });
  }

  @Post('deposit/quote')
  quoteDeposit(@Body() body: CashQuoteDto) {
    return this.transactionsService.quoteDeposit(body.amount, body.currency);
  }

  @Post('withdrawal-code/quote')
  quoteWithdrawalCode(@Body() body: CashQuoteDto) {
    return this.transactionsService.quoteWithdrawalCode(body.amount, body.currency);
  }

  @Post('withdraw')
  createWithdrawal(@Body() body: CreateWithdrawalDto, @CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.createWithdrawal({
      ...body,
      userId: user.userId,
    });
  }

  @Post('airtime')
  createAirtimePurchase(@Body() body: CreateAirtimePurchaseDto, @CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.createAirtimePurchase({
      ...body,
      userId: user.userId,
    });
  }

  @Post('tv')
  createTvPayment(@Body() body: CreateTvPaymentDto, @CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.createTvPayment({
      ...body,
      userId: user.userId,
    });
  }

  @Post('merchant-pay')
  createMerchantPayment(@Body() body: CreateMerchantPaymentDto, @CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.createMerchantPayment({
      ...body,
      userId: user.userId,
    });
  }

  @Post('merchant-quote')
  quoteMerchantPayment(@Body() body: MerchantPaymentQuoteDto, @CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.quoteMerchantPayment({ ...body, userId: user.userId });
  }

  @Post('bill-pay')
  createBillPayment(@Body() body: CreateBillPaymentDto, @CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.createBillPayment({
      ...body,
      userId: user.userId,
    });
  }

  @Post('transfer-international')
  createInternationalTransfer(@Body() body: CreateInternationalTransferDto, @CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.createInternationalTransfer({
      ...body,
      senderId: user.userId,
    });
  }

  @Post('request-money')
  createMoneyRequest(@Body() body: CreateMoneyRequestDto, @CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.createMoneyRequest({
      ...body,
      requesterId: user.userId,
    });
  }

  @Get('money-requests')
  listMoneyRequests(@CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.listMoneyRequests(user.userId);
  }

  @Post(':id/cancel-request')
  cancelMoneyRequest(@Param('id') id: string, @CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.cancelMoneyRequest(id, user.userId);
  }

  @Get('pending-approvals')
  listPendingApprovals(@CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.listPendingApprovals(user.userId);
  }

  @Post(':id/approve')
  approveRequest(@Param('id') id: string, @CurrentUser() user: JwtRequestUser, @Body() body: ApproveMoneyRequestDto) {
    return this.transactionsService.processApproval(id, user.userId, 'approve', body.expectedFee);
  }

  @Post(':id/reject')
  rejectRequest(@Param('id') id: string, @CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.processApproval(id, user.userId, 'reject');
  }

  @Post(':id/dispute')
  async createDispute(
    @Param('id') id: string,
    @Body() body: { subject: string; description: string },
    @CurrentUser() user: JwtRequestUser,
  ) {
    const dispute = await this.prisma.dispute.create({
      data: {
        userId: user.userId,
        transactionId: id,
        subject: body.subject,
        description: body.description,
      },
    });
    return { id: dispute.id, status: dispute.status, createdAt: dispute.createdAt };
  }

  @Get('disputes')
  async listMyDisputes(@CurrentUser() user: JwtRequestUser) {
    const disputes = await this.prisma.dispute.findMany({
      where: { userId: user.userId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        transactionId: true,
        subject: true,
        description: true,
        status: true,
        priority: true,
        resolution: true,
        createdAt: true,
        resolvedAt: true,
      },
    });
    return { data: disputes };
  }

  @Post('exchange')
  createExchange(@Body() body: CreateExchangeDto, @CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.createExchange({ ...body, userId: user.userId });
  }

  @Post('wallet-to-account')
  walletToAccount(
    @Body() body: { accountId: string; amount: number },
    @CurrentUser() user: JwtRequestUser,
  ) {
    if (!body.accountId?.trim()) throw new BadRequestException('accountId requis');
    return this.transactionsService.transferWalletToAccount(user.userId, body.accountId.trim(), body.amount);
  }

  @Post('account-to-wallet')
  accountToWallet(
    @Body() body: { accountId: string; amount: number },
    @CurrentUser() user: JwtRequestUser,
  ) {
    if (!body.accountId?.trim()) throw new BadRequestException('accountId requis');
    return this.transactionsService.transferAccountToWallet(user.userId, body.accountId.trim(), body.amount);
  }

  @Post('withdrawal-code/generate')
  generateWithdrawalCode(@Body() body: CreateWithdrawalCodeDto, @CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.generateWithdrawalCode(user.userId, body);
  }

  @Post('withdrawal-code/redeem')
  redeemWithdrawalCode(@Body() body: RedeemWithdrawalCodeDto, @CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.redeemWithdrawalCode(body, user.userId);
  }

  @Post('withdrawal-code/preview')
  previewWithdrawalCode(@Body() body: RedeemWithdrawalCodeDto, @CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.previewWithdrawalCode(body.code, user.userId);
  }

  @Get('withdrawal-code/mine')
  getMyWithdrawalCodes(@CurrentUser() user: JwtRequestUser) {
    return this.transactionsService.getMyWithdrawalCodes(user.userId);
  }
}

