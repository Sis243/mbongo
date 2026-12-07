import { Controller, Get, INestApplication, UseGuards } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import request from 'supertest';
import { JwtStrategy } from './jwt.strategy';
import { JwtAuthGuard } from './jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';

@Controller('probe')
class ProbeController {
  @Get()
  @UseGuards(JwtAuthGuard)
  get() { return { allowed: true }; }
}

describe('Real JWT/Passport HTTP boundary, database replaced locally', () => {
  let app: INestApplication;
  const secret = 'isolated-test-secret-for-http-only';
  const db = { userSession: { findUnique: jest.fn() } };
  const session = () => ({ id: 's', userId: 'a', revokedAt: null, expiresAt: new Date(Date.now() + 60000), user: { phone: '+243100000000', status: 'ACTIVE' } });
  const jwt = new JwtService({ secret });
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [PassportModule], controllers: [ProbeController],
      providers: [JwtStrategy, { provide: ConfigService, useValue: { get: () => secret } }, { provide: PrismaService, useValue: db }],
    }).compile();
    app = module.createNestApplication(); await app.init();
  });
  afterAll(async () => { await app.close(); });
  it('accepts a current token and refuses the same token after logout or suspension', async () => {
    const token = jwt.sign({ sub: 'a', sid: 's', type: 'access' }, { expiresIn: '1m' });
    db.userSession.findUnique.mockResolvedValue(session());
    await request(app.getHttpServer()).get('/probe').auth(token, { type: 'bearer' }).expect(200);
    db.userSession.findUnique.mockResolvedValue({ ...session(), revokedAt: new Date() });
    await request(app.getHttpServer()).get('/probe').auth(token, { type: 'bearer' }).expect(401);
    db.userSession.findUnique.mockResolvedValue({ ...session(), user: { phone: '+243100000000', status: 'SUSPENDED' } });
    await request(app.getHttpServer()).get('/probe').auth(token, { type: 'bearer' }).expect(401);
  });
  it('refuses expired, wrong-type and incorrectly signed tokens', async () => {
    db.userSession.findUnique.mockResolvedValue(session());
    for (const token of [
      jwt.sign({ sub: 'a', sid: 's', type: 'access' }, { expiresIn: -1 }),
      jwt.sign({ sub: 'a', sid: 's', type: 'admin' }),
      jwt.sign({ sub: 'a', sid: 's', type: 'access' }, { secret: 'untrusted-secret' }),
    ]) await request(app.getHttpServer()).get('/probe').auth(token, { type: 'bearer' }).expect(401);
  });
});
