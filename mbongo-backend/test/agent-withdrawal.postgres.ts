import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { PrismaService } from '../src/prisma/prisma.service';
import { TransactionsService } from '../src/transactions/transactions.service';

async function main() {
  const raw=process.env.QA_DATABASE_URL!; const url=new URL(raw);
  if(url.hostname!=='127.0.0.1'||url.port!=='54331'||url.pathname!=='/mbongo_business_qa_2') throw new Error('Only the isolated local withdrawal QA database is allowed');
  for(const key of ['DATABASE_URL','DATABASE_URL_UNPOOLED','MBONGO_URL','MBONGO_URL_UNPOOLED']) process.env[key]=raw;
  const db=new PrismaService();await db.$connect();
  const deliveries:string[]=[];
  const sms={send:async(phone:string)=>{deliveries.push(phone);}};
  const service=new TransactionsService(db,{send:async()=>({sent:1,failed:0})} as never,{push:async()=>({})} as never,sms as never,null as never,null as never);
  try {
    const chosen=await db.cashAgent.findUniqueOrThrow({where:{code:'LEGACY'}});
    await db.cashAgent.updateMany({where:{phone:'+243000000004'},data:{status:'ACTIVE'}});
    const user=await db.user.create({data:{id:'withdraw-client',phone:'+243000000009',name:'Fictitious withdrawal client',pinHash:'not-a-login',wallet:{create:{balance:10000,usdBalance:17.5}},kycSubmissions:{create:{status:'APPROVED',documentType:'QA-only'}}}});
    const code=await service.generateWithdrawalCode(user.id,{amount:1250.75,currency:'CDF',agentId:chosen.id,expectedFee:(await service.quoteWithdrawalCode(1250.75,'CDF')).fee});
    assert.equal(String((await db.wallet.findUniqueOrThrow({where:{userId:user.id}})).balance),String(10000));
    const record=await db.withdrawalCode.findUniqueOrThrow({where:{code:code.code}});assert.equal(record.assignedAgentId,chosen.id);
    assert.equal(code.agent?.id,chosen.id);assert.deepEqual(deliveries,[user.phone]);
    await assert.rejects(service.redeemWithdrawalCode({code:code.code,expectedAmount:1250.75},'new-client'),/réservé à un autre agent/);
    assert.equal((await db.withdrawalCode.findUniqueOrThrow({where:{id:record.id}})).status,'PENDING');
    const results=await Promise.allSettled([service.redeemWithdrawalCode({code:code.code,expectedAmount:1250.75},'legacy-agent'),service.redeemWithdrawalCode({code:code.code,expectedAmount:1250.75},'legacy-agent')]);
    assert.equal(results.filter(r=>r.status==='fulfilled').length,2);
    assert.equal(results.filter(r=>r.status==='fulfilled'&&!r.value.replayed).length,1);
    const wallet=await db.wallet.findUniqueOrThrow({where:{userId:user.id}});assert.equal(String(wallet.balance),String(10000-1250.75-Number(code.fee)));assert.equal(String(wallet.usdBalance),String(17.5));
    assert.equal(await db.transaction.count({where:{senderId:user.id,type:'WITHDRAWAL',agentId:chosen.id,amount:1250.75}}),1);
    assert.equal(await db.transaction.count({where:{senderId:user.id,type:{startsWith:'TRANSFER'}}}),0);
    assert.equal(await db.walletLedgerEntry.count({where:{walletId:wallet.id,entryType:'WITHDRAWAL_CODE',amount:1250.75+Number(code.fee)}}),1);
    const expiring=await service.generateWithdrawalCode(user.id,{amount:500,currency:'CDF',agentId:chosen.id,expectedFee:(await service.quoteWithdrawalCode(500,'CDF')).fee});
    await db.withdrawalCode.update({where:{code:expiring.code},data:{expiresAt:new Date(Date.now()-1000)}});
    await assert.rejects(service.redeemWithdrawalCode({code:expiring.code,expectedAmount:500},'legacy-agent'),/expiré/);
    await db.cashAgent.update({where:{id:chosen.id},data:{status:'SUSPENDED'}});
    await assert.rejects(service.generateWithdrawalCode(user.id,{amount:500,currency:'CDF',agentId:chosen.id,expectedFee:(await service.quoteWithdrawalCode(500,'CDF')).fee}),/suspendu/);
    assert.equal(String((await db.wallet.findUniqueOrThrow({where:{userId:user.id}})).balance),String(10000-1250.75-Number(code.fee)));
    console.log('PASS real PostgreSQL: selected approved agent only, no debit at generation, one concurrent redemption, exact CDF cents, unchanged USD pocket, cash withdrawal ledger and no transfer, expired code and suspended agent refused. Providers simulated.');
  } finally {await db.$disconnect();}
}
main().catch(error=>{console.error(error);process.exitCode=1});
