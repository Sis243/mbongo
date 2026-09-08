-- Add USD pocket to Wallet + ExchangeRate config table
ALTER TABLE "Wallet" ADD COLUMN IF NOT EXISTS "usdBalance" DOUBLE PRECISION NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "ExchangeRate" (
  "id"           TEXT    NOT NULL DEFAULT 'USD_CDF',
  "buyRate"      DOUBLE PRECISION NOT NULL DEFAULT 2350,
  "sellRate"     DOUBLE PRECISION NOT NULL DEFAULT 2250,
  "baseCurrency" TEXT    NOT NULL DEFAULT 'USD',
  "quoteCurrency" TEXT   NOT NULL DEFAULT 'CDF',
  "updatedAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExchangeRate_pkey" PRIMARY KEY ("id")
);

-- Insert default USD/CDF rate if not exists
INSERT INTO "ExchangeRate" ("id", "buyRate", "sellRate")
VALUES ('USD_CDF', 2350, 2250)
ON CONFLICT ("id") DO NOTHING;
