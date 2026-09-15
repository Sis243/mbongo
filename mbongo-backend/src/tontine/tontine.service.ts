import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTontineDto } from './dto/tontine.dto';

@Injectable()
export class TontineService {
  constructor(private readonly prisma: PrismaService) {}

  private generateCode(): string {
    return Math.random().toString(36).substring(2, 8).toUpperCase();
  }

  async create(userId: string, dto: CreateTontineDto) {
    let inviteCode: string;
    let tries = 0;
    do {
      inviteCode = this.generateCode();
      tries++;
    } while (tries < 10 && await this.prisma.tontine.findUnique({ where: { inviteCode } }));

    const tontine = await this.prisma.tontine.create({
      data: {
        name: dto.name,
        emoji: dto.emoji,
        inviteCode,
        amount: dto.amount,
        currency: dto.currency ?? 'CDF',
        frequency: dto.frequency ?? 'MONTHLY',
        maxMembers: dto.maxMembers,
        createdBy: userId,
        members: {
          create: { userId, orderIndex: 0 },
        },
      },
      include: { members: { include: { user: { select: { id: true, name: true, phone: true } } } } },
    });
    return this._format(tontine, userId);
  }

  async findMine(userId: string) {
    const memberships = await this.prisma.tontineMember.findMany({
      where: { userId },
      include: {
        tontine: {
          include: {
            members: { include: { user: { select: { id: true, name: true, phone: true } } } },
            rounds: { orderBy: { roundNumber: 'asc' }, take: 1, where: { status: 'ACTIVE' } },
          },
        },
      },
      orderBy: { joinedAt: 'desc' },
    });
    return memberships.map(m => this._format(m.tontine, userId));
  }

  async getDetail(tontineId: string, userId: string) {
    const tontine = await this.prisma.tontine.findUnique({
      where: { id: tontineId },
      include: {
        members: { include: { user: { select: { id: true, name: true, phone: true } } }, orderBy: { orderIndex: 'asc' } },
        rounds: {
          orderBy: { roundNumber: 'asc' },
          include: { contributions: { include: { user: { select: { id: true, name: true } } } } },
        },
      },
    });
    if (!tontine) throw new NotFoundException('Tontine introuvable');
    const isMember = tontine.members.some(m => m.userId === userId);
    if (!isMember && tontine.createdBy !== userId) throw new BadRequestException('Accès refusé');
    return this._formatDetail(tontine, userId);
  }

  async join(inviteCode: string, userId: string) {
    const tontine = await this.prisma.tontine.findUnique({
      where: { inviteCode },
      include: { members: true },
    });
    if (!tontine) throw new NotFoundException('Code d\'invitation invalide');
    if (tontine.status !== 'PENDING') throw new BadRequestException('Cette tontine est déjà démarrée');
    if (tontine.members.some(m => m.userId === userId)) throw new BadRequestException('Vous êtes déjà membre');
    if (tontine.members.length >= tontine.maxMembers) throw new BadRequestException('Cette tontine est complète');

    const orderIndex = tontine.members.length;
    await this.prisma.tontineMember.create({ data: { tontineId: tontine.id, userId, orderIndex } });

    // Auto-start if full
    if (orderIndex + 1 >= tontine.maxMembers) {
      await this._startTontine(tontine.id);
    }

    return { ok: true, tontineId: tontine.id };
  }

  async start(tontineId: string, userId: string) {
    const tontine = await this.prisma.tontine.findUnique({ where: { id: tontineId }, include: { members: true } });
    if (!tontine) throw new NotFoundException('Tontine introuvable');
    if (tontine.createdBy !== userId) throw new BadRequestException('Seul le créateur peut démarrer');
    if (tontine.status !== 'PENDING') throw new BadRequestException('Déjà démarrée');
    if (tontine.members.length < 2) throw new BadRequestException('Au moins 2 membres requis');
    await this._startTontine(tontineId);
    return { ok: true };
  }

  private async _startTontine(tontineId: string) {
    const tontine = await this.prisma.tontine.findUnique({ where: { id: tontineId }, include: { members: { orderBy: { orderIndex: 'asc' } } } });
    if (!tontine) return;
    const now = new Date();
    const daysMap: Record<string, number> = { WEEKLY: 7, BIWEEKLY: 14, MONTHLY: 30 };
    const days = daysMap[tontine.frequency] ?? 30;

    const rounds = tontine.members.map((m, i) => {
      const dueDate = new Date(now);
      dueDate.setDate(dueDate.getDate() + days * (i + 1));
      return {
        tontineId,
        roundNumber: i + 1,
        beneficiaryId: m.userId,
        targetAmount: tontine.amount * tontine.members.length,
        status: i === 0 ? 'ACTIVE' : 'PENDING',
        dueDate,
      };
    });

    await this.prisma.$transaction([
      this.prisma.tontine.update({ where: { id: tontineId }, data: { status: 'ACTIVE', startDate: now } }),
      ...rounds.map(r => this.prisma.tontineRound.create({ data: r })),
    ]);
  }

  async contribute(tontineId: string, userId: string) {
    const tontine = await this.prisma.tontine.findUnique({
      where: { id: tontineId },
      include: { members: true, rounds: { where: { status: 'ACTIVE' }, take: 1 } },
    });
    if (!tontine) throw new NotFoundException('Tontine introuvable');
    if (tontine.status !== 'ACTIVE') throw new BadRequestException('Tontine non active');
    if (!tontine.members.some(m => m.userId === userId)) throw new BadRequestException('Vous n\'êtes pas membre');

    const round = tontine.rounds[0];
    if (!round) throw new BadRequestException('Aucun tour actif');

    const alreadyPaid = await this.prisma.tontineContribution.findUnique({ where: { roundId_userId: { roundId: round.id, userId } } });
    if (alreadyPaid) throw new BadRequestException('Vous avez déjà cotisé pour ce tour');

    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    if (!wallet || wallet.balance < tontine.amount) throw new BadRequestException('Solde insuffisant');

    const newCollected = round.collectedAmount + tontine.amount;
    const allPaid = newCollected >= round.targetAmount;

    await this.prisma.$transaction(async (tx) => {
      // Deduct from contributor wallet
      await tx.wallet.update({ where: { userId }, data: { balance: { decrement: tontine.amount } } });
      await tx.walletLedgerEntry.create({
        data: {
          walletId: wallet.id,
          entryType: 'TONTINE_CONTRIBUTION',
          direction: 'DEBIT',
          amount: tontine.amount,
          balanceBefore: wallet.balance,
          balanceAfter: wallet.balance - tontine.amount,
          description: `Tontine "${tontine.name}" — Tour ${round.roundNumber}`,
        },
      });

      // Record contribution
      await tx.tontineContribution.create({ data: { roundId: round.id, userId, amount: tontine.amount, currency: tontine.currency } });

      // Update round collected amount
      await tx.tontineRound.update({ where: { id: round.id }, data: { collectedAmount: newCollected } });

      if (allPaid) {
        // Transfer pot to beneficiary
        const benWallet = await tx.wallet.findUnique({ where: { userId: round.beneficiaryId } });
        if (benWallet) {
          await tx.wallet.update({ where: { userId: round.beneficiaryId }, data: { balance: { increment: round.targetAmount } } });
          await tx.walletLedgerEntry.create({
            data: {
              walletId: benWallet.id,
              entryType: 'TONTINE_POT',
              direction: 'CREDIT',
              amount: round.targetAmount,
              balanceBefore: benWallet.balance,
              balanceAfter: benWallet.balance + round.targetAmount,
              description: `Tontine "${tontine.name}" — Pot tour ${round.roundNumber}`,
            },
          });
        }
        // Complete this round
        await tx.tontineRound.update({ where: { id: round.id }, data: { status: 'COMPLETED', completedAt: new Date() } });

        // Activate next round or complete tontine
        const nextRound = await tx.tontineRound.findFirst({ where: { tontineId, status: 'PENDING' }, orderBy: { roundNumber: 'asc' } });
        if (nextRound) {
          await tx.tontineRound.update({ where: { id: nextRound.id }, data: { status: 'ACTIVE' } });
        } else {
          await tx.tontine.update({ where: { id: tontineId }, data: { status: 'COMPLETED' } });
        }
      }
    });

    return { ok: true, paid: tontine.amount, roundComplete: allPaid };
  }

  async checkOverdueRounds(tontineId: string) {
    const tontine = await this.prisma.tontine.findUnique({ where: { id: tontineId } });
    if (!tontine) throw new NotFoundException('Tontine introuvable');
    if (tontine.status !== 'ACTIVE') return { checked: true, overdue: 0 };

    const now = new Date();
    const overdueRounds = await this.prisma.tontineRound.findMany({
      where: { tontineId, status: 'ACTIVE', dueDate: { lt: now } },
    });

    if (overdueRounds.length === 0) return { checked: true, overdue: 0 };

    await this.prisma.tontineRound.updateMany({
      where: { id: { in: overdueRounds.map((r) => r.id) } },
      data: { status: 'OVERDUE' },
    });

    return { checked: true, overdue: overdueRounds.length };
  }

  async cancel(tontineId: string, userId: string) {
    const tontine = await this.prisma.tontine.findUnique({ where: { id: tontineId } });
    if (!tontine) throw new NotFoundException('Tontine introuvable');
    if (tontine.createdBy !== userId) throw new BadRequestException('Seul le créateur peut annuler');
    if (tontine.status === 'COMPLETED') throw new BadRequestException('Tontine déjà terminée');
    await this.prisma.tontine.update({ where: { id: tontineId }, data: { status: 'CANCELLED' } });
    return { ok: true };
  }

  private _format(t: any, userId: string) {
    return {
      id: t.id,
      name: t.name,
      emoji: t.emoji,
      inviteCode: t.inviteCode,
      amount: t.amount,
      currency: t.currency,
      frequency: t.frequency,
      maxMembers: t.maxMembers,
      status: t.status,
      startDate: t.startDate,
      isCreator: t.createdBy === userId,
      memberCount: t.members?.length ?? 0,
      members: t.members?.map((m: any) => ({
        userId: m.userId,
        name: m.user?.name,
        phone: m.user?.phone,
        orderIndex: m.orderIndex,
        isMe: m.userId === userId,
      })) ?? [],
      activeRound: t.rounds?.[0] ?? null,
      createdAt: t.createdAt,
    };
  }

  private _formatDetail(t: any, userId: string) {
    return {
      ...this._format(t, userId),
      rounds: t.rounds?.map((r: any) => ({
        id: r.id,
        roundNumber: r.roundNumber,
        beneficiaryId: r.beneficiaryId,
        targetAmount: r.targetAmount,
        collectedAmount: r.collectedAmount,
        status: r.status,
        dueDate: r.dueDate,
        completedAt: r.completedAt,
        contributions: r.contributions?.map((c: any) => ({
          userId: c.userId,
          name: c.user?.name,
          amount: c.amount,
          paidAt: c.paidAt,
          isMe: c.userId === userId,
        })) ?? [],
        myContribution: r.contributions?.find((c: any) => c.userId === userId) ?? null,
      })) ?? [],
    };
  }
}
