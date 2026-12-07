import * as speakeasy from 'speakeasy';
import * as bcrypt from 'bcrypt';
import { AdminAuthService } from './admin-auth.service';

describe('administrator TOTP', () => {
  const secret = 'JBSWY3DPEHPK3PXP';
  const fixture = () => {
    const admin = { id: 'admin', phone: '+243000000000', isActive: true, pinHash: bcrypt.hashSync('9876', 4), totpEnabled: true, totpSecret: secret, roles: [] };
    const prisma = { adminSession: { create: jest.fn().mockResolvedValue({ id: 'session-test' }), updateMany: jest.fn().mockResolvedValue({ count: 1 }) }, adminUser: { findUnique: jest.fn().mockResolvedValue(admin), findUniqueOrThrow: jest.fn().mockResolvedValue(admin), update: jest.fn(), updateMany: jest.fn(async ({ data }) => { Object.assign(admin, data); return { count: 1 }; }) }, auditLog: { create: jest.fn() } };
    const jwt = { sign: jest.fn().mockReturnValue('test-token') };
    return { admin, prisma, jwt, service: new AdminAuthService(prisma as never, jwt as never) };
  };
  it('rejects a valid PIN without TOTP and never issues a token', async () => {
    const { service, jwt } = fixture();
    await expect(service.login('+243000000000', '9876')).rejects.toThrow('Code 2FA requis');
    expect(jwt.sign).not.toHaveBeenCalled();
  });
  it('accepts an actual current TOTP and rejects invalid confirmation codes', async () => {
    const { service, jwt, prisma } = fixture();
    const code = speakeasy.totp({ secret, encoding: 'base32' });
    await service.login('+243000000000', '9876', {}, code);
    expect(jwt.sign).toHaveBeenCalledTimes(1);
    await expect(service.confirmTotp('admin', 'invalid')).rejects.toThrow('Code invalide');
    expect(prisma.adminUser.update).not.toHaveBeenCalled();
  });
  it('requires the PIN to disable TOTP and reports its actual state in the profile', async () => {
    const { service, prisma } = fixture();
    await expect(service.getMe('admin')).resolves.toMatchObject({ totpEnabled: true });
    await expect(service.disableTotp('admin', '0000')).rejects.toThrow('PIN incorrect');
    expect(prisma.adminUser.update).not.toHaveBeenCalled();
  });
  it('requires the current second factor for disabling and renews the authorized session', async () => {
    const { service, prisma, jwt, admin } = fixture();
    await expect(service.disableTotp('admin', '9876', 'invalid')).rejects.toThrow('Code 2FA valide requis');
    expect(prisma.adminUser.updateMany).not.toHaveBeenCalled();
    const code = speakeasy.totp({ secret, encoding: 'base32' });
    await expect(service.disableTotp('admin', '9876', code)).resolves.toMatchObject({ success: true, access_token: 'test-token' });
    expect(admin.totpEnabled).toBe(false);
    expect(jwt.sign).toHaveBeenCalledWith(expect.objectContaining({ type: 'admin', credentialVersion: expect.any(String) }));
    expect(prisma.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: 'ADMIN_TOTP_DISABLED' }) }));
  });
});
