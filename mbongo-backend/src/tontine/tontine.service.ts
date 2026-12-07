import { decimal } from '../common/money';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { randomInt } from 'node:crypto';
import {
  Prisma,
  type Tontine,
  type TontineMember,
  type TontineRound,
  type TontineContribution,
  type User,
} from '@prisma/client';
import {
  balanceField,
  financialTransaction,
  positiveAmount,
} from '../common/financial-transaction';
import { CreateTontineDto } from './dto/tontine.dto';
import {
  communityFee,
  communityFeePolicy,
  confirmCommunityFee,
} from '../common/community-fees';

type ContributionView = TontineContribution & {
  user?: Pick<User, 'id' | 'name'>;
};
type RoundView = TontineRound & { contributions?: ContributionView[] };
type TontineView = Tontine & {
  members?: (TontineMember & { user?: Pick<User, 'id' | 'name' | 'phone'> })[];
  rounds?: RoundView[];
};

@Injectable()
export class TontineService {
  constructor(private readonly prisma: PrismaService) {}

  private generateCode(): string {
    return Array.from(
      { length: 6 },
      () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[randomInt(36)],
    ).join('');
  }

  async quote(dto: CreateTontineDto) {
    positiveAmount(dto.amount);
    return financialTransaction(this.prisma, async (tx) => {
      const currency = dto.currency ?? 'CDF';
      const policy = await communityFeePolicy(tx, 'tontine', currency);
      const gross = decimal(dto.amount).times(dto.maxMembers);
      const fee = communityFee(gross, policy);
      if (fee.greaterThanOrEqualTo(gross))
        throw new BadRequestException('Le pot doit rester supérieur aux frais');
      return {
        currency,
        percentFee: policy.percentFee.toNumber(),
        fixedFee: policy.fixedFee.toNumber(),
        grossAmount: gross.toNumber(),
        fee: fee.toNumber(),
        netAmount: gross.minus(fee).toNumber(),
        estimated: true,
      };
    });
  }

  async invitation(inviteCode: string) {
    const group = await this.prisma.tontine.findUnique({
      where: { inviteCode: inviteCode.trim().toUpperCase() },
      include: { members: { select: { id: true } } },
    });
    if (!group || group.status !== 'PENDING')
      throw new NotFoundException('Invitation indisponible');
    return {
      name: group.name,
      amount: group.amount,
      currency: group.currency,
      memberCount: group.members.length,
      maxMembers: group.maxMembers,
      percentFee: group.payoutFeePercent,
      fixedFee: group.payoutFixedFee,
    };
  }

  async create(userId: string, dto: CreateTontineDto) {
    balanceField(dto.currency ?? 'CDF');
    positiveAmount(dto.amount);
    if (!dto.name.trim())
      throw new BadRequestException('Le nom est obligatoire');
    if ((dto.currency ?? 'CDF') === 'CDF' && dto.amount < 500)
      throw new BadRequestException('Cotisation minimum : 500 CDF');
    let inviteCode: string;
    let tries = 0;
    do {
      inviteCode = this.generateCode();
      tries++;
    } while (
      tries < 10 &&
      (await this.prisma.tontine.findUnique({ where: { inviteCode } }))
    );

    return financialTransaction(this.prisma, async (tx) => {
      const policy = await communityFeePolicy(
        tx,
        'tontine',
        dto.currency ?? 'CDF',
      );
      confirmCommunityFee(policy, dto);
      const tontine = await tx.tontine.create({
        data: {
          name: dto.name.trim(),
          emoji: dto.emoji,
          inviteCode,
          amount: dto.amount,
          payoutFeePercent: policy.percentFee,
          payoutFixedFee: policy.fixedFee,
          currency: dto.currency ?? 'CDF',
          frequency: dto.frequency ?? 'MONTHLY',
          maxMembers: dto.maxMembers,
          createdBy: userId,
          members: {
            create: { userId, orderIndex: 0 },
          },
        },
        include: {
          members: {
            include: {
              user: { select: { id: true, name: true, phone: true } },
            },
          },
        },
      });
      return this._format(tontine, userId);
    });
  }

  async findMine(userId: string) {
    const memberships = await this.prisma.tontineMember.findMany({
      where: { userId },
      include: {
        tontine: {
          include: {
            members: {
              include: {
                user: { select: { id: true, name: true, phone: true } },
              },
            },
            rounds: {
              orderBy: { roundNumber: 'asc' },
              take: 1,
              where: { status: { in: ['ACTIVE', 'OVERDUE'] } },
            },
          },
        },
      },
      orderBy: { joinedAt: 'desc' },
    });
    return memberships.map((m) => this._format(m.tontine, userId));
  }

  async getDetail(tontineId: string, userId: string) {
    const tontine = await this.prisma.tontine.findUnique({
      where: { id: tontineId },
      include: {
        members: {
          include: { user: { select: { id: true, name: true, phone: true } } },
          orderBy: { orderIndex: 'asc' },
        },
        rounds: {
          orderBy: { roundNumber: 'asc' },
          include: {
            contributions: {
              include: { user: { select: { id: true, name: true } } },
            },
          },
        },
      },
    });
    if (!tontine) throw new NotFoundException('Likelemba introuvable');
    const isMember = tontine.members.some((m) => m.userId === userId);
    if (!isMember && tontine.createdBy !== userId)
      throw new BadRequestException('Accès refusé');
    return this._formatDetail(tontine, userId);
  }

  async join(
    inviteCode: string,
    userId: string,
    accepted?: { acceptedFeePercent?: number; acceptedFixedFee?: number },
  ) {
    inviteCode = inviteCode.trim().toUpperCase();
    return financialTransaction(this.prisma, async (tx) => {
      const tontine = await tx.tontine.findUnique({
        where: { inviteCode },
        include: { members: true },
      });
      if (!tontine) throw new NotFoundException("Code d'invitation invalide");
      if (tontine.status !== 'PENDING')
        throw new BadRequestException('Ce cercle Likelemba est déjà démarrée');
      if (tontine.members.some((m) => m.userId === userId))
        throw new BadRequestException('Vous êtes déjà membre');
      if (tontine.members.length >= tontine.maxMembers)
        throw new BadRequestException('Ce cercle Likelemba est complète');
      confirmCommunityFee(
        {
          percentFee: decimal(tontine.payoutFeePercent ?? 0),
          fixedFee: decimal(tontine.payoutFixedFee ?? 0),
        },
        accepted,
      );

      const orderIndex = tontine.members.length;
      await tx.tontineMember.create({
        data: { tontineId: tontine.id, userId, orderIndex },
      });

      return { ok: true, tontineId: tontine.id };
    });
  }

  async setOrder(tontineId: string, userId: string, userIds: string[]) {
    return financialTransaction(this.prisma, async (tx) => {
      const tontine = await tx.tontine.findUnique({ where: { id: tontineId }, include: { members: true } });
      if (!tontine) throw new NotFoundException('Likelemba introuvable');
      if (tontine.createdBy !== userId) throw new BadRequestException('Seul le créateur peut modifier l’ordre');
      if (tontine.status !== 'PENDING') throw new BadRequestException('Ordre figé après le démarrage');
      if (userIds.length !== tontine.members.length || new Set(userIds).size !== userIds.length ||
          tontine.members.some((member) => !userIds.includes(member.userId))) {
        throw new BadRequestException('Indiquez chaque membre une seule fois');
      }
      for (const [orderIndex, memberId] of userIds.entries()) {
        await tx.tontineMember.update({ where: { tontineId_userId: { tontineId, userId: memberId } }, data: { orderIndex } });
      }
      return { ok: true };
    });
  }

  async start(tontineId: string, userId: string) {
    return financialTransaction(this.prisma, async (tx) => {
      const tontine = await tx.tontine.findUnique({
        where: { id: tontineId },
        include: { members: true },
      });
      if (!tontine) throw new NotFoundException('Likelemba introuvable');
      if (tontine.createdBy !== userId)
        throw new BadRequestException('Seul le créateur peut démarrer');
      if (tontine.status !== 'PENDING')
        throw new BadRequestException('Déjà démarrée');
      if (tontine.members.length < 2)
        throw new BadRequestException('Au moins 2 membres requis');
      await this._startTontine(tontineId, tx);
      return { ok: true };
    });
  }

  private async _startTontine(tontineId: string, tx: Prisma.TransactionClient) {
    const tontine = await tx.tontine.findUnique({
      where: { id: tontineId },
      include: { members: { orderBy: { orderIndex: 'asc' } } },
    });
    if (!tontine) return;
    const now = new Date();
    const daysMap: Record<string, number> = {
      WEEKLY: 7,
      BIWEEKLY: 14,
      MONTHLY: 30,
    };
    const days = daysMap[tontine.frequency] ?? 30;
    const gross = decimal(tontine.amount).times(tontine.members.length);
    const payoutFee = communityFee(gross, {
      percentFee: decimal(tontine.payoutFeePercent ?? 0),
      fixedFee: decimal(tontine.payoutFixedFee ?? 0),
    });
    if (payoutFee.greaterThanOrEqualTo(gross))
      throw new BadRequestException('Le pot doit rester supérieur aux frais');

    const rounds = tontine.members.map((m, i) => {
      const dueDate = new Date(now);
      dueDate.setDate(dueDate.getDate() + days * (i + 1));
      return {
        tontineId,
        roundNumber: i + 1,
        beneficiaryId: m.userId,
        targetAmount: gross,
        payoutFee,
        netPayoutAmount: gross.minus(payoutFee),
        status: i === 0 ? 'ACTIVE' : 'PENDING',
        dueDate,
      };
    });

    await tx.tontine.update({
      where: { id: tontineId },
      data: { status: 'ACTIVE', startDate: now },
    });
    for (const round of rounds) await tx.tontineRound.create({ data: round });
  }

  async contribute(tontineId: string, userId: string, roundId?: string, amount?: number, idempotencyKey?: string) {
    if (amount !== undefined) {
      positiveAmount(amount);
      if (!roundId || !idempotencyKey) throw new BadRequestException('Tour et clé de cotisation obligatoires');
    }
    const key = idempotencyKey ? `tontine-contribution:${userId}:${idempotencyKey}` : undefined;
    return financialTransaction(this.prisma, async (tx) => {
      if (key) {
        const previous = await tx.transaction.findUnique({ where: { idempotencyKey: key } });
        if (previous) {
          const metadata = JSON.parse(previous.metadata ?? '{}') as Record<string, unknown>;
          if (previous.type !== 'TONTINE_CONTRIBUTION' || previous.senderId !== userId || metadata.tontineId !== tontineId ||
              metadata.roundId !== roundId || (amount !== undefined && !previous.amount.equals(amount))) {
            throw new BadRequestException('Cette clé correspond à une autre cotisation');
          }
          return { ok: true, paid: previous.amount, roundComplete: metadata.roundComplete === true, replayed: true };
        }
      }
      const tontine = await tx.tontine.findUnique({
        where: { id: tontineId },
        include: {
          members: true,
          rounds: { where: { status: { in: ['ACTIVE', 'OVERDUE'] } }, take: 1 },
        },
      });
      if (!tontine) throw new NotFoundException('Likelemba introuvable');
      if (tontine.status !== 'ACTIVE')
        throw new BadRequestException('Likelemba non actif');
      if (!tontine.members.some((m) => m.userId === userId))
        throw new BadRequestException("Vous n'êtes pas membre");

      const round = tontine.rounds[0];
      if (!round) throw new BadRequestException('Aucun tour actif');
      if (roundId && round.id !== roundId)
        throw new BadRequestException(
          'Ce tour est terminé. Actualisez la Likelemba avant de cotiser au suivant.',
        );

      const alreadyPaid = await tx.tontineContribution.findUnique({
        where: { roundId_userId: { roundId: round.id, userId } },
      });
      const paid = decimal(alreadyPaid?.amount ?? 0);
      const remaining = decimal(tontine.amount).minus(paid);
      if (remaining.lessThanOrEqualTo(0))
        throw new BadRequestException('Vous avez déjà cotisé pour ce tour');
      const payment = amount === undefined ? remaining : decimal(amount);
      if (payment.greaterThan(remaining)) throw new BadRequestException('Le montant dépasse le reste à cotiser');

      const field = balanceField(tontine.currency);
      const wallet = await tx.wallet.findUnique({ where: { userId } });
      if (!wallet || decimal(wallet[field]).lessThan(payment))
        throw new BadRequestException('Solde insuffisant');

      const newCollected = decimal(round.collectedAmount).plus(payment);
      if (newCollected.greaterThan(round.targetAmount)) throw new BadRequestException('Caisse incohérente : contactez le support');
      const allPaid = newCollected.equals(round.targetAmount);

      // Deduct from contributor wallet
      const debit = await tx.wallet.updateMany({
        where: { userId, [field]: { gte: payment } },
        data: { [field]: { decrement: payment } },
      });
      if (debit.count !== 1) throw new BadRequestException('Solde insuffisant');
      const contributionTx = await tx.transaction.create({ data: {
        type: 'TONTINE_CONTRIBUTION', status: 'SUCCESS', senderId: userId,
        amount: payment, fee: 0, currency: tontine.currency, idempotencyKey: key,
        metadata: JSON.stringify({ tontineId, roundId: round.id, roundComplete: allPaid }),
      } });
      await tx.walletLedgerEntry.create({
        data: {
          walletId: wallet.id,
          transactionId: contributionTx.id,
          entryType: 'TONTINE_CONTRIBUTION',
          direction: 'DEBIT',
          amount: payment,
          balanceBefore: wallet[field],
          balanceAfter: decimal(wallet[field]).minus(payment),
          metadata: JSON.stringify({
            currency: tontine.currency,
            tontineId,
            roundId: round.id,
          }),
          description: `Likelemba "${tontine.name}" — Tour ${round.roundNumber}`,
        },
      });

      // Record contribution
      await tx.tontineContribution.upsert({
        where: { roundId_userId: { roundId: round.id, userId } },
        create: {
          roundId: round.id,
          userId,
          amount: payment,
          currency: tontine.currency,
        },
        update: { amount: { increment: payment }, paidAt: new Date() },
      });

      // Update round collected amount
      await tx.tontineRound.update({
        where: { id: round.id },
        data: { collectedAmount: newCollected },
      });

      if (allPaid) {
        // Transfer pot to beneficiary
        const benWallet = await tx.wallet.findUnique({
          where: { userId: round.beneficiaryId },
        });
        if (!benWallet)
          throw new NotFoundException('Portefeuille bénéficiaire introuvable');
        {
          const net = decimal(round.netPayoutAmount ?? round.targetAmount);
          const fee = decimal(round.payoutFee ?? 0);
          const payout = await tx.transaction.create({
            data: {
              type: 'TONTINE_PAYOUT',
              status: 'SUCCESS',
              amount: net,
              fee,
              currency: tontine.currency,
              receiverId: round.beneficiaryId,
              idempotencyKey: `tontine-pot:${round.id}`,
              metadata: JSON.stringify({
                tontineId,
                roundId: round.id,
                grossAmount: round.targetAmount,
                netAmount: net,
                fee,
                feeBearer: 'BENEFICIARY',
              }),
            },
          });
          await tx.wallet.update({
            where: { userId: round.beneficiaryId },
            data: { [field]: { increment: net } },
          });
          await tx.walletLedgerEntry.create({
            data: {
              walletId: benWallet.id,
              transactionId: payout.id,
              entryType: 'TONTINE_POT',
              direction: 'CREDIT',
              amount: net,
              balanceBefore: benWallet[field],
              balanceAfter: decimal(benWallet[field]).plus(net),
              metadata: JSON.stringify({
                currency: tontine.currency,
                tontineId,
                roundId: round.id,
                grossAmount: round.targetAmount,
                fee,
              }),
              description: `Likelemba "${tontine.name}" — Pot tour ${round.roundNumber}`,
            },
          });
        }
        // Complete this round
        await tx.tontineRound.update({
          where: { id: round.id },
          data: { status: 'COMPLETED', completedAt: new Date() },
        });

        // Activate next round or complete tontine
        const nextRound = await tx.tontineRound.findFirst({
          where: { tontineId, status: 'PENDING' },
          orderBy: { roundNumber: 'asc' },
        });
        if (nextRound) {
          await tx.tontineRound.update({
            where: { id: nextRound.id },
            data: { status: 'ACTIVE' },
          });
        } else {
          await tx.tontine.update({
            where: { id: tontineId },
            data: { status: 'COMPLETED' },
          });
        }
      }
      return { ok: true, paid: payment, remaining: remaining.minus(payment), roundComplete: allPaid };
    }, true);
  }

  async checkOverdueRounds(tontineId: string, userId: string) {
    await this.getDetail(tontineId, userId);
    const tontine = await this.prisma.tontine.findUnique({
      where: { id: tontineId },
    });
    if (!tontine) throw new NotFoundException('Likelemba introuvable');
    if (tontine.status !== 'ACTIVE') return { checked: true, overdue: 0 };

    const now = new Date();
    const overdueRounds = await this.prisma.tontineRound.findMany({
      where: { tontineId, status: 'ACTIVE', dueDate: { lt: now } },
    });

    if (overdueRounds.length === 0) return { checked: true, overdue: 0 };

    await this.prisma.tontineRound.updateMany({
      where: { id: { in: overdueRounds.map((r) => r.id) }, status: 'ACTIVE' },
      data: { status: 'OVERDUE' },
    });

    return { checked: true, overdue: overdueRounds.length };
  }

  async cancel(tontineId: string, userId: string) {
    return financialTransaction(this.prisma, async (tx) => {
      const tontine = await tx.tontine.findUnique({ where: { id: tontineId } });
      if (!tontine) throw new NotFoundException('Likelemba introuvable');
      if (tontine.createdBy !== userId)
        throw new BadRequestException('Seul le créateur peut annuler');
      if (tontine.status === 'COMPLETED')
        throw new BadRequestException('Tontine déjà terminée');
      if (tontine.status === 'CANCELLED') return { ok: true };
      // Once a pot has been distributed, cancellation would leave future
      // beneficiaries unpaid. Require completion of the agreed cycle instead.
      const distributed = await tx.tontineRound.count({
        where: { tontineId, status: 'COMPLETED' },
      });
      if (distributed > 0)
        throw new BadRequestException(
          'Annulation impossible après distribution du premier pot',
        );
      const field = balanceField(tontine.currency);
      const contributions = await tx.tontineContribution.findMany({
        where: { round: { tontineId } },
      });
      for (const contribution of contributions) {
        const wallet = await tx.wallet.update({
          where: { userId: contribution.userId },
          data: { [field]: { increment: contribution.amount } },
        });
        await tx.walletLedgerEntry.create({
          data: {
            walletId: wallet.id,
            entryType: 'TONTINE_REFUND',
            direction: 'CREDIT',
            amount: contribution.amount,
            balanceBefore: decimal(wallet[field]).minus(contribution.amount),
            balanceAfter: wallet[field],
            description: tontine.name,
            metadata: JSON.stringify({
              tontineId,
              roundId: contribution.roundId,
              currency: tontine.currency,
            }),
          },
        });
      }
      await tx.tontineRound.updateMany({
        where: { tontineId },
        data: { status: 'CANCELLED', collectedAmount: 0 },
      });
      await tx.tontine.update({
        where: { id: tontineId },
        data: { status: 'CANCELLED' },
      });
      return { ok: true };
    });
  }

  private _format(t: TontineView, userId: string) {
    return {
      id: t.id,
      name: t.name,
      emoji: t.emoji,
      inviteCode: t.inviteCode,
      amount: t.amount,
      payoutFeePercent: t.payoutFeePercent ?? 0,
      payoutFixedFee: t.payoutFixedFee ?? 0,
      currency: t.currency,
      frequency: t.frequency,
      maxMembers: t.maxMembers,
      status: t.status,
      startDate: t.startDate,
      isCreator: t.createdBy === userId,
      memberCount: t.members?.length ?? 0,
      members:
        t.members?.map((m) => ({
          userId: m.userId,
          name: m.user?.name,
          phone: m.user?.phone,
          orderIndex: m.orderIndex,
          isMe: m.userId === userId,
        })) ?? [],
      activeRound:
        t.rounds?.find((r) => ['ACTIVE', 'OVERDUE'].includes(r.status)) ?? null,
      createdAt: t.createdAt,
    };
  }

  private _formatDetail(t: TontineView, userId: string) {
    return {
      ...this._format(t, userId),
      rounds:
        t.rounds?.map((r) => ({
          id: r.id,
          roundNumber: r.roundNumber,
          beneficiaryId: r.beneficiaryId,
          targetAmount: r.targetAmount,
          payoutFee: r.payoutFee ?? 0,
          netPayoutAmount: r.netPayoutAmount ?? r.targetAmount,
          collectedAmount: r.collectedAmount,
          status: r.status,
          dueDate: r.dueDate,
          completedAt: r.completedAt,
          contributions:
            r.contributions?.map((c) => ({
              userId: c.userId,
              name: c.user?.name,
              amount: c.amount,
              paidAt: c.paidAt,
              isMe: c.userId === userId,
            })) ?? [],
          myContribution:
            r.contributions?.find((c) => c.userId === userId) ?? null,
          myRemaining: Prisma.Decimal.max(0, decimal(t.amount).minus(r.contributions?.find((c) => c.userId === userId)?.amount ?? 0)),
          memberProgress: t.members?.map((member) => {
            const paid = decimal(r.contributions?.find((c) => c.userId === member.userId)?.amount ?? 0);
            return { userId: member.userId, paid, remaining: Prisma.Decimal.max(0, decimal(t.amount).minus(paid)) };
          }) ?? [],
        })) ?? [],
    };
  }
}
