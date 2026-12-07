-- A toll station registration is separate from a commercial customer/company account.
ALTER TABLE "TollCompany"
 ADD COLUMN "registryKind" TEXT NOT NULL DEFAULT 'LEGACY_GROUP',
 ADD COLUMN "address" TEXT,
 ADD COLUMN "city" TEXT,
 ADD COLUMN "province" TEXT,
 ADD COLUMN "country" TEXT NOT NULL DEFAULT 'CD',
 ADD COLUMN "beneficiaryName" TEXT,
 ADD COLUMN "beneficiaryBankName" TEXT,
 ADD COLUMN "collectionRoute" TEXT NOT NULL DEFAULT 'UNCONFIGURED';
ALTER TABLE "TollCompany" ADD CONSTRAINT "TollCompany_registry_check" CHECK (
 "registryKind" IN ('LEGACY_GROUP','TOLL_STATION') AND
 "collectionRoute" IN ('UNCONFIGURED','PLATFORM_THEN_SETTLEMENT','DIRECT_TO_BENEFICIARY') AND
 ("registryKind" <> 'TOLL_STATION' OR (
  "address" IS NOT NULL AND length(btrim("address"))>0 AND
  "city" IS NOT NULL AND length(btrim("city"))>0 AND
  "beneficiaryName" IS NOT NULL AND length(btrim("beneficiaryName"))>0 AND
  "beneficiaryBankName" IS NOT NULL AND length(btrim("beneficiaryBankName"))>0
 ))
);
