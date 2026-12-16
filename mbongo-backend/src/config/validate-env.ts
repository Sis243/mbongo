import { isProductionLike } from './runtime-config';
import { validateDatabaseUrls } from './database-config';

const productionRequiredVariables = [
  'DATABASE_URL',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'PUBLIC_API_URL',
  'KYC_UPLOAD_DIR',
];

export function validateEnvironment(config: Record<string, unknown>) {
  if (config.MBONGO_ACCOUNT_MODE !== undefined && !['managed', 'self-service'].includes(String(config.MBONGO_ACCOUNT_MODE))) {
    throw new Error('MBONGO_ACCOUNT_MODE must be managed or self-service');
  }
  if (config.MBONGO_ENVIRONMENT !== undefined && !['development', 'recette', 'production'].includes(String(config.MBONGO_ENVIRONMENT))) {
    throw new Error('MBONGO_ENVIRONMENT must be development, recette or production');
  }
  const nodeEnv = String(config.NODE_ENV ?? process.env.NODE_ENV ?? 'development').trim().toLowerCase();

  if (isProductionLike(nodeEnv)) {
    for (const flag of ['OTP_TEST_MODE', 'KYC_AUTO_APPROVE']) {
      if (String(config[flag] ?? '').toLowerCase() === 'true') throw new Error(`${flag} interdit en production et staging`);
    }
    const missing = productionRequiredVariables.filter(
      (name) => !String(config[name] ?? '').trim(),
    );

    if (missing.length > 0) {
      throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
    }
    const access = String(config.JWT_ACCESS_SECRET);
    const refresh = String(config.JWT_REFRESH_SECRET);
    if (access.length < 32 || refresh.length < 32 || access === refresh) {
      throw new Error('JWT secrets must be distinct and contain at least 32 characters');
    }
  }

  validateDatabaseUrls(config);
  return config;
}
