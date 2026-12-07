import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaService } from '../src/prisma/prisma.service';
import { OtpService } from '../src/otp/otp.service';
import { consumeOtp } from '../src/otp/consume-otp';

async function main() {
  const raw = process.env.QA_DATABASE_URL;
  if (!raw) throw new Error('QA_DATABASE_URL required');
  const url = new URL(raw);
  if (url.hostname !== '127.0.0.1' || url.port !== '54331' || url.pathname !== '/mbongo_otp_qa') {
    throw new Error('Only the isolated local OTP QA database is allowed');
  }
  process.env.MBONGO_URL = raw;
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    // Fresh isolated database only: CREATE intentionally fails if it exists.
    await prisma.$executeRawUnsafe(`CREATE TABLE "OtpCode" (
      "id" TEXT PRIMARY KEY, "phone" TEXT NOT NULL, "code" TEXT NOT NULL,
      "purpose" TEXT NOT NULL DEFAULT 'register', "used" BOOLEAN NOT NULL DEFAULT false,
      "attempts" INTEGER NOT NULL DEFAULT 0, "expiresAt" TIMESTAMP(3) NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
    await prisma.$executeRawUnsafe(readFileSync(resolve('prisma/migrations/20261113010000_otp_email/migration.sql'), 'utf8'));
    // Legacy email codes must never prove ownership of a phone number.
    await prisma.$executeRaw`INSERT INTO "OtpCode" ("id","phone","email","code","purpose","expiresAt") VALUES ('legacy-email','+243000000002','owner@example.test','123456','register',NOW()+INTERVAL '10 minutes')`;
    assert.equal(await consumeOtp(prisma, '+243000000002', '123456', 'register'), false);
    const deliveries: { phone: string; code: string }[] = [];
    const service = new OtpService(prisma, {
      send: async (phone: string, message: string) => { deliveries.push({ phone, code: message.match(/MBONGO: ([0-9]{6})/)![1] }); },
    }, {
      sendOtp: async () => { throw new Error('Caller-provided email must never receive a phone OTP'); },
    } as never);
    const phone = '+243000000001';
    assert.equal((await service.requestOtp(phone, 'register', 'Owner@Example.test')).via, 'sms');
    const first = deliveries[0];
    assert.equal(first.phone, phone);
    assert.equal((await service.verifyOtp(phone, first.code, 'register', 'other@example.test')).valid, true);
    assert.equal(await consumeOtp(prisma, phone, first.code, 'register'), true);
    assert.equal(await consumeOtp(prisma, phone, first.code, 'register'), false);

    await service.requestOtp(phone, 'register', 'owner@example.test');
    const second = deliveries[1];
    const wrong = second.code === '100000' ? '100001' : '100000';
    for (let attempt = 0; attempt < 5; attempt++) {
      assert.equal(await consumeOtp(prisma, phone, wrong, 'register', false), false);
    }
    assert.equal(await consumeOtp(prisma, phone, second.code, 'register'), false);
    await service.requestOtp(phone, 'register', 'owner@example.test');
    await assert.rejects(service.requestOtp(phone, 'register', 'changed@example.test'), { status: 429 });
    assert.equal(deliveries.length, 3);
    console.log('PASS: legacy migration, legacy email-code rejection, SMS destination despite supplied email, preview, single consumption, five attempts and per-phone request limit across addresses');
  } finally {
    await prisma.$disconnect();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
