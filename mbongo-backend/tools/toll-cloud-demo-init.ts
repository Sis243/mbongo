/** Provisioning restricted to the dedicated, fictitious online test database. */
import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { randomBytes } from 'crypto';
import { spawnSync } from 'child_process';
import { PrismaService } from '../src/prisma/prisma.service';
import { tollFixtures } from '../src/toll/toll.fixture';
import { isTollCloudDemo } from '../src/toll/toll.cloud-demo';
import { hashAdminPassword } from '../src/admin-auth/admin-password';
async function main() {
  const file=resolve('../.release/toll-20261118/CLOUD_SECRETS_PRIVES.json');
  const config=JSON.parse(readFileSync(file,'utf8'));
  config.gatewaySecret??=randomBytes(48).toString('hex');
  writeFileSync(file,JSON.stringify(config,null,2));
  Object.assign(process.env,{
    TOLL_CLOUD_DEMO:'true',TOLL_APPLICATION_KIND:'isolated-demo',
    VERCEL_PROJECT_ID:'prj_syhjzGGsU0c8EWL4JEI5Jex2mMD7',
    TOLL_DEMO_GATEWAY_SECRET:config.gatewaySecret,TOLL_DEMO_DB_HOST:config.host,
    TOLL_DEMO_MODE:'true',TOLL_PUBLIC_ORIGIN:'https://mbongo-peage-test.vercel.app',
  });
  for(const key of ['DATABASE_URL','MBONGO_URL','DATABASE_URL_UNPOOLED','MBONGO_URL_UNPOOLED'])process.env[key]=config.databaseUrl;
  if(!isTollCloudDemo())throw Error('Dedicated online test database required');
  const db=new PrismaService();
  try {
    if(process.env.TOLL_SKIP_APPLIED_MIGRATIONS==='true') {
      const migrations=await db.$queryRawUnsafe<Array<{name:string}>>('SELECT migration_name AS name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL');
      if(migrations.length!==34 || !migrations.some(m=>m.name==='20261118021000_toll_invariants'))throw Error('Expected 34 completed test migrations');
    } else {
      const run=spawnSync(process.execPath,[require.resolve('prisma/build/index.js'),'migrate','deploy'],{env:process.env,encoding:'utf8'});
      if(run.status!==0)throw Error(run.stdout+'\n'+run.stderr);
      console.log(run.stdout);
    }
    if(process.env.TOLL_RESUME_EMPTY_FIXTURE==='true') {
      if(await db.user.count() || await db.wallet.count() || await db.tollAttempt.count() || await db.tollOperator.count())throw Error('Refusing reset of any used demonstration');
      await db.$executeRawUnsafe('TRUNCATE TABLE "TollCompany" CASCADE');
    }
    if(await db.user.count() || await db.wallet.count() || await db.tollCompany.count())throw Error('Fresh isolated test database required');
    await db.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "_TollDemoEnvironment" (name text PRIMARY KEY)');
    await db.$executeRawUnsafe('INSERT INTO "_TollDemoEnvironment" (name) VALUES (\'MBONGO_FICTITIOUS_TEST_ONLY_20261118\') ON CONFLICT DO NOTHING');
    // Historical schema migrations include seed admins; none may log into this test service.
    await db.adminUser.updateMany({data:{isActive:false}});
    const role=await db.adminRole.upsert({where:{name:'SUPER_ADMIN'},create:{name:'SUPER_ADMIN',description:'Fictitious toll test administration'},update:{}});
    const admins: Array<{id:string;phone:string;pin:string}>=[];
    for(const [id,phone] of [['DEMO-ADMIN-A','+243000009001'],['DEMO-ADMIN-B','+243000009002']]){
      const pin=randomBytes(24).toString('base64url');
      const pinHash=await hashAdminPassword(pin);
      await db.adminUser.upsert({where:{id},create:{id,phone,pinHash,isActive:true,roles:{create:{roleId:role.id}}},update:{pinHash,isActive:true}});
      admins.push({id,phone,pin});
    }
    const fixtures=await tollFixtures(db);
    writeFileSync(resolve('../.release/toll-20261118/ACCES_TEST_EN_LIGNE_PRIVES.json'),JSON.stringify({notice:'Comptes fictifs réservés aux tests en ligne. Ne pas publier.',web:'https://mbongo-peage-test.vercel.app',admins,companies:fixtures.companies,operators:fixtures.operators},null,2));
    console.log('Isolated online demo ready. Credentials saved privately; no live user or wallet.');
  } finally {await db.$disconnect();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
