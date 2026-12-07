-- Pending legacy codes keep their original free agreement.
ALTER TABLE "WithdrawalCode" ADD COLUMN "fee" DECIMAL(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN "agentCommissionCdf" DECIMAL(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN "idempotencyKey" TEXT,
  ADD COLUMN "recipientPhone" TEXT,
  ADD COLUMN "note" TEXT,
  ADD COLUMN "commissionReferenceRate" DECIMAL(24,8),
  ADD COLUMN "transactionId" TEXT;
CREATE UNIQUE INDEX "WithdrawalCode_idempotencyKey_key" ON "WithdrawalCode"("idempotencyKey");
CREATE UNIQUE INDEX "WithdrawalCode_transactionId_key" ON "WithdrawalCode"("transactionId");
ALTER TABLE "WithdrawalCode" ADD CONSTRAINT "WithdrawalCode_transactionId_fkey"
  FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WithdrawalCode" ADD CONSTRAINT "WithdrawalCode_nonnegative_fees_check"
  CHECK ("fee" >= 0 AND "agentCommissionCdf" >= 0);
