-- Run only on an empty, isolated local QA database BEFORE the exact-money migration.
DO $$ BEGIN
  IF current_database() <> 'mbongo_migration_qa' OR inet_server_port() <> 54332 THEN
    RAISE EXCEPTION 'Isolated migration QA database required';
  END IF;
  IF EXISTS (SELECT 1 FROM "User") THEN RAISE EXCEPTION 'Empty QA database required'; END IF;
END $$;
INSERT INTO "User" ("id", "name", "phone", "pinHash") VALUES ('legacy-qa', 'Legacy QA', '+243000000099', 'not-a-login');
INSERT INTO "Wallet" ("id", "userId", "balance", "usdBalance") VALUES ('legacy-wallet', 'legacy-qa', 0.30000000000000004, 1.005);
INSERT INTO "Transaction" ("id", "type", "amount", "fee", "senderId", "updatedAt") VALUES ('legacy-tx', 'TRANSFER', 0.1, 0, 'legacy-qa', CURRENT_TIMESTAMP);
INSERT INTO "WalletLedgerEntry" ("id", "walletId", "transactionId", "entryType", "direction", "amount", "balanceBefore", "balanceAfter") VALUES ('legacy-entry', 'legacy-wallet', 'legacy-tx', 'TRANSFER', 'DEBIT', 0.1, 0.4, 0.30000000000000004);
