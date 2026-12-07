import { verifyAdminPassword } from '../admin-auth/admin-password';
import * as bcrypt from 'bcrypt';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ChangeAdminPinDto } from './dto/change-admin-pin.dto';
import { BackofficeService } from './backoffice.service';
import { credentialVersion } from '../admin-auth/credential-version';

describe('Administrator PIN change', () => {
  let pinHash: string;
  beforeAll(async () => { pinHash = await bcrypt.hash('1234', 10); });
  const setup = () => {
    const admin = { id: 'staff', isActive: true, pinHash, totpEnabled: false, totpSecret: null };
    const tx = { adminUser: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) }, auditLog: { create: jest.fn() } };
    const db = { adminUser: { findUnique: jest.fn().mockResolvedValue(admin) }, $transaction: jest.fn(async work => work(tx)) };
    const service = new BackofficeService(db as never, {} as never, {} as never, {} as never, undefined as never, undefined);
    return { service, db, tx, admin };
  };

  it.each(['Chosen-8', '12345678', 'Ma phrase secrete de test!', 'Autre phrase de test 2026!'])('accepts a login-compatible new PIN %s', async newPin => {
    expect(await validate(plainToInstance(ChangeAdminPinDto, { currentPin: '1234', newPin }))).toHaveLength(0);
  });
  it.each(['abc123', '123', 'Short-7', '', undefined, 5678, 'a'.repeat(129)])('rejects an unusable new PIN %s before touching credentials', async newPin => {
    expect((await validate(plainToInstance(ChangeAdminPinDto, { currentPin: '1234', newPin }))).length).toBeGreaterThan(0);
    const { service, db } = setup();
    await expect(service.changeAdminPin('staff', '1234', newPin as string)).rejects.toMatchObject({ status: 400 });
    expect(db.adminUser.findUnique).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it('checks the current PIN, hashes the new PIN, audits atomically and requires login again', async () => {
    const { service, tx, admin } = setup();
    await expect(service.changeAdminPin('staff', '1234', 'Ma phrase secrete de test!')).resolves.toEqual({ changed: true, reauthenticationRequired: true });
    const update = tx.adminUser.updateMany.mock.calls[0][0];
    expect(update.where).toEqual({ id: 'staff', isActive: true, pinHash, totpEnabled: false, totpSecret: null });
    expect(await verifyAdminPassword('Ma phrase secrete de test!', update.data.pinHash)).toBe(true);
    expect(await verifyAdminPassword('1234', update.data.pinHash)).toBe(false);
    expect(credentialVersion({ ...admin, pinHash: update.data.pinHash })).not.toBe(credentialVersion(admin));
    expect(tx.auditLog.create).toHaveBeenCalledWith({ data: { action: 'ADMIN_PIN_CHANGED', entityType: 'AdminUser', entityId: 'staff' } });
    expect(JSON.stringify(tx.auditLog.create.mock.calls)).not.toContain(pinHash);
  });
  it('leaves credentials alone when the current PIN is wrong', async () => {
    const { service, db } = setup();
    await expect(service.changeAdminPin('staff', '9999', 'Ma phrase secrete de test!')).rejects.toThrow('actuel incorrect');
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it('refuses a concurrent credential or 2FA change instead of overwriting it', async () => {
    const { service, tx } = setup();
    tx.adminUser.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.changeAdminPin('staff', '1234', 'Ma phrase secrete de test!')).rejects.toThrow('Les accès ont changé');
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });
  it('refuses an identical PIN or an inactive account without writing', async () => {
    const { service, db, admin } = setup();
    admin.pinHash = await bcrypt.hash('Ma phrase secrete de test!', 4);
    await expect(service.changeAdminPin('staff', 'Ma phrase secrete de test!', 'Ma phrase secrete de test!')).rejects.toThrow('différent');
    admin.isActive = false;
    await expect(service.changeAdminPin('staff', '1234', 'Ma phrase secrete de test!')).rejects.toThrow('indisponible');
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
