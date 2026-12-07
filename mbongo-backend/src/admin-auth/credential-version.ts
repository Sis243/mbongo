import { createHash } from 'crypto';

// No secret material is placed in the JWT. Credential or 2FA changes invalidate
// older admin tokens when compared against the current database state.
export function credentialVersion(admin: { pinHash: string | null; totpEnabled: boolean; totpSecret: string | null }) {
  return createHash('sha256').update(JSON.stringify([admin.pinHash, admin.totpEnabled, admin.totpEnabled ? admin.totpSecret : null])).digest('hex');
}
