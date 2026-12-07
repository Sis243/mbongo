import { Prisma } from '@prisma/client';
import { TransactionsService } from './transactions.service';

describe('withdrawal at the selected approved agent', () => {
  function fixture(assignedAgentId = 'chosen', owner = 'client') {
    const agent = { id: 'chosen',phone:'+243000000001',status:'ACTIVE', dailyCashInLimit: new Prisma.Decimal(5000000), dailyCashOutLimit: new Prisma.Decimal(5000000) };
    const record = { id:'code', code:'123456',userId:owner,assignedAgentId,status:'PENDING',expiresAt:new Date(Date.now()+60000),amount:1250.75,currency:'CDF' };
    const db = { user:{findUnique:jest.fn().mockResolvedValue({phone:agent.phone,status:'ACTIVE'})}, businessApplication:{findFirst:jest.fn().mockResolvedValue({id:'approved'})}, cashAgent:{findMany:jest.fn().mockResolvedValue([agent])}, withdrawalCode:{findUnique:jest.fn().mockResolvedValue(record),updateMany:jest.fn().mockResolvedValue({count:1})},wallet:{findUnique:jest.fn().mockResolvedValue({id:'wallet',balance:2000,usdBalance:25}),updateMany:jest.fn().mockResolvedValue({count:1})}, transaction:{create:jest.fn().mockResolvedValue({id:'tx'})},walletLedgerEntry:{create:jest.fn()},$transaction:jest.fn() };
    Object.assign(db, { kycSubmission: { findFirst: jest.fn().mockResolvedValue({ status: 'APPROVED' }) } });
    Object.assign(db, {
      $executeRaw: jest.fn().mockResolvedValue(0),
      appSetting: { findUnique: jest.fn().mockResolvedValue({ value: JSON.stringify({ referenceRate: 2500, buyRate: 2550, sellRate: 2450 }) }) },
    });
    Object.assign(db.transaction, { groupBy: jest.fn().mockResolvedValue([]) });
    Object.assign(db.wallet, {
      findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'agent-wallet', balance: 5000, usdBalance: 10 }),
      update: jest.fn().mockImplementation(({ data }) => ({ balance: new Prisma.Decimal(5000).plus(data.balance?.increment ?? 0), usdBalance: new Prisma.Decimal(10).plus(data.usdBalance?.increment ?? 0) })),
    });
    db.$transaction.mockImplementation(work=>work(db));
    return {db,record,service:new TransactionsService(db as never,{} as never,{} as never,{} as never,null as never,null as never)};
  }
  it('rejects another agent before consuming the code or debiting the customer',async()=>{
    const {db,service}=fixture('another');
    await expect(service.redeemWithdrawalCode({code:'123456'},'agent-user')).rejects.toThrow('réservé à un autre agent');
    expect(db.withdrawalCode.updateMany).not.toHaveBeenCalled();expect(db.wallet.updateMany).not.toHaveBeenCalled();
  });
  it('prevents self redemption',async()=>{
    const {db,service}=fixture('chosen','agent-user');
    await expect(service.redeemWithdrawalCode({code:'123456'},'agent-user')).rejects.toThrow('propre retrait');
    expect(db.wallet.updateMany).not.toHaveBeenCalled();
  });
  it('refuses a client suspended after generating the code',async()=>{
    const {db,service}=fixture();
    db.user.findUnique.mockImplementation(async({where})=>({phone:'+243000000001',status:where.id==='client'?'BLOCKED':'ACTIVE'}));
    await expect(service.redeemWithdrawalCode({code:'123456'},'agent-user')).rejects.toThrow('au moment du retrait');
    expect(db.withdrawalCode.updateMany).not.toHaveBeenCalled();expect(db.wallet.updateMany).not.toHaveBeenCalled();
  });
  it('records a cash withdrawal rather than a transfer and keeps cents',async()=>{
    const {db,service}=fixture();
    await service.redeemWithdrawalCode({code:'123456'},'agent-user');
    expect(db.wallet.updateMany).toHaveBeenCalledWith({where:{id:'wallet',balance:{gte:1250.75}},data:{balance:{decrement:1250.75}}});
    expect(db.transaction.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({type:'WITHDRAWAL',senderId:'client',agentId:'chosen',amount:1250.75,currency:'CDF'})}));
    expect(db.walletLedgerEntry.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({amount:1250.75,balanceAfter:new Prisma.Decimal(749.25)})}));
  });
  it('debits only USD for a USD withdrawal, leaving CDF untouched',async()=>{
    const {db,record,service}=fixture();record.currency='USD';record.amount=1.25;
    await service.redeemWithdrawalCode({code:'123456'},'agent-user');
    expect(db.wallet.updateMany).toHaveBeenCalledWith({where:{id:'wallet',usdBalance:{gte:1.25}},data:{usdBalance:{decrement:1.25}}});
    expect(db.transaction.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({currency:'USD',amount:1.25,type:'WITHDRAWAL'})}));
    expect(db.walletLedgerEntry.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({balanceBefore:25,balanceAfter:new Prisma.Decimal(23.75),metadata:JSON.stringify({currency:'USD',fee:0})})}));
  });
});
