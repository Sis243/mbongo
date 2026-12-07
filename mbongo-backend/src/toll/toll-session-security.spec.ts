import 'reflect-metadata';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { ADMIN_PERMISSIONS_KEY } from '../admin-auth/decorators/require-admin-permissions.decorator';
import { TollAuth, TollGuard, temporaryPassword, secret } from './toll.auth';
import { TollAdminController, tollSchemas } from './toll.controller';
import { TollConnectors } from './toll.ports';
import { TollService } from './toll.service';

describe('operator session reset', () => {
  it('uses eight-character initial passwords and accepts personal passwords from eight characters', () => {
    expect(temporaryPassword()).toMatch(/^[A-Za-z0-9_-]{8}$/);
    expect(secret()).toHaveLength(43);
    expect(tollSchemas.password.safeParse({ currentPassword: 'temporary', newPassword: 'Chosen-8' }).success).toBe(true);
    expect(tollSchemas.password.safeParse({ currentPassword: 'temporary', newPassword: 'Short-7' }).success).toBe(false);
  });
  it('personalizes an eight-character password and rotates the session', async () => {
    const operator = { id: 'operator', companyId: 'company', active: true, credentialVersion: 1,
      passwordHash: await bcrypt.hash('Temporary', 4) };
    const tx = {
      tollOperator: { findUniqueOrThrow: jest.fn().mockResolvedValue(operator), update: jest.fn() },
      tollSession: {
        findUnique: jest.fn().mockResolvedValue({ operatorId: 'operator', credentialVersion: 1, expiresAt: new Date(Date.now() + 60000) }),
        updateMany: jest.fn(), create: jest.fn(),
      },
      tollAudit: { create: jest.fn() },
    };
    const db = { ...tx, $transaction: jest.fn(async (work) => work(tx)) };
    const auth = new TollAuth(db as unknown as PrismaService, {} as TollConnectors);
    const actor = { id: 'operator', sessionId: 'session' } as never;
    await expect(auth.change(actor, 'Temporary', 'Short-7')).rejects.toThrow('8 à 72');
    await expect(auth.change(actor, 'Temporary', 'Chosen-8')).resolves.toMatchObject({ mustChangePassword: false });
    const update = tx.tollOperator.update.mock.calls[0][0].data;
    expect(update.mustChangePassword).toBe(false);
    expect(await bcrypt.compare('Chosen-8', update.passwordHash)).toBe(true);
    expect(tx.tollSession.updateMany).toHaveBeenCalled();
    expect(tx.tollSession.create).toHaveBeenCalled();
  });
  it('invalidates all sessions atomically without replacing the password', async () => {
    const tx = {
      tollOperator: { update: jest.fn().mockResolvedValue({ companyId: 'company' }) },
      tollSession: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
      tollAudit: { create: jest.fn().mockResolvedValue({}) },
    };
    const db = { $transaction: jest.fn(async (work) => work(tx)) };
    const service = new TollService(db as unknown as PrismaService, {} as TollConnectors);
    await expect(service.revokeOperatorSessions('admin', 'operator')).resolves.toEqual({ ok: true });
    expect(tx.tollOperator.update).toHaveBeenCalledWith({
      where: { id: 'operator' }, data: { credentialVersion: { increment: 1 } },
    });
    expect(tx.tollSession.updateMany).toHaveBeenCalledWith({
      where: { operatorId: 'operator', revokedAt: null }, data: { revokedAt: expect.any(Date) },
    });
    expect(tx.tollAudit.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      actorId: 'admin', companyId: 'company', targetId: 'operator', action: 'OPERATOR_SESSIONS_REVOKED',
    }) });
    expect(Reflect.getMetadata(ADMIN_PERMISSIONS_KEY, TollAdminController.prototype.revokeSessions)).toEqual(['MANAGE_TOLL']);
  });

  it.each(['revoked', 'old credentials'])('rejects %s sessions on the next request', async (mode) => {
    const db = { tollSession: { findUnique: jest.fn().mockResolvedValue({
      expiresAt: new Date(Date.now() + 60000), revokedAt: mode === 'revoked' ? new Date() : null,
      credentialVersion: 1,
      operator: { active: true, credentialVersion: mode === 'revoked' ? 1 : 2 },
    }) } };
    const auth = new TollAuth(db as unknown as PrismaService, { assertWorkspace: jest.fn() } as unknown as TollConnectors);
    await expect(auth.resolve('a'.repeat(43))).rejects.toThrow('Session péage expirée ou révoquée');
  });

  it('blocks operations until the initial password is personalized', async () => {
    const guard = new TollGuard({ resolve: jest.fn().mockResolvedValue({ mustChangePassword: true }) } as unknown as TollAuth);
    const context = (name: string) => ({
      switchToHttp: () => ({ getRequest: () => ({ headers: { authorization: 'Bearer token' } }) }),
      getHandler: () => ({ name }),
    });
    await expect(guard.canActivate(context('openShift') as never)).rejects.toThrow('Changement du mot de passe obligatoire');
    await expect(guard.canActivate(context('changePassword') as never)).resolves.toBe(true);
  });
});
