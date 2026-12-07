import { JwtStrategy } from './jwt.strategy';
import { AuthService } from './auth.service';
import * as bcrypt from 'bcrypt';

describe('Client session authorization', () => {
  const payload = { sub: 'a', sid: 's', type: 'access' };
  const fixture = () => {
    const session = { id: 's', userId: 'a', revokedAt: null as Date | null, expiresAt: new Date(Date.now() + 60000), user: { status: 'ACTIVE', phone: '+243100' } };
    const db = { userSession: { findUnique: jest.fn().mockResolvedValue(session) } };
    const strategy = new JwtStrategy({ get: () => 'isolated-test-secret' } as never, db as never);
    return { session, db, strategy };
  };
  it('uses the current identity for an active session', async () => {
    const { strategy } = fixture();
    await expect(strategy.validate(payload)).resolves.toEqual({ userId: 'a', phone: '+243100' });
  });
  it.each(['SUSPENDED', 'BLOCKED'])('rejects a previously issued token after %s', async status => {
    const { strategy, session } = fixture(); session.user.status = status;
    await expect(strategy.validate(payload)).rejects.toThrow('Session invalide');
  });
  it.each(['admin', 'refresh', 'admin-pin-reset'])('does not accept %s tokens as client access', async type => {
    const { strategy, db } = fixture();
    await expect(strategy.validate({ ...payload, type })).rejects.toThrow();
    expect(db.userSession.findUnique).not.toHaveBeenCalled();
  });
  it('rejects revoked, expired, foreign and absent sessions', async () => {
    const { strategy, db, session } = fixture();
    for (const value of [null, { ...session, revokedAt: new Date() }, { ...session, expiresAt: new Date(0) }, { ...session, userId: 'b' }]) {
      db.userSession.findUnique.mockResolvedValue(value);
      await expect(strategy.validate(payload)).rejects.toThrow();
    }
  });
});

describe('Refresh rotation claim', () => {
  it('allows only one successor when the same refresh token is submitted concurrently', async () => {
    let revoked = false;
    const refreshToken = 'fictitious-refresh';
    const db = { userSession: {
      findUnique: jest.fn().mockResolvedValue({ id: 's', userId: 'a', refreshTokenId: 'j', revokedAt: null, expiresAt: new Date(Date.now() + 60000), refreshTokenHash: await bcrypt.hash(refreshToken, 4) }),
      updateMany: jest.fn(async () => { if (revoked) return { count: 0 }; revoked = true; return { count: 1 }; }),
      create: jest.fn(),
    } };
    const users = { getOne: jest.fn().mockResolvedValue({ id: 'a', phone: '+243100', status: 'ACTIVE', wallet: null }) };
    const jwt = { verifyAsync: jest.fn().mockResolvedValue({ sub: 'a', sid: 's', jti: 'j', type: 'refresh' }), signAsync: jest.fn().mockResolvedValue('fictitious-successor') };
    const service = new AuthService(users as never, jwt as never, { get: () => 'test-secret' } as never, db as never);
    const results = await Promise.allSettled([service.refresh({ refreshToken }), service.refresh({ refreshToken })]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
    expect(db.userSession.create).toHaveBeenCalledTimes(1);
    expect(db.userSession.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ refreshTokenHash: expect.stringMatching(/^sha256:/) }) }));
  });
});
