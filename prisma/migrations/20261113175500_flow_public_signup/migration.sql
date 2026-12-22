CREATE TABLE "FlowSignup" (
    "email" TEXT NOT NULL,
    "workspaceName" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FlowSignup_pkey" PRIMARY KEY ("email")
);

CREATE UNIQUE INDEX "FlowSignup_tokenHash_key" ON "FlowSignup"("tokenHash");
CREATE INDEX "FlowSignup_expiresAt_idx" ON "FlowSignup"("expiresAt");
