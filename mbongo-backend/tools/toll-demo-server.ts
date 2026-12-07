import 'reflect-metadata';
import { Module, Controller, Get, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { TollModule } from '../src/toll/toll.module';
import { AdminAuthModule } from '../src/admin-auth/admin-auth.module';
import { TollConnectors } from '../src/toll/toll.ports';
import {
  securityHeaders,
  requestLogger,
} from '../src/security/security.middleware';
@Controller()
class DemoHealth {
  @Get() health() {
    return { status: 'ok', mode: 'TOLL_DEMO', liveBanking: false };
  }
}
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
    TollModule,
    AdminAuthModule,
  ],
  controllers: [DemoHealth],
})
class TollDemoApplication {}
async function start() {
  const raw = process.env.TOLL_DEMO_DATABASE_URL;
  if (!raw) throw new Error('TOLL_DEMO_DATABASE_URL required');
  if (['production', 'staging'].includes(process.env.NODE_ENV ?? ''))
    throw new Error('Démonstration interdite en production et staging');
  const u = new URL(raw);
  if (
    u.hostname !== '127.0.0.1' ||
    u.port !== '54331' ||
    !/^\/mbongo_toll_demo_\d+$/.test(u.pathname)
  )
    throw new Error('Only the isolated local demo database is allowed');
  for (const key of [
    'DATABASE_URL',
    'MBONGO_URL',
    'DATABASE_URL_UNPOOLED',
    'MBONGO_URL_UNPOOLED',
  ])
    process.env[key] = raw;
  process.env.TOLL_DEMO_MODE = 'true';
  process.env.NODE_ENV = 'development';
  process.env.JWT_ACCESS_SECRET =
    'local-toll-demo-access-secret-not-for-any-live-environment';
  process.env.JWT_REFRESH_SECRET =
    'local-toll-demo-refresh-secret-not-for-any-live-environment';
  new TollConnectors().assertDemo();
  const app = await NestFactory.create(TollDemoApplication, {
    logger: ['error', 'warn'],
  });
  app.use(securityHeaders);
  app.use(requestLogger);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.listen(Number(process.env.TOLL_DEMO_PORT ?? 3338), '127.0.0.1');
  console.log(
    'Péage : API de démonstration locale prête. Aucun fournisseur réel n’est appelé.',
  );
}
start().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
