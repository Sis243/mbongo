import { PrismaService } from '../prisma/prisma.service';

export async function consumeOtp(prisma: PrismaService, phone: string, code: string, purpose: string, consume = true): Promise<boolean> {
  if (!/^[0-9+]{8,20}$/.test(phone ?? '') || !/^\d{6}$/.test(code ?? '') || !['register', 'login', 'reset'].includes(purpose)) return false;
  const consumed = await prisma.$queryRaw<{ matched: boolean }[]>`
    UPDATE "OtpCode" SET "attempts" = "attempts" + 1,
      "used" = (("code" = ${code} AND ${consume}) OR "attempts" + 1 >= 5)
    WHERE "id" = (
      SELECT "id" FROM "OtpCode"
      WHERE "phone" = ${phone} AND "purpose" = ${purpose}
        AND "email" IS NULL
        AND "used" = false AND "expiresAt" > NOW()
      ORDER BY "createdAt" DESC LIMIT 1
    ) AND "used" = false AND "expiresAt" > NOW() AND "attempts" < 5
    RETURNING ("code" = ${code}) AS "matched"
  `;
  return consumed.length === 1 && consumed[0].matched;
}
