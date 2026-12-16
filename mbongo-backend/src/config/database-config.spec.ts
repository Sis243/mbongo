import { databaseUrl, validateDatabaseUrls } from './database-config';

describe('Neon database policy', () => {
  const pooled =
    'postgresql://user:fake@ep-test-pooler.eu-west-3.aws.neon.tech/neondb?sslmode=require';
  const direct = pooled.replace('-pooler', '');

  it('uses pooled runtime and direct migration connections to the same database', () => {
    const config = { DATABASE_URL: pooled, DATABASE_URL_UNPOOLED: direct };
    expect(databaseUrl(config)).toBe(pooled);
    expect(databaseUrl(config, 'migration')).toBe(direct);
  });

  it('supports the Vercel Neon integration aliases', () => {
    const config = {
      MBONGO_URL: pooled,
      MBONGO_URL_UNPOOLED: direct,
      DATABASE_URL: pooled,
    };
    expect(databaseUrl(config)).toBe(pooled);
    expect(databaseUrl(config, 'migration')).toBe(direct);
  });

  it.each([
    'postgresql://user:fake@db.project.supabase.co/postgres?sslmode=require',
    'postgresql://user:fake@localhost/neondb?sslmode=require',
    'postgresql://user:fake@ep-test.neon.tech.attacker.test/neondb?sslmode=require',
    pooled.replace('postgresql:', 'https:'),
    pooled.replace('?sslmode=require', ''),
    pooled.replace('sslmode=require', 'sslmode=disable'),
    pooled + '&host=db.other.test',
    pooled + '&HOSTADDR=127.0.0.1',
    pooled + '&dbname=another',
    pooled + '&sslmode=disable',
    pooled + '#fragment',
  ])('rejects a non-Neon or overridden connection', (value) => {
    expect(() => databaseUrl({ DATABASE_URL: value })).toThrow();
  });

  it('refuses an obsolete provider even in an unused alias', () => {
    expect(() =>
      databaseUrl({
        MBONGO_URL: pooled,
        DATABASE_URL:
          'postgresql://user:fake@db.old.supabase.co/postgres?sslmode=require',
      }),
    ).toThrow('Neon is the only');
  });

  it('refuses migration URLs targeting a different endpoint or database', () => {
    for (const url of [
      direct.replace('ep-test', 'ep-other'),
      direct.replace('/neondb', '/other'),
    ]) {
      expect(() =>
        databaseUrl({ DATABASE_URL: pooled, DIRECT_URL: url }),
      ).toThrow('same Neon endpoint and database');
    }
  });

  it('allows an explicit automated test database on loopback', () => {
    expect(
      databaseUrl({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://qa:fake@127.0.0.1:55433/qa',
      }),
    ).toContain('/qa');
    expect(() =>
      databaseUrl({
        NODE_ENV: 'test',
        DATABASE_URL:
          'postgresql://user:fake@db.old.supabase.co/postgres?sslmode=require',
      }),
    ).toThrow();
  });

  it('does not leak credentials through validation errors', () => {
    try {
      databaseUrl({
        DATABASE_URL:
          'postgresql://private-user:private-password@other.test/db',
      });
      throw new Error('Expected validation failure');
    } catch (error) {
      expect(String(error)).not.toContain('private-user');
      expect(String(error)).not.toContain('private-password');
    }
  });

  it('rejects missing credentials without making a network request', () => {
    expect(() =>
      databaseUrl({
        DATABASE_URL: 'postgresql://ep-test.neon.tech/db?sslmode=require',
      }),
    ).toThrow('credentials');
    expect(() => databaseUrl({})).toThrow('A Neon database URL is required');
    expect(() => validateDatabaseUrls({})).not.toThrow();
  });
});
