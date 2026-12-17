
-- CreateEnum
CREATE TYPE "SuggestionKind" AS ENUM ('TASTE', 'FOLLOWED', 'SHORT');

-- CreateTable
CREATE TABLE "SuggestionPick" (
    "libraryItemId" INTEGER NOT NULL,
    "kind" "SuggestionKind" NOT NULL,
    "lastShownDay" DATE NOT NULL,
    "shownAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SuggestionPick_pkey" PRIMARY KEY ("libraryItemId","kind")
);

-- CreateTable
CREATE TABLE "SuggestionDay" (
    "userId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "sectionShown" BOOLEAN NOT NULL,

    CONSTRAINT "SuggestionDay_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "SuggestionSnooze" (
    "libraryItemId" INTEGER NOT NULL,
    "hiddenUntil" DATE NOT NULL,

    CONSTRAINT "SuggestionSnooze_pkey" PRIMARY KEY ("libraryItemId")
);

-- AddForeignKey
ALTER TABLE "SuggestionPick" ADD CONSTRAINT "SuggestionPick_libraryItemId_fkey" FOREIGN KEY ("libraryItemId") REFERENCES "LibraryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SuggestionDay" ADD CONSTRAINT "SuggestionDay_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SuggestionSnooze" ADD CONSTRAINT "SuggestionSnooze_libraryItemId_fkey" FOREIGN KEY ("libraryItemId") REFERENCES "LibraryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

