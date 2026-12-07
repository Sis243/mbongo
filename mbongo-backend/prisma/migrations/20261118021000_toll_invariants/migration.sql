BEGIN;
ALTER TABLE "TollShift" DROP CONSTRAINT "TollShift_cash_check";
ALTER TABLE "TollShift" ADD CONSTRAINT "TollShift_cash_check" CHECK (
  "openingAmount">=0 AND ("declaredCash" IS NULL OR "declaredCash">=0) AND ("remittedCash" IS NULL OR "remittedCash">=0)
  AND (("status" IN ('OPEN','SUBMITTED') AND "activeOperatorId" IS NOT NULL AND "activeOperatorId"="operatorId") OR ("status"='CLOSED' AND "activeOperatorId" IS NULL))
);
ALTER TABLE "TollOperator" ALTER COLUMN "roles" SET NOT NULL;
ALTER TABLE "TollAttempt" ADD CONSTRAINT "TollAttempt_passage_check" CHECK (
  ("passageStatus" NOT IN ('AVAILABLE','CONSUMED') OR "paymentStatus"='CONFIRMED')
  AND ("passageStatus"<>'CONSUMED' OR ("consumedAt" IS NOT NULL AND "consumedBy" IS NOT NULL))
  AND ("settlementStatus"<>'CONFIRMED' OR ("bankReference" IS NOT NULL AND "paymentStatus"='CONFIRMED'))
);
ALTER TABLE "TollOutbox" ADD CONSTRAINT "TollOutbox_state_check" CHECK ("status" IN ('PENDING','DELIVERED','SUPERSEDED') AND "kind" IN ('PAID','REFUNDED') AND "attempts">=0);
COMMIT;
