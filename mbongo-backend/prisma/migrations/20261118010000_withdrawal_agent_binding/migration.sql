BEGIN;
ALTER TABLE "WithdrawalCode" ADD COLUMN "assignedAgentId" TEXT;
CREATE INDEX "WithdrawalCode_assignedAgentId_idx" ON "WithdrawalCode"("assignedAgentId");
ALTER TABLE "WithdrawalCode" ADD CONSTRAINT "WithdrawalCode_assignedAgentId_fkey" FOREIGN KEY ("assignedAgentId") REFERENCES "CashAgent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
COMMIT;
