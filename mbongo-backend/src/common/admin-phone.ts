// Remove visual separators only; never infer a country code or remove letters.
export function normalizeAdminPhone(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().replace(/[\s().-]/g, '') : value;
}
