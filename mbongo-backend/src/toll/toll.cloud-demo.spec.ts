import { isTollCloudDemo } from './toll.cloud-demo';
describe('isolated online toll demonstration',()=>{
  const keys=['TOLL_CLOUD_DEMO','TOLL_APPLICATION_KIND','VERCEL_PROJECT_ID','TOLL_DEMO_GATEWAY_SECRET','TOLL_DEMO_DB_HOST','DATABASE_URL','MBONGO_URL','DATABASE_URL_UNPOOLED','MBONGO_URL_UNPOOLED'];
  const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  beforeEach(()=>{
    Object.assign(process.env,{TOLL_CLOUD_DEMO:'true',TOLL_APPLICATION_KIND:'isolated-demo',VERCEL_PROJECT_ID:'prj_syhjzGGsU0c8EWL4JEI5Jex2mMD7',TOLL_DEMO_GATEWAY_SECRET:'x'.repeat(64),TOLL_DEMO_DB_HOST:'demo.neon.tech'});
    for(const k of keys.filter(k=>k.endsWith('URL')||k.endsWith('URL_UNPOOLED')))process.env[k]='postgresql://mbongo_toll_demo_20261118:fake@demo.neon.tech/mbongo_toll_demo_online_20261118?sslmode=require';
  });
  afterEach(()=>{for(const k of keys){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];}});
  test('permits only the dedicated project, role and database with TLS',()=>expect(isTollCloudDemo()).toBe(true));
  test.each(['VERCEL_PROJECT_ID','TOLL_DEMO_GATEWAY_SECRET','TOLL_APPLICATION_KIND','TOLL_CLOUD_DEMO','TOLL_DEMO_DB_HOST'])('refuses an absent %s',key=>{delete process.env[key];expect(isTollCloudDemo()).toBe(false);});
  test('refuses a different database or a conflicting migration connection',()=>{process.env.DATABASE_URL_UNPOOLED='postgresql://production.invalid/neondb';expect(isTollCloudDemo()).toBe(false);});
  test('refuses host overrides in query parameters',()=>{for(const k of ['DATABASE_URL','MBONGO_URL','DATABASE_URL_UNPOOLED','MBONGO_URL_UNPOOLED'])process.env[k]+='&host=other.neon.tech';expect(isTollCloudDemo()).toBe(false);});
});
