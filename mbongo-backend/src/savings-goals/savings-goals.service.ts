import { decimal } from '../common/money';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { balanceField, financialTransaction, positiveAmount } from '../common/financial-transaction';
import { CreateSavingsGoalDto, SavingsDepositDto, SavingsWithdrawDto } from './dto/savings-goal.dto';

@Injectable()
export class SavingsGoalsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateSavingsGoalDto) {
    balanceField(dto.currency ?? 'CDF');
    positiveAmount(dto.targetAmount);
    if (!dto.name.trim()) throw new BadRequestException('Le nom est obligatoire');
    if ((dto.currency ?? 'CDF') === 'CDF' && dto.targetAmount < 500) throw new BadRequestException('Objectif minimum : 500 CDF');
    return this.prisma.savingsGoal.create({
      data: {
        userId,
        name: dto.name.trim(),
        targetAmount: dto.targetAmount,
        currency: dto.currency ?? 'CDF',
        emoji: dto.emoji?.trim() || null,
        deadline: dto.deadline ? new Date(dto.deadline) : null,
      },
    });
  }

  async findMine(userId: string) {
    return this.prisma.savingsGoal.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async deposit(userId: string, goalId: string, dto: SavingsDepositDto) {
    positiveAmount(dto.amount);
    return financialTransaction(this.prisma, async tx => {
      const goal = await tx.savingsGoal.findFirst({ where: { id: goalId, userId } });
      if (!goal) throw new NotFoundException('Objectif introuvable');
      if (await this.replayedOperation(tx, userId, goalId, 'SAVINGS_DEPOSIT', goal.currency, dto)) return goal;
      if (goal.status !== 'ACTIVE') throw new BadRequestException('Objectif terminé ou annulé');
      const field = balanceField(goal.currency);
      const wallet = await tx.wallet.findUnique({ where: { userId } });
      if (!wallet) throw new NotFoundException('Wallet introuvable');
      const debit = await tx.wallet.updateMany({ where: { userId, [field]: { gte: dto.amount } }, data: { [field]: { decrement: dto.amount } } });
      if (debit.count !== 1) throw new BadRequestException('Solde insuffisant');
      const updated = await tx.savingsGoal.update({ where: { id: goalId }, data: { savedAmount: { increment: dto.amount } } });
      await tx.walletLedgerEntry.create({ data: { walletId: wallet.id, entryType: 'SAVINGS_DEPOSIT', direction: 'DEBIT', amount: dto.amount,
        balanceBefore: wallet[field], balanceAfter: decimal(wallet[field]).minus(dto.amount), description: goal.name, metadata: JSON.stringify({ goalId, currency: goal.currency }) } });
      if (decimal(updated.savedAmount).greaterThanOrEqualTo(updated.targetAmount)) return tx.savingsGoal.update({ where: { id: goalId }, data: { status: 'COMPLETED' } });
      return updated;
    }, true);
  }

  async withdraw(userId: string, goalId: string, dto: SavingsWithdrawDto) {
    positiveAmount(dto.amount);
    return financialTransaction(this.prisma, async tx => {
      const goal = await tx.savingsGoal.findFirst({ where: { id: goalId, userId } });
      if (!goal) throw new NotFoundException('Objectif introuvable');
      if (await this.replayedOperation(tx, userId, goalId, 'SAVINGS_WITHDRAW', goal.currency, dto)) return goal;
      if (goal.status === 'CANCELLED') throw new BadRequestException('Objectif annulé');
      const field = balanceField(goal.currency);
      const debit = await tx.savingsGoal.updateMany({ where: { id: goalId, userId, savedAmount: { gte: dto.amount }, status: { not: 'CANCELLED' } }, data: { savedAmount: { decrement: dto.amount } } });
      if (debit.count !== 1) throw new BadRequestException('Solde épargne insuffisant');
      const wallet = await tx.wallet.update({ where: { userId }, data: { [field]: { increment: dto.amount } } });
      await tx.walletLedgerEntry.create({ data: { walletId: wallet.id, entryType: 'SAVINGS_WITHDRAW', direction: 'CREDIT', amount: dto.amount,
        balanceBefore: decimal(wallet[field]).minus(dto.amount), balanceAfter: wallet[field], description: goal.name, metadata: JSON.stringify({ goalId, currency: goal.currency }) } });
      const updated = await tx.savingsGoal.findUniqueOrThrow({ where: { id: goalId } });
      if (updated.status === 'COMPLETED' && decimal(updated.savedAmount).lessThan(updated.targetAmount)) return tx.savingsGoal.update({ where: { id: goalId }, data: { status: 'ACTIVE' } });
      return updated;
    }, true);
  }

  async cancel(userId: string, goalId: string) {
    return financialTransaction(this.prisma, async tx => {
      const goal = await tx.savingsGoal.findFirst({ where: { id: goalId, userId } });
      if (!goal) throw new NotFoundException('Objectif introuvable');
      if (goal.status === 'CANCELLED') return { success: true };
      const field = balanceField(goal.currency);
      await tx.savingsGoal.update({ where: { id: goalId }, data: { status: 'CANCELLED', savedAmount: 0 } });
      if (decimal(goal.savedAmount).greaterThan(0)) {
        const wallet = await tx.wallet.update({ where: { userId }, data: { [field]: { increment: goal.savedAmount } } });
        await tx.walletLedgerEntry.create({ data: { walletId: wallet.id, entryType: 'SAVINGS_REFUND', direction: 'CREDIT', amount: goal.savedAmount,
          balanceBefore: decimal(wallet[field]).minus(goal.savedAmount), balanceAfter: wallet[field], description: goal.name, metadata: JSON.stringify({ goalId, currency: goal.currency }) } });
      }
      return { success: true };
    });
  }

  private async replayedOperation(tx: Prisma.TransactionClient, userId: string, goalId: string, type: string, currency: string, dto: SavingsDepositDto) {
    if (!dto.idempotencyKey?.trim()) return false;
    if (dto.idempotencyKey.length > 100) throw new BadRequestException('Clé opération trop longue');
    const idempotencyKey = `savings:${userId}:${dto.idempotencyKey.trim()}`;
    const existing = await tx.transaction.findUnique({ where: { idempotencyKey } });
    if (existing) {
      if (existing.type !== type || !decimal(existing.amount).equals(dto.amount) || existing.currency !== currency || existing.metadata !== JSON.stringify({ goalId })) throw new BadRequestException('Cette clé correspond à une autre opération');
      return true;
    }
    await tx.transaction.create({ data: { type, status: 'SUCCESS', amount: dto.amount, currency,
      ...(type === 'SAVINGS_WITHDRAW' ? { receiverId: userId } : { senderId: userId }),
      idempotencyKey, metadata: JSON.stringify({ goalId }) } });
    return false;
  }
}
