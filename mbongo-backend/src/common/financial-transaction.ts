import { exactAmount } from './money';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

// Keep reads and writes in one serializable transaction. Retrying only a
// database serialization conflict is safe: the failed attempt was rolled back.
export async function financialTransaction<T>(prisma: PrismaService, work: (tx: Prisma.TransactionClient) => Promise<T>, retryIdempotencyCollision = false): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await prisma.$transaction(work, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      const failure = error as { code?: string; meta?: { target?: string[] } };
      // Only keyed callers opt in: after rollback, the next attempt reads and
      // validates the winning operation before making any balance movement.
      const keyCollision = retryIdempotencyCollision && failure.code === 'P2002' && failure.meta?.target?.includes('idempotencyKey');
      if (failure.code !== 'P2034' && !keyCollision) throw error;
    }
  }
  throw new ServiceUnavailableException('Opération concurrente. Veuillez réessayer.');
}

export function balanceField(currency: string): 'balance' | 'usdBalance' {
  if (currency !== 'CDF' && currency !== 'USD') throw new BadRequestException('Devise non prise en charge');
  return currency === 'USD' ? 'usdBalance' : 'balance';
}

export function positiveAmount(amount: number) {
  exactAmount(amount);
}
