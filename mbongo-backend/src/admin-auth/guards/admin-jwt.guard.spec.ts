/// <reference types="jest" />

jest.mock('../../config/runtime-config', () => ({ jwtAccessSecret: () => 'isolated-test-secret' }));
import { AdminJwtGuard } from './admin-jwt.guard';
import { AdminPermissionGuard } from './admin-permission.guard';
import { credentialVersion } from '../credential-version';

describe('Current administrator permissions', () => {
  const setup = () => {
    const admin = { id: 'a', phone: '+243100', isActive: true, pinHash: 'fictitious-hash', totpEnabled: false, totpSecret: null, roles: [] };
    const payload = { sid: 'session-a', sub: 'a', type: 'admin', roles: ['SUPER_ADMIN'], permissions: ['MANAGE_USERS'], credentialVersion: credentialVersion(admin) };
    const db = { adminSession: { findFirst: jest.fn().mockResolvedValue({ id: 'session-a' }) }, adminUser: { findUnique: jest.fn().mockResolvedValue(admin) } };
    const guard = new AdminJwtGuard({ verify: () => payload } as never, db as never);
    const request = { headers: { authorization: 'Bearer fictitious' }, admin: payload };
    const context = { switchToHttp: () => ({ getRequest: () => request }), getHandler: () => null, getClass: () => null };
    return { admin, payload, guard, request, context, db };
  };
  it('ignores stale SUPER_ADMIN permissions and refuses a protected action after role removal', async () => {
    const { guard, request, context } = setup();
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
    expect(request.admin.roles).toEqual([]);
    const permissions = new AdminPermissionGuard({ getAllAndOverride: () => ['MANAGE_USERS'] } as never);
    expect(() => permissions.canActivate(context as never)).toThrow('Permission admin insuffisante');
  });
  it('rejects a revoked or expired session even with a valid signed token', async () => {
    const { guard, context, db } = setup();
    db.adminSession.findFirst.mockResolvedValue(null as never);
    await expect(guard.canActivate(context as never)).rejects.toThrow();
  });
  it('rejects legacy tokens without a server session', async () => {
    const { guard, context, payload } = setup();
    payload.sid = '';
    await expect(guard.canActivate(context as never)).rejects.toThrow();
  });
  it('rejects disabled administrators', async () => {
    const { admin, guard, context } = setup(); admin.isActive = false;
    await expect(guard.canActivate(context as never)).rejects.toThrow();
  });
  it('rejects sessions issued before a credential change', async () => {
    const { admin, guard, context } = setup(); admin.pinHash = 'replacement-hash';
    await expect(guard.canActivate(context as never)).rejects.toThrow();
  });
  it('does not invalidate setup before confirmation, and invalidates a session after activation', () => {
    const { admin, payload } = setup();
    expect(credentialVersion({ ...admin, totpSecret: 'pending-secret' })).toBe(payload.credentialVersion);
    expect(credentialVersion({ ...admin, totpEnabled: true, totpSecret: 'confirmed-secret' })).not.toBe(payload.credentialVersion);
  });
});
