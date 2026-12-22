ALTER TABLE "FlowContact"
  ADD COLUMN "automationOptedOut" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "automationPreferenceAt" TIMESTAMP(3);
