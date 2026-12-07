import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export const CASH_AGENT_CODE_PREFIX = 'CDC-MBG-AGT-';

// Called inside the same serializable transaction as the agent creation.
export async function nextCashAgentCode(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('cash-agent-code-sequence', 0))`;
  const key = 'cash_agent_code_sequence';
  const stored = await tx.appSetting.findUnique({ where: { key } });
  const rows = await tx.$queryRaw<{ maximum: number }[]>`SELECT COALESCE(MAX(CAST(RIGHT("code", 6) AS INTEGER)), 0) AS maximum FROM "CashAgent" WHERE "code" ~ '^CDC-MBG-AGT-[0-9]{6}$'`;
  const previous = stored ? Number(stored.value) : 0;
  if (!Number.isSafeInteger(previous) || previous < 0) throw new BadRequestException('Compteur des codes agents invalide');
  const next = Math.max(previous, rows[0]?.maximum ?? 0) + 1;
  if (next > 999999) throw new BadRequestException('La série des codes agents est épuisée. Contactez la direction.');
  await tx.appSetting.upsert({ where: { key }, create: { key, value: String(next) }, update: { value: String(next) } });
  return `${CASH_AGENT_CODE_PREFIX}${String(next).padStart(6, '0')}`;
}
