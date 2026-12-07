import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  Body,
  Post,
  BadRequestException,
  Controller,
  Get,
  ValidationPipe,
  type ExecutionContext,
} from '@nestjs/common';
import { IsString } from 'class-validator';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../src/prisma/prisma.service';
import { PaymentLinksService } from '../src/payment-links/payment-links.service';
import { PaymentLinksController } from '../src/payment-links/payment-links.controller';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';
import { MoneyResponseInterceptor } from '../src/common/money-response.interceptor';

async function main() {
  const raw = process.env.QA_DATABASE_URL!;
  const target = new URL(raw);
  if (
    target.hostname !== '127.0.0.1' ||
    target.port !== '54332' ||
    !/^\/mbongo_native_links_qa_\d+$/.test(target.pathname)
  )
    throw Error('Isolated local native QA database required');
  for (const key of [
    'DATABASE_URL',
    'DATABASE_URL_UNPOOLED',
    'MBONGO_URL',
    'MBONGO_URL_UNPOOLED',
  ])
    process.env[key] = raw;
  process.env.NODE_ENV = 'test';
  const db = new PrismaService();
  await db.$connect();
  assert.equal(
    await db.user.count(),
    0,
    'Fresh database only, never erases fixtures',
  );
  for (const [i, id] of ['owner', 'payer'].entries())
    await db.user.create({
      data: {
        id,
        name: `Native QA ${id}`,
        phone: '+24300000000' + (i + 1),
        pinHash: 'not-a-login',
        wallet: { create: { balance: 10000, usdBalance: 100 } },
        kycSubmissions: { create: { status: 'APPROVED' } },
      },
    });
  await db.transactionFee.upsert({
    where: { id: 'payment-link' },
    create: {
      id: 'payment-link',
      title: 'QA links',
      fixedFee: 0,
      percentFee: 1,
      minAmount: 0,
      maxAmount: 5000000,
    },
    update: { fixedFee: 0, percentFee: 1, minAmount: 0, maxAmount: 5000000 },
  });
  const links = new PaymentLinksService(db);
  const link = await links.create('owner', {
    title: 'Recette native lien CDF',
    amount: 1000,
    currency: 'CDF',
  });
  class QaPinDto {
    @IsString() pin!: string;
  }
  @Controller()
  class EvidenceController {
    @Post('auth/verify-pin') verifyPin(@Body() body: QaPinDto) {
      if (body.pin !== '1234')
        throw new BadRequestException('PIN de recette incorrect');
      return { ok: true };
    }
    @Get('qa/evidence') async evidence() {
      const payer = await db.wallet.findUniqueOrThrow({
        where: { userId: 'payer' },
      });
      const owner = await db.wallet.findUniqueOrThrow({
        where: { userId: 'owner' },
      });
      const settled = await db.paymentLink.findUniqueOrThrow({
        where: { id: link.id },
        include: { settlement: { include: { transaction: true } } },
      });
      return {
        payer: { balance: payer.balance, usdBalance: payer.usdBalance },
        owner: { balance: owner.balance, usdBalance: owner.usdBalance },
        link: { id: link.id, status: settled.status },
        receipt: settled.settlement?.transaction.reference ?? null,
        settlements: await db.paymentLinkSettlement.count(),
        ledgerEntries: await db.walletLedgerEntry.count(),
      };
    }
  }
  const module = await Test.createTestingModule({
    controllers: [PaymentLinksController, EvidenceController],
    providers: [{ provide: PaymentLinksService, useValue: links }],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue({
      canActivate(ctx: ExecutionContext) {
        ctx.switchToHttp().getRequest<{ user: unknown }>().user = {
          userId: 'payer',
        };
        return true;
      },
    })
    .compile();
  const app = module.createNestApplication({ logger: false });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalInterceptors(new MoneyResponseInterceptor());
  await app.listen(3397, '127.0.0.1');
  writeFileSync(
    resolve(__dirname, '../../.release/qa-20261130/native-link.json'),
    JSON.stringify({
      id: link.id,
      url: link.paymentUrl,
      api: 'http://127.0.0.1:3397',
    }),
  );
  console.log(
    'Native QA server on localhost:3397; fictitious accounts only. ' +
      link.paymentUrl,
  );
  const close = async () => {
    await app.close();
    await db.$disconnect();
    process.exit(0);
  };
  process.once('SIGINT', () => {
    void close();
  });
  process.once('SIGTERM', () => {
    void close();
  });
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
