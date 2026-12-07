import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { PrismaService } from '../src/prisma/prisma.service';
import { TransactionsService } from '../src/transactions/transactions.service';
async function main(){
 const raw=process.env.QA_DATABASE_URL!;const url=new URL(raw);
 if(url.hostname!=='127.0.0.1'||url.port!=='54331'||url.pathname!=='/mbongo_business_qa_2')throw new Error('Local isolated QA only');
 for(const key of ['DATABASE_URL','MBONGO_URL','DATABASE_URL_UNPOOLED','MBONGO_URL_UNPOOLED'])process.env[key]=raw;
 const db=new PrismaService();await db.$connect();
 try{
  const owner=await db.user.findUniqueOrThrow({where:{id:'withdraw-client'}});
  assert.equal(owner.phone,'+243000000009');
  const agent=await db.cashAgent.update({where:{code:'LEGACY'},data:{status:'ACTIVE'}});
  const service=new TransactionsService(db,{send:async()=>({})} as never,{push:async()=>({})} as never,{send:async()=>({})} as never,null as never,null as never);
  const code=await service.generateWithdrawalCode(owner.id,{amount:500,currency:'CDF',agentId:agent.id,expectedFee:(await service.quoteWithdrawalCode(500,'CDF')).fee});
  const before=await db.wallet.findUniqueOrThrow({where:{userId:owner.id}});
  await db.user.update({where:{id:owner.id},data:{status:'BLOCKED'}});
  await assert.rejects(service.redeemWithdrawalCode({code:code.code,expectedAmount:500},'legacy-agent'),/au moment du retrait/);
  await db.user.update({where:{id:owner.id},data:{status:'ACTIVE'}});
  await db.kycSubmission.updateMany({where:{userId:owner.id},data:{status:'REJECTED'}});
  await assert.rejects(service.redeemWithdrawalCode({code:code.code,expectedAmount:500},'legacy-agent'),/au moment du retrait/);
  const after=await db.wallet.findUniqueOrThrow({where:{userId:owner.id}});
  assert.equal(String(after.balance),String(before.balance));assert.equal(String(after.usdBalance),String(before.usdBalance));
  assert.equal((await db.withdrawalCode.findUniqueOrThrow({where:{code:code.code}})).status,'PENDING');
  console.log('PASS real PostgreSQL: client blocked or KYC rejected after code generation cannot be debited; code remains unused and both pockets unchanged. Providers simulated.');
 }finally{await db.$disconnect();}
}
main().catch(error=>{console.error(error);process.exitCode=1});
