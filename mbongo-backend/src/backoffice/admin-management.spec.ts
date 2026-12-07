import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateAdminUserDto } from './dto/create-admin-user.dto';
import { LoginAdminDto } from '../admin-auth/dto/login-admin.dto';
import { BackofficeService } from './backoffice.service';

describe('Administrator management input contract', () => {
  it('accepts visual phone separators consistently at creation and login', async () => {
    const input = { phone: '+243 (800) 000-001', pin: '483726' };
    for (const dto of [plainToInstance(CreateAdminUserDto, { ...input, roleIds: ['support'] }), plainToInstance(LoginAdminDto, input)]) {
      expect(await validate(dto)).toHaveLength(0);
      expect(dto.phone).toBe('+243800000001');
    }
  });
  it.each([undefined, [], ['support', 'support']])('rejects missing, empty or duplicate role assignments: %s', async roleIds => {
    const dto = plainToInstance(CreateAdminUserDto, { phone: '+243800000001', pin: '483726', roleIds });
    expect((await validate(dto)).some(error => error.property === 'roleIds')).toBe(true);
  });
  it.each(['+243abc800001', '243+800000001', '123'])('does not silently strip invalid phone content: %s', async phone => {
    const dto = plainToInstance(CreateAdminUserDto, { phone, pin: '483726', roleIds: ['support'] });
    expect((await validate(dto)).some(error => error.property === 'phone')).toBe(true);
  });
  it('never returns credential hashes or authenticator secrets in the administrator list', async () => {
    const db = { adminUser: { findMany: jest.fn().mockResolvedValue([{ id: 'a', phone: '+243800000001', email: null, isActive: true, createdAt: new Date(), pinHash: 'sensitive-hash', totpSecret: 'sensitive-secret', totpEnabled: true, roles: [{ role: { id: 'support', name: 'SUPPORT', description: null, permissions: [{ permission: { id: 'view', name: 'VIEW_DASHBOARD' } }] } }] }]) }, adminRole: { findMany: jest.fn().mockResolvedValue([]) }, adminPermission: { findMany: jest.fn().mockResolvedValue([]) } };
    const service = new BackofficeService(db as never, {} as never, {} as never, {} as never, undefined as never, undefined);
    const result = await service.getAdminAccessSnapshot();
    expect(result.admins[0]).toMatchObject({ id: 'a', totpEnabled: true, roles: [{ id: 'support', permissions: [{ id: 'view', name: 'VIEW_DASHBOARD' }] }] });
    expect(result.admins[0]).not.toHaveProperty('pinHash'); expect(result.admins[0]).not.toHaveProperty('totpSecret');
  });
});
