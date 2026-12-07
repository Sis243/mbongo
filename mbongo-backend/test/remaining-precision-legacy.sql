-- Apply to an empty local QA database BEFORE 20261123040000.
DO $$ BEGIN
  IF current_database() <> 'mbongo_financial_legacy_qa' OR inet_server_port() <> 54332 THEN RAISE EXCEPTION 'Isolated financial migration QA database required'; END IF;
  IF EXISTS (SELECT 1 FROM "User") THEN RAISE EXCEPTION 'Empty QA database required'; END IF;
END $$;
INSERT INTO "User" ("id", "name", "phone", "pinHash") VALUES ('financial-legacy', 'Legacy financial QA', '+243000000087', 'not-a-login');
INSERT INTO "VirtualCard" ("id", "userId", "holderName", "currency", "brand", "maskedPan", "last4", "expiry", "balance", "updatedAt") VALUES ('financial-card', 'financial-legacy', 'QA', 'CDF', 'VISA', '4111 **** **** 0000', '0000', '01/30', 0.30000000000000004, CURRENT_TIMESTAMP);
INSERT INTO "VirtualCardOperation" ("id", "cardId", "type", "actorType", "amount", "balanceBefore", "balanceAfter") VALUES ('financial-operation', 'financial-card', 'CREATED', 'CLIENT', NULL, NULL, 0.30000000000000004);
INSERT INTO "PaymentLink" ("id", "userId", "title", "amount", "currency", "updatedAt") VALUES ('financial-link', 'financial-legacy', 'QA', 0.30000000000000004, 'USD', CURRENT_TIMESTAMP);
INSERT INTO "Merchant" ("id", "name", "dailyVolume", "updatedAt") VALUES ('financial-merchant', 'QA', 0.30000000000000004, CURRENT_TIMESTAMP);
INSERT INTO "WithdrawalCode" ("id", "code", "userId", "amount", "currency", "expiresAt") VALUES ('financial-code', '887766', 'financial-legacy', 0.30000000000000004, 'USD', CURRENT_TIMESTAMP + INTERVAL '1 hour');
INSERT INTO "TransactionFee" ("id", "title", "fixedFee", "percentFee", "minAmount", "maxAmount", "dailyLimit", "monthlyLimit", "agentFixedCommission", "agentPercentCommission", "updatedAt") VALUES ('financial-fee', 'QA', 0.30000000000000004, 0.123456789, 1.005, 1000.005, 2000.005, 3000.005, 0.30000000000000004, 0.654321789, CURRENT_TIMESTAMP);
INSERT INTO "Currency" ("id", "country", "name", "symbol", "rateLabel", "rate", "updatedAt") VALUES ('QAX', 'QA', 'QA', 'QA', 'QA', 0.9123456789, CURRENT_TIMESTAMP);
INSERT INTO "ExchangeRate" ("id", "buyRate", "sellRate", "updatedAt") VALUES ('QA-LEGACY', 2250.123456789, 2249.987654321, CURRENT_TIMESTAMP);
INSERT INTO "LinkedBankAccount" ("id", "userId", "accountNumber", "accountHolder", "balance") VALUES ('financial-account', 'financial-legacy', 'LOCAL-QA-LEGACY', 'QA', 0.30000000000000004);
INSERT INTO "MonthlyBudget" ("id", "userId", "category", "limitAmount", "updatedAt") VALUES ('financial-budget', 'financial-legacy', 'QA', 0.30000000000000004, CURRENT_TIMESTAMP);
