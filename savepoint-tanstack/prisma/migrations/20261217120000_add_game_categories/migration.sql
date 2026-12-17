
-- AlterTable
ALTER TABLE "Game" ADD COLUMN     "categoriesFetchedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Theme" (
    "id" TEXT NOT NULL,
    "igdbId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Theme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameTheme" (
    "gameId" TEXT NOT NULL,
    "themeId" TEXT NOT NULL,

    CONSTRAINT "GameTheme_pkey" PRIMARY KEY ("gameId","themeId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Theme_igdbId_key" ON "Theme"("igdbId");

-- CreateIndex
CREATE UNIQUE INDEX "Theme_name_key" ON "Theme"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Theme_slug_key" ON "Theme"("slug");

-- CreateIndex
CREATE INDEX "GameTheme_themeId_idx" ON "GameTheme"("themeId");

-- AddForeignKey
ALTER TABLE "GameTheme" ADD CONSTRAINT "GameTheme_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameTheme" ADD CONSTRAINT "GameTheme_themeId_fkey" FOREIGN KEY ("themeId") REFERENCES "Theme"("id") ON DELETE CASCADE ON UPDATE CASCADE;

