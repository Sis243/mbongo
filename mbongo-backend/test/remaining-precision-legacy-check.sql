DO $$ BEGIN
  IF current_database() <> 'mbongo_financial_legacy_qa' OR inet_server_port() <> 54332 THEN RAISE EXCEPTION 'Isolated financial migration QA database required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "VirtualCard" WHERE "id" = 'financial-card' AND "userId" = 'financial-legacy' AND "balance" = 0.30) THEN RAISE EXCEPTION 'Card lost'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "VirtualCardOperation" WHERE "id" = 'financial-operation' AND "cardId" = 'financial-card' AND "amount" IS NULL AND "balanceBefore" IS NULL AND "balanceAfter" = 0.30) THEN RAISE EXCEPTION 'Nullable operation values lost'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "PaymentLink" WHERE "id" = 'financial-link' AND "userId" = 'financial-legacy' AND "amount" = 0.30 AND "currency" = 'USD') THEN RAISE EXCEPTION 'Link lost'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "Merchant" WHERE "id" = 'financial-merchant' AND "dailyVolume" = 0.30) THEN RAISE EXCEPTION 'Merchant volume lost'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "WithdrawalCode" WHERE "id" = 'financial-code' AND "userId" = 'financial-legacy' AND "amount" = 0.30 AND "currency" = 'USD') THEN RAISE EXCEPTION 'Code lost'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "TransactionFee" WHERE "id" = 'financial-fee' AND "fixedFee" = 0.30 AND "percentFee" = 0.123457 AND "agentPercentCommission" = 0.654322 AND "minAmount" = 1.01 AND "maxAmount" = 1000.01 AND "dailyLimit" = 2000.01 AND "monthlyLimit" = 3000.01 AND "agentFixedCommission" = 0.30) THEN RAISE EXCEPTION 'Fee precision lost'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "Currency" WHERE "id" = 'QAX' AND "rate" = 0.91234568) THEN RAISE EXCEPTION 'Currency precision lost'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "ExchangeRate" WHERE "id" = 'QA-LEGACY' AND "buyRate" = 2250.12345679 AND "sellRate" = 2249.98765432) THEN RAISE EXCEPTION 'Legacy rates lost'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "LinkedBankAccount" WHERE "id" = 'financial-account' AND "userId" = 'financial-legacy' AND "balance" = 0.30) THEN RAISE EXCEPTION 'Linked account lost'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "MonthlyBudget" WHERE "id" = 'financial-budget' AND "userId" = 'financial-legacy' AND "limitAmount" = 0.30) THEN RAISE EXCEPTION 'Budget lost'; END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND data_type = 'double precision') THEN RAISE EXCEPTION 'Floating storage remains'; END IF;
END $$;
