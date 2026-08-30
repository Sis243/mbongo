import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSavingsGoalDto, SavingsDepositDto, SavingsWithdrawDto } from './dto/savings-goal.dto';

@Injectable()
export class SavingsGoalsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateSavingsGoalDto) {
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
    const goal = await this._requireOwned(userId, goalId);
    if (goal.status !== 'ACTIVE') throw new BadRequestException('Objectif terminé ou annulé');

    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    if (!wallet) throw new NotFoundException('Wallet introuvable');
    if (wallet.balance < dto.amount) throw new BadRequestException('Solde insuffisant');

    const [updated] = await this.prisma.$transaction([
      this.prisma.savingsGoal.update({
        where: { id: goalId },
        data: { savedAmount: { increment: dto.amount } },
      }),
      this.prisma.wallet.update({
        where: { userId },
        data: { balance: { decrement: dto.amount } },
      }),
    ]);

    if (updated.savedAmount >= updated.targetAmount) {
      await this.prisma.savingsGoal.update({ where: { id: goalId }, data: { status: 'COMPLETED' } });
      return { ...updated, status: 'COMPLETED' };
    }
    return updated;
  }

  async withdraw(userId: string, goalId: string, dto: SavingsWithdrawDto) {
    const goal = await this._requireOwned(userId, goalId);
    if (goal.savedAmount < dto.amount) throw new BadRequestException('Solde épargne insuffisant');

    const [updated] = await this.prisma.$transaction([
      this.prisma.savingsGoal.update({
        where: { id: goalId },
        data: { savedAmount: { decrement: dto.amount } },
      }),
      this.prisma.wallet.update({
        where: { userId },
        data: { balance: { increment: dto.amount } },
      }),
    ]);
    return updated;
  }

  async cancel(userId: string, goalId: string) {
    const goal = await this._requireOwned(userId, goalId);

    if (goal.savedAmount > 0) {
      await this.prisma.$transaction([
        this.prisma.wallet.update({
          where: { userId },
          data: { balance: { increment: goal.savedAmount } },
        }),
        this.prisma.savingsGoal.update({
          where: { id: goalId },
          data: { status: 'CANCELLED', savedAmount: 0 },
        }),
      ]);
    } else {
      await this.prisma.savingsGoal.update({
        where: { id: goalId },
        data: { status: 'CANCELLED' },
      });
    }
    return { success: true };
  }

  private async _requireOwned(userId: string, goalId: string) {
    const goal = await this.prisma.savingsGoal.findFirst({ where: { id: goalId, userId } });
    if (!goal) throw new NotFoundException('Objectif introuvable');
    return goal;
  }
}
