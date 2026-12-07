import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { decimal } from './money';
import { readExchangeRates } from '../exchange/exchange-rates';

// Both cash paths share this lock. The limit is denominated in CDF, including USD operations.
export async function assertCashLimit(tx: Prisma.TransactionClient, agent: { id: string; dailyCashInLimit: Prisma.Decimal; dailyCashOutLimit: Prisma.Decimal }, operation: 'DEPOSIT' | 'WITHDRAWAL', amount: Prisma.Decimal, currency: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`agent-cash:${agent.id}`}, 0))`;
  const rate = decimal((await readExchangeRates(tx)).referenceRate);
  // Business day in Kinshasa (UTC+1), independent of the server timezone.
  const kinshasa = new Date(Date.now() + 60 * 60 * 1000);
  const start = new Date(Date.UTC(kinshasa.getUTCFullYear(), kinshasa.getUTCMonth(), kinshasa.getUTCDate(), -1));
  const rows = await tx.transaction.groupBy({ by: ['currency'], where: { agentId: agent.id, status: 'SUCCESS', type: { startsWith: operation }, createdAt: { gte: start } }, _sum: { amount: true } });
  const used = rows.reduce((sum, row) => sum.plus(decimal(row._sum.amount ?? 0).times(row.currency === 'USD' ? rate : 1)), decimal(0));
  const limit = operation === 'DEPOSIT' ? agent.dailyCashInLimit : agent.dailyCashOutLimit;
  if (used.plus(decimal(amount).times(currency === 'USD' ? rate : 1)).greaterThan(limit)) throw new BadRequestException('Plafond journalier agent dépassé (équivalent CDF)');
}
