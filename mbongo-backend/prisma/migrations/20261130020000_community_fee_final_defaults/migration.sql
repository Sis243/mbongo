-- Final requested defaults: 0.5% for tontine payouts, 1% for requests.
-- Keep accepted group/request snapshots and unrelated or customized rules.
UPDATE "TransactionFee" SET "percentFee" = 0.5, "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'tontine' AND "percentFee" = 1 AND "fixedFee" = 0;
UPDATE "TransactionFee" SET "percentFee" = 1, "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'money-request' AND "percentFee" = 0.5 AND "fixedFee" = 0;
