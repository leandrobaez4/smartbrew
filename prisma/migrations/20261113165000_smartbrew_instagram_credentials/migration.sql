BEGIN;

CREATE TABLE "SmartBrewInstagramCredential" (
  "id" TEXT NOT NULL DEFAULT 'smartbrew',
  "accountId" TEXT,
  "metaSubjectIdHash" TEXT,
  "encryptedToken" TEXT,
  "expiresAt" TIMESTAMP(3),
  "authorizedAt" TIMESTAMP(3),
  "lastRefreshAt" TIMESTAMP(3),
  "lastRefreshError" TEXT,
  "refreshLeaseUntil" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SmartBrewInstagramCredential_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SmartBrewInstagramOAuthState" (
  "stateHash" TEXT NOT NULL,
  "sessionHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SmartBrewInstagramOAuthState_pkey" PRIMARY KEY ("stateHash")
);

CREATE INDEX "SmartBrewInstagramOAuthState_expiresAt_idx"
  ON "SmartBrewInstagramOAuthState"("expiresAt");

COMMIT;
