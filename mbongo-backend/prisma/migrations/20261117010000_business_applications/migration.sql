BEGIN;

-- AlterTable
ALTER TABLE "CashAgent" ALTER COLUMN "status" SET DEFAULT 'SUSPENDED';

-- AlterTable
ALTER TABLE "KycDocument" ADD COLUMN     "reviewReason" TEXT,
ADD COLUMN     "reviewStatus" TEXT NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedBy" TEXT;

-- CreateTable
CREATE TABLE "BusinessApplication" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "businessName" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "policySnapshot" TEXT NOT NULL,
    "legacyApproval" BOOLEAN NOT NULL DEFAULT false,
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "reviewReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessApplicationDocument" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "requirementId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "content" BYTEA NOT NULL,
    "reviewStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BusinessApplicationDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BusinessApplication_userId_role_status_idx" ON "BusinessApplication"("userId", "role", "status");

-- CreateIndex
CREATE INDEX "BusinessApplication_status_createdAt_idx" ON "BusinessApplication"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessApplicationDocument_applicationId_requirementId_key" ON "BusinessApplicationDocument"("applicationId", "requirementId");

-- AddForeignKey
ALTER TABLE "BusinessApplication" ADD CONSTRAINT "BusinessApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessApplicationDocument" ADD CONSTRAINT "BusinessApplicationDocument_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "BusinessApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A user may have one editable/submitted request and one approval per role.
CREATE UNIQUE INDEX "BusinessApplication_open_role" ON "BusinessApplication" ("userId", "role") WHERE "status" IN ('DRAFT', 'SUBMITTED');
CREATE UNIQUE INDEX "BusinessApplication_approved_role" ON "BusinessApplication" ("userId", "role") WHERE "status" = 'APPROVED';
ALTER TABLE "BusinessApplication" ADD CONSTRAINT "BusinessApplication_role_check" CHECK ("role" IN ('AGENT','MERCHANT'));
ALTER TABLE "BusinessApplication" ADD CONSTRAINT "BusinessApplication_status_check" CHECK ("status" IN ('DRAFT','SUBMITTED','APPROVED','REJECTED','CANCELLED'));

-- Preserve only existing, unambiguous accounts already activated by administration.
-- This snapshot runs once. A future registration cannot inherit these grants.
INSERT INTO "BusinessApplication" ("id","userId","role","status","businessName","location","policySnapshot","legacyApproval","submittedAt","reviewedAt","reviewedBy","reviewReason","createdAt","updatedAt")
SELECT md5('legacy-agent:' || u."id"),u."id",'AGENT','APPROVED',a."name",coalesce(a."location",''),'{"legacyDirectionActivation":true}',true,now(),now(),'LEGACY_ADMIN_ACTIVATION','Compte déjà activé par administration avant cette migration',now(),now()
FROM "User" u JOIN "CashAgent" a ON a."phone"=u."phone"
WHERE u."status"='ACTIVE' AND a."status"='ACTIVE' AND (SELECT count(*) FROM "CashAgent" x WHERE x."phone"=u."phone")=1;
INSERT INTO "BusinessApplication" ("id","userId","role","status","businessName","location","policySnapshot","legacyApproval","submittedAt","reviewedAt","reviewedBy","reviewReason","createdAt","updatedAt")
SELECT md5('legacy-merchant:' || u."id"),u."id",'MERCHANT','APPROVED',m."name",coalesce(m."location",''),'{"legacyDirectionActivation":true}',true,now(),now(),'LEGACY_ADMIN_ACTIVATION','Compte déjà activé par administration avant cette migration',now(),now()
FROM "User" u JOIN "Merchant" m ON m."phone"=u."phone"
WHERE u."status"='ACTIVE' AND m."status"='ACTIVE' AND (SELECT count(*) FROM "Merchant" x WHERE x."phone"=u."phone")=1;
INSERT INTO "AdminPermission" ("id","name") VALUES ('business-application-review','REVIEW_BUSINESS_APPLICATIONS') ON CONFLICT ("name") DO NOTHING;
INSERT INTO "AuditLog" ("id","action","entityType","metadata") VALUES ('business-role-migration-20261117','BUSINESS_ROLE_LEGACY_MIGRATION','BusinessApplication','{"source":"Existing administration activations","newRegistrations":"CLIENT only"}');

ALTER TABLE "KycDocument" ADD CONSTRAINT "KycDocument_reviewStatus_check" CHECK ("reviewStatus" IN ('PENDING','VERIFIED','REJECTED'));
ALTER TABLE "BusinessApplicationDocument" ADD CONSTRAINT "BusinessDocument_reviewStatus_check" CHECK ("reviewStatus" IN ('PENDING','VERIFIED','REJECTED'));

COMMIT;
