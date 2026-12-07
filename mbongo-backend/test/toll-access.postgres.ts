import { strict as assert } from 'node:assert';
import { Controller, Get, ServiceUnavailableException, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtModule } from '@nestjs/jwt';
import { PrismaService } from '../src/prisma/prisma.service';
import { AdminAuthController } from '../src/admin-auth/admin-auth.controller';
import { AdminAuthService } from '../src/admin-auth/admin-auth.service';
import { AdminJwtGuard } from '../src/admin-auth/guards/admin-jwt.guard';
import { AdminPermissionGuard } from '../src/admin-auth/guards/admin-permission.guard';
import { hashAdminPassword } from '../src/admin-auth/admin-password';
import { TollAuth, TollGuard } from '../src/toll/toll.auth';
import { TollService } from '../src/toll/toll.service';
import { TollConnectors } from '../src/toll/toll.ports';
import { TollAdminController, TollAuthController, TollController } from '../src/toll/toll.controller';

let qaReady = false;
@Controller('qa-health')
class QaHealthController {
  @Get() health() {
    if (!qaReady) throw new ServiceUnavailableException('QA checks pending');
    return { ready: true };
  }
}

async function main() {
  const raw = process.env.QA_DATABASE_URL;
  if (!raw) throw Error('QA_DATABASE_URL required');
  const url = new URL(raw);
  if (url.hostname !== '127.0.0.1' || url.port !== '54332' || !/^\/mbongo_toll_qa_\d+$/.test(url.pathname) || url.search || url.hash)
    throw Error('Only an isolated local toll QA database is allowed');
  for (const key of ['DATABASE_URL', 'MBONGO_URL', 'DATABASE_URL_UNPOOLED', 'MBONGO_URL_UNPOOLED']) process.env[key] = raw;
  Object.assign(process.env, { NODE_ENV: 'test', JWT_ACCESS_SECRET: 'local-toll-access-qa-secret-32-characters', TOLL_MODULE_ENABLED: 'true',
    VERCEL_PROJECT_ID: 'prj_eiN0S9F44CnSzfr9VGsqkUNGVLx0', TOLL_DEMO_MODE: 'false' });
  const db = new PrismaService();
  await db.$connect();
  let app: INestApplication | undefined;
  try {
    // Historical migrations contain reference administrators and permissions.
    // Leave those rows untouched; only create our distinctly named QA records.
    assert.equal(await db.adminUser.count({ where: { id: { in: ['qa-manager', 'qa-reader'] } } }), 0, 'QA fixtures already exist');
    assert.equal(await db.user.count(), 0, 'Requires a QA database without customers');
    assert.equal(await db.tollCompany.count(), 0, 'Requires an empty dedicated QA database');
    const permissions = await Promise.all(['VIEW_TOLL', 'MANAGE_TOLL'].map(name => db.adminPermission.upsert({ where: { name }, create: { name }, update: {} })));
    const role = await db.adminRole.create({ data: { name: 'TOLL_QA_MANAGER', permissions: { create: permissions.map(p => ({ permissionId: p.id })) } } });
    const reader = await db.adminRole.create({ data: { name: 'TOLL_QA_READER', permissions: { create: [{ permissionId: permissions[0].id }] } } });
    const pinHash = await hashAdminPassword('QaPass-8');
    for (const [id, phone, roleId] of [['qa-manager', '+243000000080', role.id], ['qa-reader', '+243000000081', reader.id]])
      await db.adminUser.create({ data: { id, phone, pinHash, roles: { create: [{ roleId }] } } });
    const module = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: process.env.JWT_ACCESS_SECRET })],
      controllers: [AdminAuthController, TollAdminController, TollAuthController, TollController, QaHealthController],
      providers: [{ provide: PrismaService, useValue: db }, AdminAuthService, AdminJwtGuard, AdminPermissionGuard,
        TollAuth, TollGuard, TollService, TollConnectors],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(process.env.QA_SERVE === 'true' ? 3999 : 0, '127.0.0.1');
    const origin = await app.getUrl();
    async function request(path: string, token?: string, body?: unknown, status = body === undefined ? 200 : 201) {
      const response = await fetch(origin + path, { method: body === undefined ? 'GET' : 'POST',
        headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body) });
      assert.equal(response.status, status, `${path}: expected ${status}, got ${response.status}`);
      return response.json();
    }
    const manager = (await request('/admin-auth/login', undefined, { phone: '+243000000080', pin: 'QaPass-8' })).access_token;
    const readonly = (await request('/admin-auth/login', undefined, { phone: '+243000000081', pin: 'QaPass-8' })).access_token;
    const stationInput = { name: 'Péage QA local', currency: 'CDF', address: 'Adresse fictive 10', city: 'Ville QA',
      beneficiaryName: 'Bénéficiaire fictif', beneficiaryBankName: 'CADECO', beneficiaryAccount: 'QA-ACCOUNT', collectionRoute: 'UNCONFIGURED' };
    await request('/backoffice/toll/stations', undefined, stationInput, 401);
    await request('/backoffice/toll/stations', readonly, stationInput, 403);
    const station = await request('/backoffice/toll/stations', manager, stationInput);
    const foreign = await request('/backoffice/toll/stations', manager, { ...stationInput, name: 'Autre péage QA' });
    const operator = { companyId: station.id, name: 'Opérateur HTTP QA', phone: '+243000000090', roles: ['TOLL_VIEWER'],
      siteIds: [station.sites[0].id], perPaymentLimit: '100.00' };
    await request('/backoffice/toll/operators', manager, { ...operator, siteIds: [foreign.sites[0].id] }, 403);
    const created = await request('/backoffice/toll/operators', manager, operator);
    assert.equal(created.temporaryPassword.length, 8);
    const initial = await request('/toll/auth/login', undefined, { phone: operator.phone, password: created.temporaryPassword });
    assert.equal(initial.mustChangePassword, true);
    await request('/toll/history', initial.accessToken, undefined, 403);
    await request('/toll/auth/password', initial.accessToken, { currentPassword: created.temporaryPassword, newPassword: 'Short-7' }, 400);
    const changed = await request('/toll/auth/password', initial.accessToken, { currentPassword: created.temporaryPassword, newPassword: 'Chosen-8' });
    await request('/toll/auth/me', initial.accessToken, undefined, 401);
    const me = await request('/toll/auth/me', changed.accessToken);
    assert.equal(me.company.id, station.id);
    assert.equal(me.operator.assignments.length, 1);
    assert.equal(me.operator.assignments[0].siteId, station.sites[0].id);
    assert.equal(me.operator.passwordHash, undefined);
    assert.equal(me.capabilities.operationsEnabled, false);
    await request('/backoffice/toll', changed.accessToken, undefined, 401);
    await request('/toll/history', manager, undefined, 401);
    const resetPath = '/backoffice/toll/operators/' + created.operator.id;
    await request(resetPath + '/revoke-sessions', readonly, {}, 403);
    await request(resetPath + '/revoke-sessions', manager, {});
    await request('/toll/auth/me', changed.accessToken, undefined, 401);
    const renewed = await request('/toll/auth/login', undefined, { phone: operator.phone, password: 'Chosen-8' });
    assert.equal(renewed.mustChangePassword, false);
    const reset = await request(resetPath + '/reset-password', manager, {});
    assert.equal(reset.temporaryPassword.length, 8);
    await request('/toll/auth/me', renewed.accessToken, undefined, 401);
    await request('/toll/auth/login', undefined, { phone: operator.phone, password: 'Chosen-8' }, 401);
    const temporary = await request('/toll/auth/login', undefined, { phone: operator.phone, password: reset.temporaryPassword });
    assert.equal(temporary.mustChangePassword, true);
    await db.tollOperator.update({ where: { id: created.operator.id }, data: { temporaryExpiresAt: new Date(Date.now() - 1000) } });
    await request('/toll/auth/me', temporary.accessToken, undefined, 401);
    assert.equal(await db.user.count(), 0);
    assert.equal(await db.wallet.count(), 0);
    assert.equal(await db.tollAudit.count({ where: { action: 'OPERATOR_SESSIONS_REVOKED' } }), 1);
    console.log('PASS real HTTP + PostgreSQL: administrator permissions, station scope, eight-character passwords, mandatory change, session rotation/revocation, reset and expiry; no customer wallet or external provider used.');
    if (process.env.QA_SERVE === 'true') {
      qaReady = true;
      console.log('QA_READY http://127.0.0.1:3999');
      await new Promise<void>(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
    }
  } finally {
    await app?.close();
    await db.$disconnect();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
