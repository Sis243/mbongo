DO $$ BEGIN
  IF current_database() <> 'mbongo_migration_qa' OR inet_server_port() <> 54332 THEN RAISE EXCEPTION 'Isolated migration QA database required'; END IF;
  IF (SELECT "balance" FROM "Wallet" WHERE "id" = 'legacy-wallet') <> 0.30 THEN RAISE EXCEPTION 'Legacy balance changed'; END IF;
  IF (SELECT "usdBalance" FROM "Wallet" WHERE "id" = 'legacy-wallet') <> 1.01 THEN RAISE EXCEPTION 'Cent rounding incorrect'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "WalletLedgerEntry" WHERE "id" = 'legacy-entry' AND "transactionId" = 'legacy-tx' AND "balanceAfter" = 0.30) THEN RAISE EXCEPTION 'Legacy ledger lost'; END IF;
  IF (SELECT data_type FROM information_schema.columns WHERE table_name = 'Wallet' AND column_name = 'balance') <> 'numeric' THEN RAISE EXCEPTION 'Non-exact storage'; END IF;
END $$;
