-- AlterTable
ALTER TABLE "Project" ADD COLUMN "publishedAt" DATETIME;

-- Projects made before there were drafts were already public, and stay so.
UPDATE "Project" SET "publishedAt" = CURRENT_TIMESTAMP;
