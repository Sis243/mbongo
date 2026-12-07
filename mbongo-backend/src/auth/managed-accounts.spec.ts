import { JwtAuthGuard } from './jwt-auth.guard';
import type { ExecutionContext } from '@nestjs/common';
import { UsersService } from '../users/users.service';
import { OtpService } from '../otp/otp.service';
import { AuthService } from './auth.service';
import { managedAccounts } from '../config/runtime-config';

describe('Managed account restrictions', () => {
  const prior = process.env.MBONGO_ACCOUNT_MODE;
  beforeEach(() => { process.env.MBONGO_ACCOUNT_MODE = 'managed'; });
  afterEach(() => { if (prior === undefined) delete process.env.MBONGO_ACCOUNT_MODE; else process.env.MBONGO_ACCOUNT_MODE = prior; });
  const context = (method: string, path: string) => ({ switchToHttp: () => ({ getRequest: () => ({ method, path }) }) }) as ExecutionContext;
  const user = { userId: 'client', phone: '+243000000000', mustChangePin: true };

  it('keeps the previous account logic by default and enables management only explicitly', () => {
    delete process.env.MBONGO_ACCOUNT_MODE;
    expect(managedAccounts()).toBe(false);
    const guard = new JwtAuthGuard();
    expect(guard.handleRequest(null, user, null, context('GET', '/wallet'))).toEqual(user);
    const users = new UsersService({} as never);
    expect(users.toPublicUser({ id: 'client', pinHash: 'private', mustChangePin: true })).toEqual({ id: 'client', mustChangePin: false });
    process.env.MBONGO_ACCOUNT_MODE = 'managed';
    expect(managedAccounts()).toBe(true);
    expect(users.toPublicUser({ id: 'client', pinHash: 'private', mustChangePin: true })).toEqual({ id: 'client', mustChangePin: true });
  });

  it.each(['/wallet', '/tontines', '/transactions/transfer', '/users/me/push-token'])('blocks initial-PIN access to %s on the server', path => {
    const guard = new JwtAuthGuard();
    expect(() => guard.handleRequest(null, user, null, context('POST', path))).toThrow('propre PIN');
  });
  it('permits only reading the own profile and replacing the PIN until activation', () => {
    const guard = new JwtAuthGuard();
    expect(guard.handleRequest(null, user, null, context('GET', '/users/me'))).toEqual(user);
    expect(guard.handleRequest(null, user, null, context('POST', '/auth/change-pin'))).toEqual(user);
    expect(() => guard.handleRequest(null, user, null, context('PATCH', '/users/me'))).toThrow();
    expect(guard.handleRequest(null, { ...user, mustChangePin: false }, null, context('POST', '/transactions/transfer'))).toMatchObject({ userId: 'client' });
  });
  it('refuses all public onboarding and recovery before database or SMS calls', async () => {
    const users = new UsersService({} as never);
    const otp = new OtpService({} as never, {} as never, undefined as never);
    const auth = new AuthService(users, {} as never, {} as never, {} as never);
    await expect(users.createUser({ name: 'Fixture', phone: '+243000000000', pin: '123456' })).rejects.toThrow('administration');
    await expect(otp.requestOtp('+243000000000', 'reset')).rejects.toThrow('administration');
    await expect(auth.loginWithOtp({ phone: '+243000000000', code: '123456' })).rejects.toThrow('administration');
    await expect(auth.resetPin({ phone: '+243000000000', code: '123456', newPin: '123456' })).rejects.toThrow('administration');
  });
});
