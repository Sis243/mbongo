/** Only the separately provisioned online test application may enable this mode. */
export function isTollCloudDemo() {
  if (
    process.env.TOLL_CLOUD_DEMO !== 'true' ||
    process.env.TOLL_APPLICATION_KIND !== 'isolated-demo' ||
    process.env.VERCEL_PROJECT_ID !== 'prj_syhjzGGsU0c8EWL4JEI5Jex2mMD7' ||
    !process.env.TOLL_DEMO_GATEWAY_SECRET ||
    process.env.TOLL_DEMO_GATEWAY_SECRET.length < 48
  ) return false;
  try {
    const u = new URL(process.env.MBONGO_URL ?? process.env.DATABASE_URL ?? '');
    return ['postgres:', 'postgresql:'].includes(u.protocol) &&
      u.hostname.endsWith('.neon.tech') && u.hostname === process.env.TOLL_DEMO_DB_HOST &&
      decodeURIComponent(u.username) === 'mbongo_toll_demo_20261118' &&
      u.pathname === '/mbongo_toll_demo_online_20261118' &&
      u.searchParams.get('sslmode') === 'require' &&
      [...u.searchParams.keys()].every(k => k === 'sslmode') && !u.hash &&
      ['DATABASE_URL','MBONGO_URL','DATABASE_URL_UNPOOLED','MBONGO_URL_UNPOOLED']
        .every(k => process.env[k] === u.toString());
  } catch { return false; }
}
