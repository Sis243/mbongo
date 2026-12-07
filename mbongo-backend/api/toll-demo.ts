import 'reflect-metadata';
import { Module, Controller, Get, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { timingSafeEqual } from 'crypto';
import { TollModule } from '../src/toll/toll.module';
import { AdminAuthModule } from '../src/admin-auth/admin-auth.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { isTollCloudDemo } from '../src/toll/toll.cloud-demo';
import { securityHeaders, authRateLimit } from '../src/security/security.middleware';
import type { IncomingMessage, ServerResponse } from 'http';

@Controller()
class DemoHealth {
  @Get() health() { return { status: 'ok', mode: 'TOLL_DEMO_ONLINE', liveBanking: false }; }
}
@Module({
  imports: [ConfigModule.forRoot({isGlobal:true,ignoreEnvFile:true}), TollModule, AdminAuthModule],
  controllers: [DemoHealth],
})
class TollOnlineDemoApplication {}
let cached: Promise<any> | undefined;
async function init() {
  if (!isTollCloudDemo()) throw Error('Online demonstration isolation check failed');
  const app = await NestFactory.create(TollOnlineDemoApplication,{logger:['error','warn']});
  const db=app.get(PrismaService);
  const marker=await db.$queryRawUnsafe<Array<{name:string}>>('SELECT name FROM "_TollDemoEnvironment" WHERE name=\'MBONGO_FICTITIOUS_TEST_ONLY_20261118\'');
  if(marker.length!==1 || await db.user.count() || await db.wallet.count() || await db.tollCompany.count({where:{mode:{not:'DEMO'}}})) throw Error('Non-demo data refused');
  app.use(securityHeaders);
  app.use(authRateLimit);
  app.useGlobalPipes(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true,transform:true}));
  await app.init();
  return app.getHttpAdapter().getInstance();
}
export default async function handler(req:IncomingMessage,res:ServerResponse) {
  res.setHeader('Cache-Control','no-store');
  const pathname=new URL(req.url??'/', 'https://demo.invalid').pathname;
  if(pathname!=='/') {
    const given=Buffer.from(String(req.headers['x-toll-demo-gateway']??''));
    const expected=Buffer.from(process.env.TOLL_DEMO_GATEWAY_SECRET??'');
    if(expected.length<48 || given.length!==expected.length || !timingSafeEqual(given,expected)) {
      res.writeHead(404,{'Content-Type':'application/json'});res.end(JSON.stringify({message:'Route inconnue'}));return;
    }
  }
  try { cached??=init().catch(e=>{cached=undefined;throw e});const app=await cached;app(req,res); }
  catch {res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({message:'Démonstration temporairement indisponible'}));}
}
