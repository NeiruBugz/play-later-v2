import {
  backfillGameEnrichment,
  countGamesWithCoverTint,
} from "@/entities/game/api/backfill-game-enrichment.server";
import { prisma } from "@/shared/lib/db.server";

try {
  const {
    totalGames,
    gamesWithCreditsTime,
    gamesWithCategoriesChecked,
    gamesWithAnyCategory,
  } = await backfillGameEnrichment();
  const gamesWithCoverTint = await countGamesWithCoverTint();
  console.log(
    `${gamesWithCreditsTime} of ${totalGames} games have a credits time, ${gamesWithCoverTint} have a cover tint`
  );
  console.log(
    `${gamesWithCategoriesChecked} of ${totalGames} games have their genres and themes checked, ${gamesWithAnyCategory} of those have at least one`
  );
} finally {
  await prisma.$disconnect();
}
