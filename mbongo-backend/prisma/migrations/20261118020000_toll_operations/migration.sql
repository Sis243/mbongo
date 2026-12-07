BEGIN;
-- CreateEnum
CREATE TYPE "TollPaymentStatus" AS ENUM ('CREATED', 'PROCESSING', 'UNKNOWN', 'CONFIRMED', 'DECLINED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "TollSettlementStatus" AS ENUM ('PENDING', 'CONFIRMED', 'EXCEPTION', 'REVERSED');

-- CreateEnum
CREATE TYPE "TollPassageStatus" AS ENUM ('UNAVAILABLE', 'AVAILABLE', 'CONSUMED', 'REVOKED');

-- CreateTable
CREATE TABLE "TollCompany" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "currency" TEXT NOT NULL,
    "contact" TEXT,
    "customerReference" TEXT,
    "mode" TEXT NOT NULL DEFAULT 'DISABLED',
    "cashPolicy" TEXT NOT NULL DEFAULT 'DISABLED',
    "policyVersion" INTEGER NOT NULL DEFAULT 0,
    "policyApprovedBy" TEXT,
    "policyApprovedAt" TIMESTAMPTZ(3),
    "bankReference" TEXT,
    "bankStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
    "bankHolder" TEXT,
    "pendingBankReference" TEXT,
    "bankRequestedBy" TEXT,
    "bankVerifiedBy" TEXT,
    "bankVerifiedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TollCompany_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TollSite" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Africa/Kinshasa',
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "TollSite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TollOperator" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "roles" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "passwordHash" TEXT NOT NULL,
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT true,
    "temporaryExpiresAt" TIMESTAMPTZ(3),
    "credentialVersion" INTEGER NOT NULL DEFAULT 1,
    "perPaymentLimit" DECIMAL(18,2) NOT NULL DEFAULT 500000,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TollOperator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TollAssignment" (
    "operatorId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,

    CONSTRAINT "TollAssignment_pkey" PRIMARY KEY ("operatorId","siteId")
);

-- CreateTable
CREATE TABLE "TollSession" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "operatorId" TEXT NOT NULL,
    "credentialVersion" INTEGER NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),

    CONSTRAINT "TollSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TollTerminal" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "capabilities" TEXT[],

    CONSTRAINT "TollTerminal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TollShift" (
    "id" TEXT NOT NULL,
    "operatorId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "terminalId" TEXT,
    "activeOperatorId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "openingAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "declaredCash" DECIMAL(18,2),
    "expectedCash" DECIMAL(18,2),
    "cashVariance" DECIMAL(18,2),
    "remittedCash" DECIMAL(18,2),
    "depositReference" TEXT,
    "depositConfirmedAt" TIMESTAMPTZ(3),
    "reviewReason" TEXT,
    "reviewedBy" TEXT,
    "openedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" TIMESTAMPTZ(3),
    "closedAt" TIMESTAMPTZ(3),

    CONSTRAINT "TollShift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TollTicket" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "issuer" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "fee" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL,
    "category" TEXT,
    "plate" TEXT,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "cancelled" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL,
    "sourceDigest" TEXT NOT NULL,

    CONSTRAINT "TollTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TollAttempt" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "operatorId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "fee" DECIMAL(18,2) NOT NULL,
    "total" DECIMAL(18,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "policyVersion" INTEGER NOT NULL,
    "beneficiaryReference" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "paymentStatus" "TollPaymentStatus" NOT NULL DEFAULT 'CREATED',
    "settlementStatus" "TollSettlementStatus" NOT NULL DEFAULT 'PENDING',
    "passageStatus" "TollPassageStatus" NOT NULL DEFAULT 'UNAVAILABLE',
    "receiptToken" TEXT,
    "receiptReference" TEXT,
    "providerReference" TEXT,
    "bankReference" TEXT,
    "fundingReference" TEXT,
    "confirmedAt" TIMESTAMPTZ(3),
    "consumedAt" TIMESTAMPTZ(3),
    "consumedBy" TEXT,
    "refundedAt" TIMESTAMPTZ(3),
    "refundReason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TollAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TollFunding" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ownerReference" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "available" DECIMAL(18,2) NOT NULL,
    "mode" TEXT NOT NULL,

    CONSTRAINT "TollFunding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TollProviderConfirmation" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "approvalTokenHash" TEXT,
    "status" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "approvedAt" TIMESTAMPTZ(3),
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TollProviderConfirmation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TollPosting" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "sourceReference" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TollPosting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TollOutbox" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveredAt" TIMESTAMPTZ(3),

    CONSTRAINT "TollOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TollPrintEvent" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "operatorId" TEXT NOT NULL,
    "duplicate" BOOLEAN NOT NULL,
    "outcome" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TollPrintEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TollAudit" (
    "id" TEXT NOT NULL,
    "companyId" TEXT,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TollAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TollRateBucket" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TollRateBucket_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "TollCompany_status_mode_idx" ON "TollCompany"("status", "mode");

-- CreateIndex
CREATE INDEX "TollSite_companyId_active_idx" ON "TollSite"("companyId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "TollSite_companyId_name_key" ON "TollSite"("companyId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "TollOperator_phone_key" ON "TollOperator"("phone");

-- CreateIndex
CREATE INDEX "TollOperator_companyId_active_idx" ON "TollOperator"("companyId", "active");

-- CreateIndex
CREATE INDEX "TollAssignment_siteId_idx" ON "TollAssignment"("siteId");

-- CreateIndex
CREATE UNIQUE INDEX "TollSession_tokenHash_key" ON "TollSession"("tokenHash");

-- CreateIndex
CREATE INDEX "TollSession_operatorId_revokedAt_idx" ON "TollSession"("operatorId", "revokedAt");

-- CreateIndex
CREATE INDEX "TollSession_expiresAt_idx" ON "TollSession"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "TollTerminal_reference_key" ON "TollTerminal"("reference");

-- CreateIndex
CREATE INDEX "TollTerminal_siteId_active_idx" ON "TollTerminal"("siteId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "TollShift_activeOperatorId_key" ON "TollShift"("activeOperatorId");

-- CreateIndex
CREATE INDEX "TollShift_siteId_status_openedAt_idx" ON "TollShift"("siteId", "status", "openedAt");

-- CreateIndex
CREATE INDEX "TollShift_operatorId_openedAt_idx" ON "TollShift"("operatorId", "openedAt");

-- CreateIndex
CREATE INDEX "TollTicket_siteId_expiresAt_idx" ON "TollTicket"("siteId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "TollTicket_companyId_issuer_reference_key" ON "TollTicket"("companyId", "issuer", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "TollAttempt_ticketId_key" ON "TollAttempt"("ticketId");

-- CreateIndex
CREATE UNIQUE INDEX "TollAttempt_receiptToken_key" ON "TollAttempt"("receiptToken");

-- CreateIndex
CREATE UNIQUE INDEX "TollAttempt_receiptReference_key" ON "TollAttempt"("receiptReference");

-- CreateIndex
CREATE UNIQUE INDEX "TollAttempt_providerReference_key" ON "TollAttempt"("providerReference");

-- CreateIndex
CREATE UNIQUE INDEX "TollAttempt_bankReference_key" ON "TollAttempt"("bankReference");

-- CreateIndex
CREATE INDEX "TollAttempt_shiftId_paymentStatus_idx" ON "TollAttempt"("shiftId", "paymentStatus");

-- CreateIndex
CREATE INDEX "TollAttempt_settlementStatus_createdAt_idx" ON "TollAttempt"("settlementStatus", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TollAttempt_operatorId_idempotencyKey_key" ON "TollAttempt"("operatorId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "TollFunding_companyId_key" ON "TollFunding"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "TollProviderConfirmation_attemptId_key" ON "TollProviderConfirmation"("attemptId");

-- CreateIndex
CREATE UNIQUE INDEX "TollProviderConfirmation_approvalTokenHash_key" ON "TollProviderConfirmation"("approvalTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "TollProviderConfirmation_reference_key" ON "TollProviderConfirmation"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "TollPosting_reference_key" ON "TollPosting"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "TollPosting_attemptId_kind_key" ON "TollPosting"("attemptId", "kind");

-- CreateIndex
CREATE INDEX "TollOutbox_status_nextAttemptAt_idx" ON "TollOutbox"("status", "nextAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "TollOutbox_attemptId_kind_key" ON "TollOutbox"("attemptId", "kind");

-- CreateIndex
CREATE INDEX "TollPrintEvent_attemptId_createdAt_idx" ON "TollPrintEvent"("attemptId", "createdAt");

-- CreateIndex
CREATE INDEX "TollAudit_companyId_createdAt_idx" ON "TollAudit"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "TollAudit_targetId_createdAt_idx" ON "TollAudit"("targetId", "createdAt");

-- CreateIndex
CREATE INDEX "TollRateBucket_expiresAt_idx" ON "TollRateBucket"("expiresAt");

-- AddForeignKey
ALTER TABLE "TollSite" ADD CONSTRAINT "TollSite_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "TollCompany"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TollOperator" ADD CONSTRAINT "TollOperator_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "TollCompany"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TollAssignment" ADD CONSTRAINT "TollAssignment_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "TollOperator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TollAssignment" ADD CONSTRAINT "TollAssignment_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "TollSite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TollSession" ADD CONSTRAINT "TollSession_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "TollOperator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TollTerminal" ADD CONSTRAINT "TollTerminal_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "TollSite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TollShift" ADD CONSTRAINT "TollShift_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "TollOperator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TollShift" ADD CONSTRAINT "TollShift_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "TollSite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TollShift" ADD CONSTRAINT "TollShift_terminalId_fkey" FOREIGN KEY ("terminalId") REFERENCES "TollTerminal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TollTicket" ADD CONSTRAINT "TollTicket_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "TollCompany"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TollTicket" ADD CONSTRAINT "TollTicket_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "TollSite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TollAttempt" ADD CONSTRAINT "TollAttempt_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "TollTicket"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TollAttempt" ADD CONSTRAINT "TollAttempt_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "TollOperator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TollAttempt" ADD CONSTRAINT "TollAttempt_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "TollShift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TollFunding" ADD CONSTRAINT "TollFunding_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "TollCompany"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TollProviderConfirmation" ADD CONSTRAINT "TollProviderConfirmation_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "TollAttempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TollPosting" ADD CONSTRAINT "TollPosting_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "TollAttempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TollOutbox" ADD CONSTRAINT "TollOutbox_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "TollAttempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TollPrintEvent" ADD CONSTRAINT "TollPrintEvent_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "TollAttempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TollCompany" ADD CONSTRAINT "TollCompany_settings_check" CHECK (
  "currency" IN ('CDF','USD') AND "mode" IN ('DISABLED','DEMO','LIVE') AND "status" IN ('DRAFT','ACTIVE','SUSPENDED') AND "cashPolicy" IN ('DISABLED','DEFERRED','PREFUNDED')
);
ALTER TABLE "TollOperator" ADD CONSTRAINT "TollOperator_roles_check" CHECK (
  cardinality("roles") BETWEEN 1 AND 4 AND "roles" <@ ARRAY['TOLL_AGENT','TOLL_SUPERVISOR','TOLL_CONTROLLER','TOLL_VIEWER']::text[] AND "perPaymentLimit" > 0
);
ALTER TABLE "TollShift" ADD CONSTRAINT "TollShift_cash_check" CHECK (
  "openingAmount">=0 AND ("declaredCash" IS NULL OR "declaredCash">=0) AND ("remittedCash" IS NULL OR "remittedCash">=0)
  AND (("status" IN ('OPEN','SUBMITTED') AND "activeOperatorId"="operatorId") OR ("status"='CLOSED' AND "activeOperatorId" IS NULL))
);
ALTER TABLE "TollTicket" ADD CONSTRAINT "TollTicket_money_check" CHECK ("amount">0 AND "fee">=0 AND "currency" IN ('CDF','USD'));
ALTER TABLE "TollAttempt" ADD CONSTRAINT "TollAttempt_money_check" CHECK ("amount">0 AND "fee">=0 AND "total"="amount"+"fee" AND "currency" IN ('CDF','USD') AND "method" IN ('CASH','PREFUNDED','DEMO_DIGITAL'));
ALTER TABLE "TollAttempt" ADD CONSTRAINT "TollAttempt_receipt_check" CHECK (
  "paymentStatus" NOT IN ('CONFIRMED','REFUNDED') OR ("receiptToken" IS NOT NULL AND "receiptReference" IS NOT NULL AND "confirmedAt" IS NOT NULL)
);
ALTER TABLE "TollFunding" ADD CONSTRAINT "TollFunding_available_check" CHECK ("available">=0 AND "currency" IN ('CDF','USD'));
ALTER TABLE "TollPosting" ADD CONSTRAINT "TollPosting_sign_check" CHECK (
 ("kind" IN ('REFUND','BANK_REVERSAL') AND "amount"<0) OR ("kind" IN ('CASH_RECEIVED','PREFUND_CONSUMED','PROVIDER_CONFIRMED','BANK_CREDIT') AND "amount">0)
);
INSERT INTO "AdminPermission" ("id","name") VALUES
 ('toll-view','VIEW_TOLL'),('toll-manage','MANAGE_TOLL'),('toll-bank-approve','APPROVE_TOLL_BANK'),('toll-export','EXPORT_TOLL')
 ON CONFLICT ("name") DO NOTHING;
COMMIT;
