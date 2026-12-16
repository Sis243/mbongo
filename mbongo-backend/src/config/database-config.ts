type DatabaseEnvironment = Record<string, unknown>;

const runtimeKeys = [
  'MBONGO_URL',
  'DATABASE_URL',
  'MBONGO_URL_UNPOOLED',
  'DATABASE_URL_UNPOOLED',
  'DIRECT_URL',
] as const;
const migrationKeys = [
  'MBONGO_URL_UNPOOLED',
  'DATABASE_URL_UNPOOLED',
  'DIRECT_URL',
  'MBONGO_URL',
  'DATABASE_URL',
] as const;

/** Validate every configured alias, including unused ones, to prevent drift
 * between the application's pooled connection and Prisma migrations.
 * Local databases are permitted only for explicitly selected automated tests.
 * Error messages deliberately exclude credentials and connection strings.
 */
export function validateDatabaseUrls(config: DatabaseEnvironment) {
  let databaseIdentity: string | undefined;
  for (const key of runtimeKeys) {
    const raw = String(config[key] ?? '').trim();
    if (!raw) continue;
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new Error(`${key}: invalid database URL`);
    }
    const localTest =
      config.NODE_ENV === 'test' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.hash) {
      throw new Error(`${key}: a PostgreSQL URL is required`);
    }
    if (!localTest && !url.hostname.endsWith('.neon.tech')) {
      throw new Error(`${key}: Neon is the only supported database provider`);
    }
    if (
      !localTest &&
      !['require', 'verify-ca', 'verify-full'].includes(
        url.searchParams.get('sslmode') ?? '',
      )
    ) {
      throw new Error(
        `${key}: Neon requires sslmode=require or certificate verification`,
      );
    }
    if (
      [...url.searchParams.keys()].some(
        (param) =>
          [
            'host',
            'hostaddr',
            'port',
            'user',
            'password',
            'dbname',
            'database',
            'service',
            'sslmode',
          ].includes(param.toLowerCase()) &&
          (param !== 'sslmode' ||
            url.searchParams.getAll('sslmode').length !== 1),
      )
    ) {
      throw new Error(`${key}: database connection overrides are forbidden`);
    }
    if (!url.username || !url.password || url.pathname.length < 2) {
      throw new Error(
        `${key}: database credentials and database name are required`,
      );
    }
    const identity = `${url.hostname.replace(/-pooler(?=\.)/, '')}:${url.port || '5432'}${url.pathname}`;
    if (databaseIdentity && identity !== databaseIdentity) {
      throw new Error(
        'Database URLs must reference the same Neon endpoint and database',
      );
    }
    databaseIdentity = identity;
  }
}

export function databaseUrl(
  config: DatabaseEnvironment = process.env,
  purpose: 'runtime' | 'migration' = 'runtime',
) {
  validateDatabaseUrls(config);
  const keys = purpose === 'migration' ? migrationKeys : runtimeKeys;
  const key = keys.find((name) => String(config[name] ?? '').trim());
  if (!key) throw new Error('A Neon database URL is required');
  return String(config[key]).trim();
}
