-- Historical PAID labels are not converted into settlement evidence.
CREATE TABLE "PaymentLinkSettlement" (
  "id" TEXT NOT NULL, "linkId" TEXT NOT NULL, "transactionId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PaymentLinkSettlement_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PaymentLinkSettlement_linkId_key" ON "PaymentLinkSettlement"("linkId");
CREATE UNIQUE INDEX "PaymentLinkSettlement_transactionId_key" ON "PaymentLinkSettlement"("transactionId");
ALTER TABLE "PaymentLinkSettlement" ADD CONSTRAINT "PaymentLinkSettlement_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "PaymentLink"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentLinkSettlement" ADD CONSTRAINT "PaymentLinkSettlement_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
