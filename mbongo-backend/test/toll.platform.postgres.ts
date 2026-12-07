import { strict as assert } from 'assert';
import { randomBytes } from 'crypto';
import { PrismaService } from '../src/prisma/prisma.service';
import { TollConnectors } from '../src/toll/toll.ports';
import { TollService } from '../src/toll/toll.service';
import { TollAuth } from '../src/toll/toll.auth';
async function main(){
 const url='postgresql://postgres@127.0.0.1:54331/mbongo_toll_qa_2';
 for(const k of ['DATABASE_URL','MBONGO_URL','DATABASE_URL_UNPOOLED','MBONGO_URL_UNPOOLED'])process.env[k]=url;
 Object.assign(process.env,{NODE_ENV:'production',TOLL_MODULE_ENABLED:'true',VERCEL_PROJECT_ID:'prj_eiN0S9F44CnSzfr9VGsqkUNGVLx0',TOLL_DEMO_MODE:'false'});
 const db=new PrismaService(),ports=new TollConnectors(),service=new TollService(db,ports),auth=new TollAuth(db,ports);
 try {
 const suffix=randomBytes(3).toString('hex');const input={name:'Péage QA '+suffix,currency:'CDF',address:'Adresse fictive 10',city:'Ville QA',beneficiaryName:'Bénéficiaire QA',beneficiaryBankName:'CADECO',beneficiaryAccount:'QA-COMPTE-A',collectionRoute:'UNCONFIGURED' as const,timezone:'Africa/Kinshasa'};
 const customersBefore=await db.user.count(),walletsBefore=await db.wallet.count();
 const company=await service.registerStation('PLATFORM-QA',input);
 const other=await service.registerStation('PLATFORM-QA',{...input,name:'Autre péage '+suffix});
 const site=company.sites[0],foreign=other.sites[0];
 assert.equal(company.registryKind,'TOLL_STATION');assert.equal(company.beneficiaryName,'Bénéficiaire QA');assert.equal(company.pendingBankReference,'QA-COMPTE-A');assert.equal(company.bankReference,null);assert.equal(company.bankStatus,'TO_VERIFY');assert.equal(company.mode,'DISABLED');assert.equal(company.sites.length,1);
 await assert.rejects(()=>service.createCompany('PLATFORM-QA',{name:'Ancien formulaire',currency:'CDF'}));
 await assert.rejects(()=>service.updateStation('PLATFORM-QA',company.id,{...input,currency:'USD'}));
 const updated=await service.updateStation('PLATFORM-QA',company.id,{...input,beneficiaryAccount:'QA-COMPTE-B',collectionRoute:'PLATFORM_THEN_SETTLEMENT'});
 assert.equal(updated.pendingBankReference,'QA-COMPTE-B');assert.equal(updated.bankStatus,'TO_VERIFY');assert.equal(updated.bankVerifiedBy,null);assert.equal(updated.collectionRoute,'PLATFORM_THEN_SETTLEMENT');
 assert.equal(await db.user.count(),customersBefore);assert.equal(await db.wallet.count(),walletsBefore);
 await assert.rejects(()=>service.createOperator('PLATFORM-QA',{companyId:company.id,name:'Hors périmètre',phone:'+243000088800',roles:['TOLL_VIEWER'],siteIds:[foreign.id],perPaymentLimit:'100.00'}));
 const op=await service.createOperator('PLATFORM-QA',{companyId:company.id,name:'Consultation limitée',phone:'+243'+String(Date.now()).slice(-9),roles:['TOLL_VIEWER'],siteIds:[site.id],perPaymentLimit:'100.00'});
 const first=await auth.login(op.operator.phone,op.temporaryPassword,'qa-'+suffix);const actor=await auth.resolve(first.accessToken);assert.equal(actor.mustChangePassword,true);
 const changed=await auth.change(actor,op.temporaryPassword,randomBytes(20).toString('hex'));const current=await auth.resolve(changed.accessToken);
 const me=await service.me(current);assert.equal(me.company.id,company.id);assert.equal(me.capabilities.workspaceMode,'PLATFORM');assert.equal(me.capabilities.operationsEnabled,false);
 assert.equal((await service.history(current)).data.length,0);assert.equal((await service.shifts(current)).data.length,0);
 await assert.rejects(()=>service.openShift(current,site.id,'0.00'));await assert.rejects(()=>service.demoTickets('PLATFORM-QA',site.id));
 await service.updateOperatorAccess('PLATFORM-QA',op.operator.id,{roles:['TOLL_AGENT'],siteIds:[site.id],perPaymentLimit:'200.00'});await assert.rejects(()=>auth.resolve(changed.accessToken));
 console.log('PASS platform company/site/staff creation, mandatory password, scoped consultation, foreign-site refusal, session revocation and financial/demo operations blocked. Local QA database only.');
 }finally{await db.$disconnect();}
}
main().catch(e=>{console.error(e);process.exitCode=1});
