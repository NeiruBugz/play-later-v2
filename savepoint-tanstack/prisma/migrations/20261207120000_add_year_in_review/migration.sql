-- CreateEnum
CREATE TYPE "YearReviewStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "YearReviewCloseSource" AS ENUM ('SCHEDULED', 'READ');

-- AlterTable
ALTER TABLE "ImportJob" ADD COLUMN     "achievementsReadable" BOOLEAN,
ADD COLUMN     "playHistoryRecordedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "user" ADD COLUMN     "generatedHandle" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
ADD COLUMN     "timeZone" TEXT;

-- CreateTable
CREATE TABLE "YearReview" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "status" "YearReviewStatus" NOT NULL DEFAULT 'OPEN',
    "timeZone" TEXT NOT NULL,
    "content" JSONB,
    "firstOpenedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "closeSource" "YearReviewCloseSource",
    "gotyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "YearReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SteamPlaytimeDelta" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "storefrontGameId" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SteamPlaytimeDelta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SteamLastPlayed" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "storefrontGameId" TEXT NOT NULL,
    "playedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SteamLastPlayed_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SteamAchievementUnlock" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "storefrontGameId" TEXT NOT NULL,
    "apiName" TEXT NOT NULL,
    "unlockedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SteamAchievementUnlock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SteamAchievementProbe" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "storefrontGameId" TEXT NOT NULL,
    "hasStats" BOOLEAN NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SteamAchievementProbe_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "YearReview_userId_year_key" ON "YearReview"("userId", "year");

-- CreateIndex
CREATE INDEX "SteamPlaytimeDelta_userId_recordedAt_idx" ON "SteamPlaytimeDelta"("userId", "recordedAt");

-- CreateIndex
CREATE INDEX "SteamLastPlayed_userId_playedAt_idx" ON "SteamLastPlayed"("userId", "playedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SteamLastPlayed_userId_storefrontGameId_playedAt_key" ON "SteamLastPlayed"("userId", "storefrontGameId", "playedAt");

-- CreateIndex
CREATE INDEX "SteamAchievementUnlock_userId_unlockedAt_idx" ON "SteamAchievementUnlock"("userId", "unlockedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SteamAchievementUnlock_userId_storefrontGameId_apiName_key" ON "SteamAchievementUnlock"("userId", "storefrontGameId", "apiName");

-- CreateIndex
CREATE UNIQUE INDEX "SteamAchievementProbe_userId_storefrontGameId_key" ON "SteamAchievementProbe"("userId", "storefrontGameId");

-- CreateIndex
CREATE UNIQUE INDEX "user_generatedHandle_key" ON "user"("generatedHandle");

-- AddForeignKey
ALTER TABLE "YearReview" ADD CONSTRAINT "YearReview_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SteamPlaytimeDelta" ADD CONSTRAINT "SteamPlaytimeDelta_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SteamLastPlayed" ADD CONSTRAINT "SteamLastPlayed_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SteamAchievementUnlock" ADD CONSTRAINT "SteamAchievementUnlock_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SteamAchievementProbe" ADD CONSTRAINT "SteamAchievementProbe_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- A recap holds its frozen content, and its closing time, exactly when it is
-- CLOSED. Prisma cannot express CHECKs; these are unmanaged by schema.prisma
-- (see FOOT-GUNS.md).
ALTER TABLE "YearReview" ADD CONSTRAINT "YearReview_closed_iff_closed_at_check"
CHECK (("status" = 'CLOSED') = ("closedAt" IS NOT NULL));

ALTER TABLE "YearReview" ADD CONSTRAINT "YearReview_closed_iff_content_check"
CHECK (("status" = 'CLOSED') = ("content" IS NOT NULL));

-- Stored content is a versioned object so readers can pick the right parser.
ALTER TABLE "YearReview" ADD CONSTRAINT "YearReview_content_shape_check"
CHECK ("content" IS NULL OR (jsonb_typeof("content") = 'object' AND "content" ? 'v'));

-- A playtime delta records an increase, never zero or a decrease.
ALTER TABLE "SteamPlaytimeDelta" ADD CONSTRAINT "SteamPlaytimeDelta_minutes_positive_check"
CHECK ("minutes" > 0);
