-- Monetary core: preserve legacy rows, round existing binary floats to cents.
BEGIN;
ALTER TABLE "Wallet" ALTER COLUMN "balance" TYPE DECIMAL(18,2) USING ROUND("balance"::numeric, 2);
ALTER TABLE "Wallet" ALTER COLUMN "usdBalance" TYPE DECIMAL(18,2) USING ROUND("usdBalance"::numeric, 2);
ALTER TABLE "Transaction" ALTER COLUMN "amount" TYPE DECIMAL(18,2) USING ROUND("amount"::numeric, 2);
ALTER TABLE "Transaction" ALTER COLUMN "fee" TYPE DECIMAL(18,2) USING ROUND("fee"::numeric, 2);
ALTER TABLE "WalletLedgerEntry" ALTER COLUMN "amount" TYPE DECIMAL(18,2) USING ROUND("amount"::numeric, 2);
ALTER TABLE "WalletLedgerEntry" ALTER COLUMN "balanceBefore" TYPE DECIMAL(18,2) USING ROUND("balanceBefore"::numeric, 2);
ALTER TABLE "WalletLedgerEntry" ALTER COLUMN "balanceAfter" TYPE DECIMAL(18,2) USING ROUND("balanceAfter"::numeric, 2);
ALTER TABLE "MerchantReceipt" ALTER COLUMN "amount" TYPE DECIMAL(18,2) USING ROUND("amount"::numeric, 2);
ALTER TABLE "MerchantReceipt" ADD COLUMN "transactionId" TEXT;
CREATE UNIQUE INDEX "MerchantReceipt_transactionId_key" ON "MerchantReceipt"("transactionId");
ALTER TABLE "MerchantReceipt" ADD CONSTRAINT "MerchantReceipt_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
COMMIT;
