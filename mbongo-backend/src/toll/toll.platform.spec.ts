import { TollConnectors } from './toll.ports';
describe('integrated toll workspace boundaries',()=>{
  const keys=['NODE_ENV','TOLL_MODULE_ENABLED','VERCEL_PROJECT_ID','TOLL_DEMO_MODE','MBONGO_URL'];
  const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  beforeEach(()=>{Object.assign(process.env,{NODE_ENV:'production',TOLL_MODULE_ENABLED:'true',VERCEL_PROJECT_ID:'prj_eiN0S9F44CnSzfr9VGsqkUNGVLx0',TOLL_DEMO_MODE:'false',MBONGO_URL:'postgresql://live.invalid/neondb'});});
  afterEach(()=>{for(const k of keys){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];}});
  test('allows configured platform account management and consultation',()=>{expect(()=>new TollConnectors().assertWorkspace('DISABLED')).not.toThrow();});
  test('never enables demo receipts, deposits or fictional settlements on the platform',()=>{const p=new TollConnectors();expect(()=>p.assertDemo()).toThrow();expect(()=>p.assertWorkspace('DEMO')).toThrow();});
  test('requires the existing backend project and an explicit enable flag',()=>{process.env.VERCEL_PROJECT_ID='other';expect(()=>new TollConnectors().assertWorkspace()).toThrow();process.env.VERCEL_PROJECT_ID='prj_eiN0S9F44CnSzfr9VGsqkUNGVLx0';process.env.TOLL_MODULE_ENABLED='false';expect(()=>new TollConnectors().assertWorkspace()).toThrow();});
});
