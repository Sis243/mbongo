DO $$ BEGIN
  IF current_database() <> 'mbongo_precision_legacy_qa' OR inet_server_port() <> 54332 THEN RAISE EXCEPTION 'Isolated precision migration QA database required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "CashAgent" WHERE "id" = 'precision-agent' AND "dailyCashInLimit" = 5000.13 AND "dailyCashOutLimit" = 10000.01 AND "commissionBalance" = 0.30) THEN RAISE EXCEPTION 'Legacy agent values changed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "CashAgentCommissionPayout" WHERE "id" = 'precision-payout' AND "agentId" = 'precision-agent' AND "amount" = 0.10 AND "previousBalance" = 0.30 AND "nextBalance" = 0.20) THEN RAISE EXCEPTION 'Payout or ownership lost'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "SavingsGoal" WHERE "id" = 'precision-goal' AND "userId" = 'precision-legacy' AND "targetAmount" = 500.01 AND "savedAmount" = 0.30) THEN RAISE EXCEPTION 'Savings amounts lost'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "Tontine" WHERE "id" = 'precision-group' AND "amount" = 0.10 AND "currency" = 'USD') THEN RAISE EXCEPTION 'Tontine amount or currency changed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "TontineRound" WHERE "id" = 'precision-round' AND "tontineId" = 'precision-group' AND "targetAmount" = 0.30 AND "collectedAmount" = 0.20) THEN RAISE EXCEPTION 'Round amounts changed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "TontineContribution" WHERE "id" = 'precision-contribution' AND "roundId" = 'precision-round' AND "userId" = 'precision-legacy' AND "amount" = 0.10 AND "currency" = 'USD') THEN RAISE EXCEPTION 'Contribution or ownership lost'; END IF;
  IF (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = 'public' AND data_type = 'numeric' AND numeric_precision = 18 AND numeric_scale = 2 AND table_name IN ('CashAgent', 'CashAgentCommissionPayout', 'SavingsGoal', 'Tontine', 'TontineRound', 'TontineContribution')) <> 12 THEN RAISE EXCEPTION 'Exact storage is incomplete'; END IF;
END $$;
