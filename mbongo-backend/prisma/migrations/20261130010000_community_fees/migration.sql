-- Preserve existing agreements: historical tontines keep their free policy.
ALTER TABLE "Tontine" ADD COLUMN "payoutFeePercent" DECIMAL(12,6) NOT NULL DEFAULT 0,
  ADD COLUMN "payoutFixedFee" DECIMAL(18,2) NOT NULL DEFAULT 0;
ALTER TABLE "TontineRound" ADD COLUMN "payoutFee" DECIMAL(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN "netPayoutAmount" DECIMAL(18,2);
UPDATE "TontineRound" SET "netPayoutAmount" = "targetAmount";
ALTER TABLE "Tontine" ADD CONSTRAINT "Tontine_fee_policy_check"
  CHECK ("payoutFeePercent" >= 0 AND "payoutFeePercent" < 100 AND "payoutFixedFee" >= 0);
ALTER TABLE "TontineRound" ADD CONSTRAINT "TontineRound_payout_check"
  CHECK ("payoutFee" >= 0 AND ("netPayoutAmount" IS NULL OR
    ("netPayoutAmount" > 0 AND "netPayoutAmount" + "payoutFee" = "targetAmount")));
INSERT INTO "TransactionFee" ("id","title","fixedFee","percentFee","minAmount","maxAmount","dailyLimit","monthlyLimit","agentFixedCommission","agentPercentCommission","currency","isActive","updatedAt")
VALUES ('tontine','Commission sur le versement de tontine',0,1,0,90000000000000,0,0,0,0,'CDF',true,CURRENT_TIMESTAMP),
  ('money-request','Frais de paiement d’une demande d’argent',0,0.5,0,90000000000000,0,0,0,0,'CDF',true,CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
