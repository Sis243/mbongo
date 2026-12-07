import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import * as bcrypt from 'bcrypt';

// Versioned, salted scrypt avoids bcrypt's 72-byte truncation for new passwords.
const PREFIX = 'mbongo-scrypt-v1';
export const isModernAdminPassword = (hash: string | null) => !!hash?.startsWith(`${PREFIX}$`);
export const validAdminPassword = (value: unknown): value is string =>
  typeof value === 'string' && value.length >= 8 && value.length <= 128 && value.trim().length >= 8 && !/^([\s\S])\1+$/.test(value);

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(password, salt, 64,
    { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 },
    (error, key) => error ? reject(error) : resolve(key)));
}

export async function hashAdminPassword(password: string): Promise<string> {
  if (!validAdminPassword(password)) throw new Error('Mot de passe invalide : utilisez 8 à 128 caractères.');
  const salt = randomBytes(16).toString('hex');
  return `${PREFIX}$${salt}$${(await derive(password, salt)).toString('hex')}`;
}

export async function verifyAdminPassword(password: string, hash: string): Promise<boolean> {
  if (typeof password !== 'string' || password.length === 0 || password.length > 128) return false;
  if (!isModernAdminPassword(hash)) return bcrypt.compare(password, hash);
  const parts = hash.split('$');
  if (parts.length !== 3 || !/^[a-f0-9]{32}$/.test(parts[1]) || !/^[a-f0-9]{128}$/.test(parts[2])) return false;
  return timingSafeEqual(await derive(password, parts[1]), Buffer.from(parts[2], 'hex'));
}
