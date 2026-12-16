import { validateEnvironment } from './validate-env';
import { isProductionLike } from './runtime-config';

describe('production configuration', () => {
  it('recognizes production despite an invisible BOM or whitespace', () => {
    expect(isProductionLike('\uFEFFproduction')).toBe(true);
    expect(isProductionLike(' PRODUCTION\n')).toBe(true);
    expect(() => validateEnvironment({ NODE_ENV: '\uFEFFproduction', OTP_TEST_MODE: 'true' })).toThrow('interdit');
  });
  const valid = { NODE_ENV: 'production', DATABASE_URL: 'postgresql://test:fake@ep-test.neon.tech/neondb?sslmode=require', PUBLIC_API_URL: 'https://example.test', KYC_UPLOAD_DIR: 'local-test-only', JWT_ACCESS_SECRET: 'a'.repeat(40), JWT_REFRESH_SECRET: 'b'.repeat(40) };
  it('refuses short or shared JWT secrets', () => {
    expect(() => validateEnvironment({ ...valid, JWT_ACCESS_SECRET: 'short' })).toThrow('JWT secrets');
    expect(() => validateEnvironment({ ...valid, JWT_REFRESH_SECRET: valid.JWT_ACCESS_SECRET })).toThrow('JWT secrets');
    expect(() => validateEnvironment(valid)).not.toThrow();
  });
  it.each(['OTP_TEST_MODE', 'KYC_AUTO_APPROVE'])('refuses %s in production', flag => {
    expect(() => validateEnvironment({ NODE_ENV: 'production', [flag]: 'true' })).toThrow(`${flag} interdit`);
  });
});
