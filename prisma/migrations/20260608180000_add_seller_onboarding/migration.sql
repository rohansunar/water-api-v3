-- AlterTable
ALTER TABLE "Seller"
ADD COLUMN "onboardingStep" TEXT NOT NULL DEFAULT 'WELCOME',
ADD COLUMN "hasCompletedOnboarding" BOOLEAN NOT NULL DEFAULT false;
