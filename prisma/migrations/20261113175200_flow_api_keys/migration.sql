CREATE TYPE "FlowApiScope" AS ENUM ('CONTACTS', 'CATALOG', 'ANALYTICS');

CREATE TABLE "FlowApiKey" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "authorizationAt" TIMESTAMP(3) NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "scopes" "FlowApiScope"[],
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "rateWindowStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requestCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FlowApiKey_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FlowApiKey_tokenHash_key" ON "FlowApiKey"("tokenHash");
CREATE INDEX "FlowApiKey_connectionId_authorizationAt_revokedAt_expiresAt_idx" ON "FlowApiKey"("connectionId", "authorizationAt", "revokedAt", "expiresAt");
CREATE INDEX "FlowApiKey_createdById_idx" ON "FlowApiKey"("createdById");
ALTER TABLE "FlowApiKey" ADD CONSTRAINT "FlowApiKey_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "InstagramConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FlowApiKey" ADD CONSTRAINT "FlowApiKey_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "PortalMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;
