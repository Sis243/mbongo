-- CreateTable
CREATE TABLE "WithdrawalCode" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'CDF',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "usedByAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WithdrawalCode_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WithdrawalCode_code_key" ON "WithdrawalCode"("code");

-- CreateIndex
CREATE INDEX "WithdrawalCode_code_idx" ON "WithdrawalCode"("code");

-- CreateIndex
CREATE INDEX "WithdrawalCode_userId_status_idx" ON "WithdrawalCode"("userId", "status");

-- AddForeignKey
ALTER TABLE "WithdrawalCode" ADD CONSTRAINT "WithdrawalCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
