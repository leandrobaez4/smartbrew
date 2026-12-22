BEGIN;

-- Legacy identities remain workspace owners. The connection's memberId is
-- unchanged, including the authenticated data associated with its encrypted token.
ALTER TABLE "PortalMember" ADD COLUMN "ownsFlowWorkspace" BOOLEAN NOT NULL DEFAULT true;
CREATE TYPE "FlowWorkspaceRole" AS ENUM ('OWNER', 'ADMIN', 'EDITOR', 'AGENT', 'VIEWER');

CREATE TABLE "FlowWorkspace" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FlowWorkspace_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FlowWorkspace_id_fkey" FOREIGN KEY ("id") REFERENCES "PortalMember"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "FlowWorkspaceMembership" (
  "workspaceId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "role" "FlowWorkspaceRole" NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FlowWorkspaceMembership_pkey" PRIMARY KEY ("workspaceId", "memberId"),
  CONSTRAINT "FlowWorkspaceMembership_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "FlowWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "FlowWorkspaceMembership_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "PortalMember"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "FlowWorkspaceMembership_owner_check" CHECK (("role" = 'OWNER') = ("memberId" = "workspaceId"))
);
CREATE INDEX "FlowWorkspaceMembership_memberId_idx" ON "FlowWorkspaceMembership" ("memberId");

CREATE TABLE "FlowWorkspaceInvitation" (
  "workspaceId" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "role" "FlowWorkspaceRole" NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FlowWorkspaceInvitation_pkey" PRIMARY KEY ("workspaceId", "email"),
  CONSTRAINT "FlowWorkspaceInvitation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "FlowWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "FlowWorkspaceInvitation_role_check" CHECK ("role" <> 'OWNER')
);
CREATE UNIQUE INDEX "FlowWorkspaceInvitation_tokenHash_key" ON "FlowWorkspaceInvitation" ("tokenHash");
CREATE INDEX "FlowWorkspaceInvitation_expiresAt_idx" ON "FlowWorkspaceInvitation" ("expiresAt");

INSERT INTO "FlowWorkspace" ("id", "name", "createdAt", "updatedAt")
SELECT "id", CASE WHEN "reviewExpiresAt" IS NOT NULL THEN 'Espacio de revisión' ELSE 'Mi espacio' END, "createdAt", CURRENT_TIMESTAMP
FROM "PortalMember" WHERE "ownsFlowWorkspace" = true ON CONFLICT DO NOTHING;
INSERT INTO "FlowWorkspaceMembership" ("workspaceId", "memberId", "role", "createdAt")
SELECT "id", "id", 'OWNER'::"FlowWorkspaceRole", "createdAt" FROM "FlowWorkspace" ON CONFLICT DO NOTHING;

COMMIT;
