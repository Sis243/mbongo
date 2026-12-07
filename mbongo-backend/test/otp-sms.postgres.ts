import { strict as assert } from 'node:assert';
import { PrismaService } from '../src/prisma/prisma.service';
import { OtpService } from '../src/otp/otp.service';
import { consumeOtp } from '../src/otp/consume-otp';

async function main() {
  const raw = process.env.QA_DATABASE_URL;
  if (!raw) throw new Error('QA_DATABASE_URL required');
  const url = new URL(raw);
  if (url.hostname !== '127.0.0.1' || url.port !== '54331' || url.pathname !== '/mbongo_sms_qa') throw new Error('Only isolated local SMS QA is allowed');
  process.env.MBONGO_URL = raw;
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    await prisma.$executeRawUnsafe(`CREATE TABLE "OtpCode" (
      "id" TEXT PRIMARY KEY, "phone" TEXT NOT NULL, "email" TEXT,
      "code" TEXT NOT NULL, "purpose" TEXT NOT NULL, "used" BOOLEAN NOT NULL DEFAULT false,
      "attempts" INTEGER NOT NULL DEFAULT 0, "expiresAt" TIMESTAMP(3) NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
    await prisma.$executeRaw`INSERT INTO "OtpCode" ("id","phone","email","code","purpose","expiresAt") VALUES ('legacy-email','+243000000002','owner@example.test','123456','register',NOW()+INTERVAL '10 minutes')`;
    assert.equal(await consumeOtp(prisma, '+243000000002', '123456', 'register'), false, 'Email proof must not become phone proof');
    const codes: string[] = [];
    const service = new OtpService(prisma, { send: async (_phone: string, message: string) => { codes.push(message.match(/MBONGO: ([0-9]{6})/)![1]); } }, undefined as never);
    const phone = '+243000000001';
    assert.equal((await service.requestOtp(phone, 'register')).via, 'sms');
    assert.equal(await consumeOtp(prisma, phone, codes[0], 'login'), false, 'Purpose isolation');
    assert.equal((await service.verifyOtp(phone, codes[0], 'register')).valid, true);
    assert.equal(await consumeOtp(prisma, phone, codes[0], 'register'), true);
    assert.equal(await consumeOtp(prisma, phone, codes[0], 'register'), false);
    await service.requestOtp(phone, 'register');
    const wrong = codes[1] === '100000' ? '100001' : '100000';
    for (let i = 0; i < 5; i++) assert.equal(await consumeOtp(prisma, phone, wrong, 'register', false), false);
    assert.equal(await consumeOtp(prisma, phone, codes[1], 'register'), false);
    await service.requestOtp(phone, 'register');
    await assert.rejects(service.requestOtp(phone, 'register'), { status: 429 });
    assert.equal(codes.length, 3);
    console.log('PASS: SMS proof, email-proof rejection, purpose isolation, preview, single use, attempts and request limits');
  } finally { await prisma.$disconnect(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
