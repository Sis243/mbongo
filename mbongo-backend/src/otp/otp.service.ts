import { financialTransaction } from '../common/financial-transaction';
import { consumeOtp } from './consume-otp';
import { BadRequestException, HttpException, Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { SmsAdapter } from '../sms/sms-adapter.interface';
import { BrevoEmailService } from '../common/brevo-email.service';
import { randomInt } from 'crypto';
import { isProductionLike, managedAccounts } from '../config/runtime-config';

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject('SMS_ADAPTER') private readonly sms: SmsAdapter,
    @Optional() private readonly email: BrevoEmailService,
  ) {}

  async requestOtp(
    phone: string,
    purpose: 'register' | 'login' | 'reset' = 'register',
    _emailAddress?: string,
    _name?: string,
  ) {
    if (managedAccounts()) throw new BadRequestException('Les comptes et réinitialisations sont gérés par votre administration.');
    if (!/^[0-9+]{8,20}$/.test(phone ?? '') || !['register', 'login', 'reset'].includes(purpose)) {
      throw new BadRequestException('Demande OTP invalide');
    }
    // SMS proves ownership of the supplied phone. Caller-provided email/name
    // cannot change the delivery destination for any purpose.
    if (purpose !== 'register') {
      const user = await this.prisma.user.findUnique({
        where: { phone }, select: { id: true },
      });
      if (!user) {
        return { sent: false, via: 'none', phone };
      }
    }
    const code = String(randomInt(100000, 1000000));
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const accountKey = `otp:${purpose}:${phone}`;
    await financialTransaction(this.prisma, async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${accountKey}, 0))`;
      const recent = await tx.$queryRaw<{ count: number }[]>`
        SELECT COUNT(*)::int AS "count" FROM "OtpCode"
        WHERE "phone" = ${phone} AND "purpose" = ${purpose}
          AND "createdAt" > NOW() - INTERVAL '10 minutes'
      `;
      if ((recent[0]?.count ?? 0) >= 3) throw new HttpException('Trop de demandes de code. Réessayez dans dix minutes.', 429);
      await tx.$executeRaw`
        UPDATE "OtpCode" SET "used" = true
        WHERE "phone" = ${phone} AND "purpose" = ${purpose} AND "used" = false
      `;
      await tx.$executeRaw`
        INSERT INTO "OtpCode" ("id", "phone", "email", "code", "purpose", "expiresAt")
        VALUES (gen_random_uuid()::text, ${phone}, NULL, ${code}, ${purpose}, ${expiresAt})
      `;
    });

    let smsSent = false;
    try {
      await this.sms.send(phone, `Votre code MBONGO: ${code}. Valable 10 min. Ne le partagez jamais.`);
      smsSent = true;
    } catch (_) {
      this.logger.warn('Échec de livraison OTP par SMS');
    }

    const isTest = process.env.OTP_TEST_MODE === 'true' && !isProductionLike();

    return {
      sent: smsSent,
      via: smsSent ? 'sms' : 'none',
      phone,
      ...(isTest && { code, note: 'TEST MODE — code visible en clair' }),
    };
  }

  async verifyOtp(
    phone: string,
    code: string,
    purpose: 'register' | 'login' | 'reset' = 'register',
    _email?: string,
  ) {
    // Preview only. Login/reset consume the code at the authorized operation;
    // consuming here broke the mobile verify -> reset journey.
    const result = await consumeOtp(this.prisma, phone, code, purpose, false);
    return result ? { valid: true } : { valid: false, reason: 'Code invalide ou expiré' };
  }
}
