-- A provider checkout reserves one link until its result is verified.
ALTER TABLE "PaymentLink" ADD COLUMN "pendingTransactionId" TEXT;
CREATE UNIQUE INDEX "PaymentLink_pendingTransactionId_key" ON "PaymentLink"("pendingTransactionId");
ALTER TABLE "PaymentLink" ADD CONSTRAINT "PaymentLink_pendingTransactionId_fkey" FOREIGN KEY ("pendingTransactionId") REFERENCES "Transaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
