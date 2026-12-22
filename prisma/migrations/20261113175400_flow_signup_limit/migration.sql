CREATE TABLE "FlowSignupLimit" (
    "key" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL,
    "windowEnd" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FlowSignupLimit_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "FlowSignupLimit_windowEnd_idx" ON "FlowSignupLimit"("windowEnd");
