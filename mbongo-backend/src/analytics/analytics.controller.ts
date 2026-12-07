import { decimal, exactAmount } from '../common/money';
import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { IsNumber, IsOptional, IsString, IsIn, IsPositive, MaxLength } from 'class-validator';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import type { JwtRequestUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';

const CATEGORY_MAP: Record<string, string> = {
  'international-transfer': 'International',
  transfer: 'Transferts',
  'agent-cashin': 'Dépôts',
  'agent-cashout': 'Retraits',
  deposit: 'Dépôts',
  withdrawal: 'Retraits',
  withdraw: 'Retraits',
  cashout: 'Retraits',
  cashin: 'Dépôts',
  airtime: 'Airtime',
  tv: 'TV & Streaming',
  'bill-pay': 'Factures',
  'merchant-pay': 'Commerce',
  exchange: 'Change',
  'savings-deposit': 'Épargne',
  'savings-withdraw': 'Épargne',
  'tontine-contribution': 'Tontine',
};

class BudgetDto {
  @IsString() @MaxLength(80) category: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @IsPositive() limitAmount: number;
  @IsOptional() @IsIn(['CDF', 'USD']) currency?: string;
}

function categorize(type: string): string {
  const lower = type.toLowerCase().replace(/_/g, '-');
  for (const [key, label] of Object.entries(CATEGORY_MAP)) {
    if (lower.includes(key)) return label;
  }
  return 'Autres';
}

@ApiTags('Analytics')
@ApiBearerAuth('access-token')
@Controller('analytics')
@UseGuards(JwtAuthGuard)
export class AnalyticsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('spending')
  async getSpending(@CurrentUser() user: JwtRequestUser, @Query('months') monthsQ?: string, @Query('currency') currency = 'CDF') {
    if (!['CDF', 'USD'].includes(currency)) throw new BadRequestException('Devise non prise en charge');
    if (monthsQ !== undefined && !/^\d+$/.test(monthsQ)) throw new BadRequestException('Période invalide');
    const months = Math.min(12, Math.max(1, parseInt(monthsQ ?? '3', 10)));
    const since = new Date();
    since.setMonth(since.getMonth() - months);

    // Get transaction types for categorization
    const txns = await this.prisma.transaction.findMany({
      where: {
        OR: [{ senderId: user.userId }, { receiverId: user.userId }],
        createdAt: { gte: since },
        status: 'SUCCESS',
        currency,
      },
      select: { type: true, amount: true, fee: true, currency: true, createdAt: true, senderId: true },
    });

    // Group by category
    const catTotals: Record<string, number> = {};
    for (const t of txns) {
      if (t.senderId !== user.userId) continue; // only outgoing
      const cat = categorize(t.type);
      catTotals[cat] = decimal(catTotals[cat] ?? 0).plus(t.amount).toNumber();
    }

    const totalSpent = Object.values(catTotals).reduce((sum, value) => sum.plus(value), decimal(0)).toNumber();

    const categories = Object.entries(catTotals)
      .map(([name, amount]) => ({
        name,
        amount,
        percent: totalSpent > 0 ? Math.round((amount / totalSpent) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    // Monthly totals (outgoing only)
    const monthlyMap: Record<string, number> = {};
    for (const t of txns) {
      if (t.senderId !== user.userId) continue;
      const d = new Date(t.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthlyMap[key] = decimal(monthlyMap[key] ?? 0).plus(t.amount).toNumber();
    }

    const monthly = Object.entries(monthlyMap)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, amount]) => ({ month, amount }));

    // Merge with budgets
    const budgets = await this.prisma.monthlyBudget.findMany({ where: { userId: user.userId, currency } });
    const budgetMap = Object.fromEntries(budgets.map(b => [b.category, Number(b.limitAmount)]));

    const budgetIdMap = Object.fromEntries(budgets.map(b => [b.category, b.id]));
    const categoriesWithBudget = categories.map(c => ({
      ...c,
      budget: budgetMap[c.name] ?? null,
      budgetId: budgetIdMap[c.name] ?? null,
      budgetPercent: budgetMap[c.name] ? Math.round((c.amount / budgetMap[c.name]) * 100) : null,
    }));

    return { categories: categoriesWithBudget, monthly, totalSpent, months, currency };
  }

  @Get('budgets')
  async getBudgets(@CurrentUser() user: JwtRequestUser) {
    const budgets = await this.prisma.monthlyBudget.findMany({
      where: { userId: user.userId },
      orderBy: { category: 'asc' },
    });
    return { data: budgets.map(b => ({ id: b.id, category: b.category, limitAmount: b.limitAmount, currency: b.currency })) };
  }

  @Post('budgets')
  async upsertBudget(@CurrentUser() user: JwtRequestUser, @Body() body: BudgetDto) {
    exactAmount(body.limitAmount);
    if (!body.category.trim()) throw new BadRequestException('Catégorie requise');
    const budget = await this.prisma.monthlyBudget.upsert({
      where: { userId_category: { userId: user.userId, category: body.category } },
      create: { userId: user.userId, category: body.category, limitAmount: body.limitAmount, currency: body.currency ?? 'CDF' },
      update: { limitAmount: body.limitAmount, currency: body.currency ?? 'CDF' },
    });
    return { id: budget.id, category: budget.category, limitAmount: budget.limitAmount };
  }

  @Delete('budgets/:id')
  async deleteBudget(@CurrentUser() user: JwtRequestUser, @Param('id') id: string) {
    await this.prisma.monthlyBudget.deleteMany({ where: { id, userId: user.userId } });
    return { ok: true };
  }

  @Post('budgets/delete-by-category')
  async deleteBudgetByCategory(@CurrentUser() user: JwtRequestUser, @Body() body: { category: string }) {
    await this.prisma.monthlyBudget.deleteMany({ where: { userId: user.userId, category: body.category } });
    return { ok: true };
  }
}
