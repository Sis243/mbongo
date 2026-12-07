import { strict as assert } from 'node:assert';
import { Test } from '@nestjs/testing';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../src/prisma/prisma.service';
import { BackofficeService } from '../src/backoffice/backoffice.service';
import { BackofficeController } from '../src/backoffice/backoffice.controller';
import { AdminAuthService } from '../src/admin-auth/admin-auth.service';
import { AdminJwtGuard } from '../src/admin-auth/guards/admin-jwt.guard';
import { AdminPermissionGuard } from '../src/admin-auth/guards/admin-permission.guard';
import { FaqService } from '../src/faq/faq.service';
import { SupportService } from '../src/support/support.service';

async function main() {
  const raw = process.env.QA_DATABASE_URL;
  if (!raw) throw new Error('QA_DATABASE_URL required');
  const url = new URL(raw);
  if (url.hostname !== '127.0.0.1' || url.port !== '54331' || url.pathname !== '/mbongo_admin_password_qa') throw new Error('Only isolated local QA is allowed');
  process.env.MBONGO_URL = raw; process.env.DATABASE_URL = raw;
  process.env.JWT_ACCESS_SECRET = 'fictitious-local-only-admin-qa-secret-never-use-in-production';
  const prisma = new PrismaService();
  await prisma.$connect();
  let app: INestApplication | undefined;
  try {
    assert.equal(await prisma.adminUser.count(), 0, 'Requires an empty admin fixture set; never deletes existing admins');
    const permission = await prisma.adminPermission.create({ data: { name: 'VIEW_DASHBOARD' } });
    const superRole = await prisma.adminRole.create({ data: { name: 'SUPER_ADMIN' } });
    const owner = await prisma.adminUser.create({ data: { phone: '+243000000099', pinHash: await bcrypt.hash('824617', 10), totpSecret: 'fictitious-sensitive-secret', roles: { create: { roleId: superRole.id } } } });
    const service = new BackofficeService(prisma, {} as never, { send: async () => undefined } as never, { push: async () => undefined } as never, undefined as never, undefined);
    const module = await Test.createTestingModule({ imports: [JwtModule.register({ secret: process.env.JWT_ACCESS_SECRET })], controllers: [BackofficeController], providers: [{ provide: PrismaService, useValue: prisma }, { provide: BackofficeService, useValue: service }, { provide: FaqService, useValue: {} }, { provide: SupportService, useValue: {} }, AdminJwtGuard, AdminPermissionGuard] }).compile();
    app = module.createNestApplication({ logger: false });
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    const auth = new AdminAuthService(prisma, module.get(JwtService));
    const ownerSession = await auth.login(owner.phone, '824617');
    const request = async (path: string, token: string, method = 'GET', body?: unknown) => {
      const response = await fetch(base + '/backoffice' + path, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: response.status, body: await response.json() as any };
    };
    const token = ownerSession.access_token;
    const role = await request('/admin-roles', token, 'POST', { name: 'QA_SUPPORT', permissionIds: [permission.id] });
    assert.equal(role.status, 201);
    const invalid = await request('/admins', token, 'POST', { phone: '+243000000098', pin: '1234', roleIds: [] });
    assert.equal(invalid.status, 400); assert.equal(await prisma.adminUser.count(), 1);
    const created = await request('/admins', token, 'POST', { phone: '+243 (000) 000-098', pin: '1234', roleIds: [role.body.id] });
    assert.equal(created.status, 201); assert.equal(created.body.phone, '+243000000098');
    assert.equal('pinHash' in created.body, false); assert.equal('totpSecret' in created.body, false);
    const snapshot = await request('/admins', token);
    assert.equal(snapshot.status, 200); assert.equal(snapshot.body.admins.length, 2);
    for (const admin of snapshot.body.admins) { assert.equal('pinHash' in admin, false); assert.equal('totpSecret' in admin, false); }
    assert.equal((await request('/admins', token, 'POST', { phone: created.body.phone, pin: '1234', roleIds: [role.body.id] })).status, 400);
    let staff = await auth.login(created.body.phone, '1234');
    assert.equal(staff.admin.needsPasswordChange, true);
    assert.deepEqual(staff.admin.roles, ['QA_SUPPORT']); assert.deepEqual(staff.admin.permissions, ['VIEW_DASHBOARD']);
    assert.equal((await request('/dashboard', staff.access_token)).status, 200);
    assert.equal((await request('/admins', staff.access_token)).status, 403);
    assert.equal((await request('/admins', staff.access_token, 'POST', { phone: '+243000000097', pin: '1234', roleIds: [superRole.id] })).status, 403);
    for (const newPin of ['abcdef', '123', '123456789']) {
      assert.equal((await request('/admin/me/change-pin', staff.access_token, 'POST', { currentPin: '1234', newPin })).status, 400);
    }
    assert.equal((await request('/admin/me/change-pin', staff.access_token, 'POST', { currentPin: '9999', newPin: 'Ma phrase secrete de test!' })).status, 400);
    assert.equal((await request('/dashboard', staff.access_token)).status, 200);
    const oldSession = staff.access_token;
    const changed = await request('/admin/me/change-pin', oldSession, 'POST', { currentPin: '1234', newPin: 'Ma phrase secrete de test!' });
    assert.equal(changed.status, 201);
    assert.equal(changed.body.changed, true);
    assert.equal(changed.body.reauthenticationRequired, true);
    assert.equal((await request('/dashboard', oldSession)).status, 401);
    await assert.rejects(auth.login(created.body.phone, '1234'));
    staff = await auth.login(created.body.phone, 'Ma phrase secrete de test!');
    assert.equal(staff.admin.needsPasswordChange, false);
    assert.deepEqual(staff.admin.roles, ['QA_SUPPORT']);
    assert.deepEqual(staff.admin.permissions, ['VIEW_DASHBOARD']);
    assert.equal((await request('/dashboard', staff.access_token)).status, 200);
    assert.equal((await request('/admins', staff.access_token)).status, 403);
    assert.equal(await prisma.auditLog.count({ where: { action: 'ADMIN_PIN_CHANGED', entityId: created.body.id } }), 1);
    console.log('PASS real HTTP + PostgreSQL: four-digit initial PIN, rejected short passwords/wrong PIN, self-change by limited role, old login/session revoked, new login and unchanged rights');
    const suspended = await request('/admins/' + created.body.id + '/status', token, 'PATCH', { isActive: false });
    assert.equal(suspended.status, 200); assert.equal('totpSecret' in suspended.body, false);
    assert.equal((await request('/dashboard', staff.access_token)).status, 401);
    assert.equal(await prisma.auditLog.count({ where: { action: 'ADMIN_USER_CREATED' } }), 1);
    console.log('PASS real HTTP + PostgreSQL: role creation, formatted phone, mandatory role, admin creation, duplicate refusal and safe responses');
    console.log('PASS real HTTP + PostgreSQL: staff login and dashboard allowed; admin management forbidden; existing session revoked after suspension');
  } finally { if (app) await app.close(); await prisma.$disconnect(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
