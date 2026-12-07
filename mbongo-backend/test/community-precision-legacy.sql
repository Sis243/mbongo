-- Apply to an empty local QA database BEFORE 20261123030000.
DO $$ BEGIN
  IF current_database() <> 'mbongo_precision_legacy_qa' OR inet_server_port() <> 54332 THEN RAISE EXCEPTION 'Isolated precision migration QA database required'; END IF;
  IF EXISTS (SELECT 1 FROM "User") THEN RAISE EXCEPTION 'Empty QA database required'; END IF;
END $$;
INSERT INTO "User" ("id", "name", "phone", "pinHash") VALUES ('precision-legacy', 'Legacy precision QA', '+243000000088', 'not-a-login');
INSERT INTO "CashAgent" ("id", "code", "name", "dailyCashInLimit", "dailyCashOutLimit", "commissionBalance", "updatedAt") VALUES ('precision-agent', 'PRECISION-LEGACY', 'Legacy agent', 5000.125, 10000.005, 0.30000000000000004, CURRENT_TIMESTAMP);
INSERT INTO "CashAgentCommissionPayout" ("id", "agentId", "amount", "previousBalance", "nextBalance") VALUES ('precision-payout', 'precision-agent', 0.1, 0.30000000000000004, 0.20000000000000004);
INSERT INTO "SavingsGoal" ("id", "userId", "name", "targetAmount", "savedAmount", "updatedAt") VALUES ('precision-goal', 'precision-legacy', 'Legacy goal', 500.005, 0.30000000000000004, CURRENT_TIMESTAMP);
INSERT INTO "Tontine" ("id", "name", "inviteCode", "amount", "currency", "maxMembers", "createdBy", "updatedAt") VALUES ('precision-group', 'Legacy group', 'QA8888', 0.10000000000000002, 'USD', 3, 'precision-legacy', CURRENT_TIMESTAMP);
INSERT INTO "TontineRound" ("id", "tontineId", "roundNumber", "beneficiaryId", "targetAmount", "collectedAmount") VALUES ('precision-round', 'precision-group', 1, 'precision-legacy', 0.30000000000000004, 0.20000000000000004);
INSERT INTO "TontineContribution" ("id", "roundId", "userId", "amount", "currency") VALUES ('precision-contribution', 'precision-round', 'precision-legacy', 0.10000000000000002, 'USD');
