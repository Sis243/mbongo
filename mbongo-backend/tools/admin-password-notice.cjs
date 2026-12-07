// Operator-only campaign. Never runs as part of the normal application/build.
// Default is read-only. --send-existing-admins requires a prior roster review.
const { PrismaClient } = require('@prisma/client');
const { readFileSync } = require('node:fs');
const campaign = 'ADMIN_PASSWORD_NOTICE_20261115_V1';
const send = process.argv.includes('--send-existing-admins');
const raw = process.env.MBONGO_URL ?? process.env.DATABASE_URL;
const target = new URL(raw || 'https://invalid');
if (process.env.VERCEL_ENV !== 'production' || ![
  'ep-long-mode-avz5l48e-pooler.c-11.us-east-1.aws.neon.tech',
  'ep-long-mode-avz5l48e.c-11.us-east-1.aws.neon.tech',
].includes(target.hostname) || target.pathname !== '/neondb') throw new Error('Unexpected production target');
const db = new PrismaClient({ datasources: { db: { url: raw } } });
const phoneOf = value => {
  const phone = value.replace(/[\s().-]/g, '').replace(/^00/, '+');
  return /^0[7-9]\d{8}$/.test(phone) ? '+243' + phone.slice(1) : phone;
};
async function main() {
  const admins = await db.adminUser.findMany({
    where: { isActive: true, pinHash: { not: null } },
    include: { roles: { include: { role: true } } }, orderBy: { createdAt: 'asc' },
  });
  const seen = new Set(); const roster = [];
  for (const admin of admins) {
    const phone = phoneOf(admin.phone);
    if (admin.pinHash.startsWith('mbongo-scrypt-v1$') || !/^\+[1-9]\d{7,14}$/.test(phone) || !admin.roles.length || seen.has(phone)) continue;
    seen.add(phone); roster.push({ id: admin.id, phone, roles: admin.roles.map(r => r.role.name) });
  }
  console.log('ADMIN_NOTICE_ROSTER', JSON.stringify(roster.map(r => ({
    id: r.id, phone: '***' + r.phone.slice(-4), roles: r.roles,
    ownerTestPhone: r.phone === '+243979710633',
  }))));
  if (!send) { console.log('ADMIN_NOTICE_DRY_RUN', roster.length); return; }
  // Freeze the reviewed recipient list; newly created accounts are excluded.
  const reviewed = new Set(JSON.parse(readFileSync('tools/admin-password-notice-roster.json', 'utf8')));
  if (reviewed.size !== 6 || [...reviewed].some(id => typeof id !== 'string')) throw new Error('Unreviewed roster');
  if (!process.env.BREVO_API_KEY) throw new Error('SMS provider missing');
  let accepted = 0, skipped = 0, uncertain = 0;
  for (const admin of roster) {
    if (!reviewed.has(admin.id)) continue;
    const id = `${campaign}:${admin.id}`;
    const reserved = await db.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${campaign}))`;
      if (await tx.auditLog.findUnique({ where: { id } })) return false;
      const current = await tx.adminUser.findUnique({ where: { id: admin.id } });
      if (!current?.isActive || !current.pinHash || current.pinHash.startsWith('mbongo-scrypt-v1$') || phoneOf(current.phone) !== admin.phone) return false;
      await tx.auditLog.create({ data: { id, action: campaign, entityType: 'AdminUser', entityId: admin.id, metadata: JSON.stringify({ state: 'reserved' }) } });
      return true;
    });
    if (!reserved) { skipped++; continue; }
    try {
      const response = await fetch('https://api.brevo.com/v3/transactionalSMS/send', {
        method: 'POST', signal: AbortSignal.timeout(15000),
        headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ sender: process.env.BREVO_SMS_SENDER || 'MBONGO', recipient: admin.phone, type: 'transactional',
          content: 'MBONGO Admin : ouvrez https://mbongo-admin.vercel.app avec votre ancien PIN, puis choisissez votre mot de passe personnel. Ne partagez jamais vos acces.' }),
      });
      if (!response.ok) throw new Error(`provider_http_${response.status}`);
      const result = await response.json();
      if (!result.messageId) throw new Error('provider_no_reference');
      await db.auditLog.update({ where: { id }, data: { metadata: JSON.stringify({ state: 'accepted', messageId: String(result.messageId) }) } });
      accepted++;
      console.log('ADMIN_NOTICE_ACCEPTED', admin.id, '***' + admin.phone.slice(-4));
    } catch {
      // Never automatically retry: a timeout may occur after provider acceptance.
      uncertain++;
      await db.auditLog.update({ where: { id }, data: { metadata: JSON.stringify({ state: 'requires_delivery_review' }) } });
      console.log('ADMIN_NOTICE_REVIEW_REQUIRED', admin.id);
    }
  }
  console.log('ADMIN_NOTICE_RESULT', JSON.stringify({ accepted, skipped, uncertain }));
  if (uncertain) throw new Error('Delivery review required; do not resend blindly');
}
main().catch(() => { console.error('ADMIN_NOTICE_JOB_FAILED (details redacted)'); process.exitCode = 1; }).finally(() => db.$disconnect());
