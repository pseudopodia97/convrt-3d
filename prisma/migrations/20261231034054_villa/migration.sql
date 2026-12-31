-- CreateEnum
CREATE TYPE "Archetype" AS ENUM ('HIGH_RISE_TOWER', 'LUXURY_VILLA');

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "archetype" "Archetype" NOT NULL DEFAULT 'HIGH_RISE_TOWER',
ADD COLUMN     "levels" JSONB NOT NULL DEFAULT '[]';
