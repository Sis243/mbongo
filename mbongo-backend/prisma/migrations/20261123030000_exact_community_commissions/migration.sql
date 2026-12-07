-- Continue the exact-money conversion without changing ownership or currency.
BEGIN;
ALTER TABLE "CashAgent" ALTER COLUMN "dailyCashInLimit" TYPE DECIMAL(18,2) USING ROUND("dailyCashInLimit"::numeric, 2);
ALTER TABLE "CashAgent" ALTER COLUMN "dailyCashOutLimit" TYPE DECIMAL(18,2) USING ROUND("dailyCashOutLimit"::numeric, 2);
ALTER TABLE "CashAgent" ALTER COLUMN "commissionBalance" TYPE DECIMAL(18,2) USING ROUND("commissionBalance"::numeric, 2);
ALTER TABLE "CashAgentCommissionPayout" ALTER COLUMN "amount" TYPE DECIMAL(18,2) USING ROUND("amount"::numeric, 2);
ALTER TABLE "CashAgentCommissionPayout" ALTER COLUMN "previousBalance" TYPE DECIMAL(18,2) USING ROUND("previousBalance"::numeric, 2);
ALTER TABLE "CashAgentCommissionPayout" ALTER COLUMN "nextBalance" TYPE DECIMAL(18,2) USING ROUND("nextBalance"::numeric, 2);
ALTER TABLE "SavingsGoal" ALTER COLUMN "targetAmount" TYPE DECIMAL(18,2) USING ROUND("targetAmount"::numeric, 2);
ALTER TABLE "SavingsGoal" ALTER COLUMN "savedAmount" TYPE DECIMAL(18,2) USING ROUND("savedAmount"::numeric, 2);
ALTER TABLE "Tontine" ALTER COLUMN "amount" TYPE DECIMAL(18,2) USING ROUND("amount"::numeric, 2);
ALTER TABLE "TontineRound" ALTER COLUMN "targetAmount" TYPE DECIMAL(18,2) USING ROUND("targetAmount"::numeric, 2);
ALTER TABLE "TontineRound" ALTER COLUMN "collectedAmount" TYPE DECIMAL(18,2) USING ROUND("collectedAmount"::numeric, 2);
ALTER TABLE "TontineContribution" ALTER COLUMN "amount" TYPE DECIMAL(18,2) USING ROUND("amount"::numeric, 2);
COMMIT;
