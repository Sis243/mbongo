import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

describe('Device notification registration over HTTP', () => {
  let app: INestApplication;
  const token = 'device-token-for-notification-tests';
  const tx = { $executeRaw: jest.fn(), user: { updateMany: jest.fn(), update: jest.fn() } };
  const db = { $transaction: jest.fn(async work => work(tx)), user: { updateMany: jest.fn() } };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [{ provide: UsersService, useValue: {} }, { provide: PrismaService, useValue: db }],
    }).overrideGuard(JwtAuthGuard).useValue({
      canActivate(context) {
        const req = context.switchToHttp().getRequest();
        if (req.headers.authorization !== 'Bearer fixture-session') return false;
        req.user = { userId: 'current-user' };
        return true;
      },
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });
  beforeEach(() => jest.clearAllMocks());
  afterAll(async () => { await app.close(); });

  it('requires a session and rejects malformed tokens or a supplied account ID', async () => {
    await request(app.getHttpServer()).patch('/users/me/push-token').send({ token }).expect(403);
    for (const body of [{ token: 'short' }, { token: 'a'.repeat(4100) }, { token: 'invalid token with whitespace' }, { token, userId: 'another-user' }]) {
      await request(app.getHttpServer()).patch('/users/me/push-token').set('Authorization', 'Bearer fixture-session').send(body).expect(400);
    }
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('transfers the device to the authenticated account in one locked transaction', async () => {
    await request(app.getHttpServer()).patch('/users/me/push-token').set('Authorization', 'Bearer fixture-session').send({ token }).expect(200, { registered: true });
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(tx.user.updateMany).toHaveBeenCalledWith({ where: { fcmToken: token, id: { not: 'current-user' } }, data: { fcmToken: null } });
    expect(tx.user.update).toHaveBeenCalledWith({ where: { id: 'current-user' }, data: { fcmToken: token }, select: { id: true } });
  });

  it('removes only the current account and matching device on logout', async () => {
    await request(app.getHttpServer()).post('/users/me/push-token/remove').set('Authorization', 'Bearer fixture-session').send({ token }).expect(201, { removed: true });
    expect(db.user.updateMany).toHaveBeenCalledWith({ where: { id: 'current-user', fcmToken: token }, data: { fcmToken: null } });
  });
});
