import * as bcrypt from 'bcrypt';
import { hashAdminPassword, verifyAdminPassword, validAdminPassword } from './admin-password';

describe('Versioned admin passwords', () => {
  it('accepts eight characters and rejects seven', async () => {
    expect(validAdminPassword('Chosen-8')).toBe(true);
    expect(validAdminPassword('Short-7')).toBe(false);
    const hash = await hashAdminPassword('Chosen-8');
    expect(await verifyAdminPassword('Chosen-8', hash)).toBe(true);
  });
  it('preserves existing PINs and legacy passwords', async () => {
    const hash = await bcrypt.hash('1234', 4);
    expect(await verifyAdminPassword('1234', hash)).toBe(true);
    expect(await verifyAdminPassword('9999', hash)).toBe(false);
  });
  it('salts passwords, preserves Unicode and checks characters beyond byte 72', async () => {
    const password = 'Une phrase secrète ! '.repeat(5);
    const hash = await hashAdminPassword(password);
    expect(hash).not.toContain(password);
    expect(await verifyAdminPassword(password, hash)).toBe(true);
    expect(await verifyAdminPassword(password.slice(0, -1) + '?', hash)).toBe(false);
    expect(await hashAdminPassword(password)).not.toBe(hash);
  });
  it('rejects malformed hashes, empty, short, repeated and oversized passwords', async () => {
    for (const value of ['', '1234', ' '.repeat(20), 'a'.repeat(20), 'a'.repeat(129)]) expect(validAdminPassword(value)).toBe(false);
    expect(await verifyAdminPassword('anything', 'mbongo-scrypt-v1$bad$bad')).toBe(false);
  });
});
