import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { hashAdminPassword } from '../src/admin-auth/admin-password';
import { PrismaService } from '../src/prisma/prisma.service';
import { tollFixtures } from '../src/toll/toll.fixture';
async function main() {
  const raw = process.env.TOLL_DEMO_DATABASE_URL;
  if (!raw) throw new Error('TOLL_DEMO_DATABASE_URL required');
  const u = new URL(raw);
  if (['production', 'staging'].includes(process.env.NODE_ENV ?? ''))
    throw new Error('Démonstration interdite en production et staging');
  if (
    u.hostname !== '127.0.0.1' ||
    u.port !== '54331' ||
    !/^\/mbongo_toll_demo_\d+$/.test(u.pathname)
  )
    throw new Error(
      'Only a fresh isolated local toll demo database is allowed',
    );
  for (const key of [
    'DATABASE_URL',
    'MBONGO_URL',
    'DATABASE_URL_UNPOOLED',
    'MBONGO_URL_UNPOOLED',
  ])
    process.env[key] = raw;
  process.env.NODE_ENV = 'development';
  process.env.TOLL_DEMO_MODE = 'true';
  const db = new PrismaService();
  await db.$connect();
  try {
    if (process.argv.includes('--rotate-demo-admins')) {
      const file = '../.release/toll-20261118/ACCES_DEMO_PRIVES.json';
      const data = JSON.parse(await readFile(file, 'utf8'));
      if (data.database !== u.pathname.slice(1) || data.admins.length !== 2)
        throw new Error('Demo access file does not match this local database');
      for (const admin of data.admins) {
        if (!['DEMO-ADMIN-A', 'DEMO-ADMIN-B'].includes(admin.id))
          throw new Error('Unknown demo administrator');
        const row = await db.adminUser.findUniqueOrThrow({
          where: { id: admin.id },
        });
        if (row.phone !== admin.phone)
          throw new Error('Fixture identity mismatch');
        admin.pin = randomBytes(24).toString('base64url');
        await db.adminUser.update({
          where: { id: admin.id },
          data: { pinHash: await hashAdminPassword(admin.pin) },
        });
      }
      await writeFile(file, JSON.stringify(data, null, 2) + '\n');
      console.log(
        'Deux mots de passe administratifs fictifs individuels régénérés, sans modification d’un compte réel.',
      );
      return;
    }
    if (
      await db.adminUser.count({
        where: { id: { in: ['DEMO-ADMIN-A', 'DEMO-ADMIN-B'] } },
      })
    )
      throw new Error(
        'Demo administrators already exist; no existing admin is modified',
      );
    const f = await tollFixtures(db);
    const admins: { id: string; phone: string; pin: string }[] = [];
    const role = await db.adminRole.upsert({
      where: { name: 'SUPER_ADMIN' },
      create: {
        name: 'SUPER_ADMIN',
        description: 'Fictitious local demonstration only',
      },
      update: {},
    });
    for (const [id, phone] of [
      ['DEMO-ADMIN-A', '+243000009001'],
      ['DEMO-ADMIN-B', '+243000009002'],
    ]) {
      const pin = randomBytes(24).toString('base64url');
      await db.adminUser.create({
        data: {
          id,
          phone,
          pinHash: await hashAdminPassword(pin),
          roles: { create: { roleId: role.id } },
        },
      });
      admins.push({ id, phone, pin });
    }
    await mkdir('../.release/toll-20261118', { recursive: true });
    await writeFile(
      '../.release/toll-20261118/ACCES_DEMO_PRIVES.json',
      JSON.stringify(
        {
          notice:
            'LOCAL FICTITIOUS ACCOUNTS ONLY. Do not include this file in documents or captures.',
          database: u.pathname.slice(1),
          admins,
          companies: f.companies,
          operators: f.operators,
        },
        null,
        2,
      ) + '\n',
    );
    console.log(
      'Démonstration initialisée. Accès individuels dans .release/toll-20261118/ACCES_DEMO_PRIVES.json (non publié).',
    );
  } finally {
    await db.$disconnect();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
