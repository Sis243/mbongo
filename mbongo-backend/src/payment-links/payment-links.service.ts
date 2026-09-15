import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PaymentLinksService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: { title: string; amount: number; currency?: string; description?: string }) {
    return this.prisma.paymentLink.create({
      data: {
        userId,
        title: dto.title.trim(),
        amount: dto.amount,
        currency: dto.currency ?? 'CDF',
        description: dto.description?.trim(),
      },
    });
  }

  async listMine(userId: string) {
    const links = await this.prisma.paymentLink.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return { links };
  }

  async deleteOne(userId: string, id: string) {
    const link = await this.prisma.paymentLink.findUnique({ where: { id } });
    if (!link || link.userId !== userId) throw new NotFoundException('Lien introuvable');
    await this.prisma.paymentLink.delete({ where: { id } });
    return { ok: true };
  }
}
