CREATE TABLE "Tontine" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "emoji" TEXT,
    "inviteCode" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'CDF',
    "frequency" TEXT NOT NULL DEFAULT 'MONTHLY',
    "maxMembers" INTEGER NOT NULL,
    "startDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Tontine_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TontineMember" (
    "id" TEXT NOT NULL,
    "tontineId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TontineMember_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TontineRound" (
    "id" TEXT NOT NULL,
    "tontineId" TEXT NOT NULL,
    "roundNumber" INTEGER NOT NULL,
    "beneficiaryId" TEXT NOT NULL,
    "targetAmount" DOUBLE PRECISION NOT NULL,
    "collectedAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "dueDate" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TontineRound_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TontineContribution" (
    "id" TEXT NOT NULL,
    "roundId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'CDF',
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TontineContribution_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Tontine_inviteCode_key" ON "Tontine"("inviteCode");
CREATE INDEX "Tontine_createdBy_idx" ON "Tontine"("createdBy");
CREATE INDEX "Tontine_status_idx" ON "Tontine"("status");
CREATE INDEX "Tontine_inviteCode_idx" ON "Tontine"("inviteCode");

CREATE UNIQUE INDEX "TontineMember_tontineId_userId_key" ON "TontineMember"("tontineId", "userId");
CREATE INDEX "TontineMember_userId_idx" ON "TontineMember"("userId");

CREATE UNIQUE INDEX "TontineRound_tontineId_roundNumber_key" ON "TontineRound"("tontineId", "roundNumber");
CREATE INDEX "TontineRound_tontineId_status_idx" ON "TontineRound"("tontineId", "status");

CREATE UNIQUE INDEX "TontineContribution_roundId_userId_key" ON "TontineContribution"("roundId", "userId");
CREATE INDEX "TontineContribution_userId_idx" ON "TontineContribution"("userId");

ALTER TABLE "Tontine" ADD CONSTRAINT "Tontine_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TontineMember" ADD CONSTRAINT "TontineMember_tontineId_fkey" FOREIGN KEY ("tontineId") REFERENCES "Tontine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TontineMember" ADD CONSTRAINT "TontineMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TontineRound" ADD CONSTRAINT "TontineRound_tontineId_fkey" FOREIGN KEY ("tontineId") REFERENCES "Tontine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TontineContribution" ADD CONSTRAINT "TontineContribution_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "TontineRound"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TontineContribution" ADD CONSTRAINT "TontineContribution_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
