import type { Prisma, PrismaClient } from "../db.js";
import type { GetLibraryFilters, GetLibraryResult } from "./types.js";

export async function getLibrary(
  db: PrismaClient,
  userId: string,
  filters: GetLibraryFilters,
): Promise<GetLibraryResult> {
  const {
    status,
    upNext,
    platform,
    notOwnedOnly,
    minRating,
    unratedOnly,
    sortBy,
    sortOrder = "desc",
  } = filters;

  const where: Prisma.LibraryItemWhereInput = {
    userId,
    ...(upNext ? { upNextPosition: { not: null } } : status && { status }),
    ...(platform && { platform }),
    ...(notOwnedOnly && status === "WANT" && !upNext && { isOwned: false }),
    ...(unratedOnly
      ? { rating: null }
      : minRating !== undefined && { rating: { gte: minRating } }),
  };

  const orderBy: Prisma.LibraryItemOrderByWithRelationInput = upNext
    ? { upNextPosition: "asc" }
    : sortBy === "title"
      ? { game: { title: sortOrder } }
      : sortBy === "createdAt"
        ? { createdAt: sortOrder }
        : { updatedAt: sortOrder };

  const items = await db.libraryItem.findMany({
    where,
    orderBy,
    include: {
      game: {
        select: {
          id: true,
          igdbId: true,
          title: true,
          slug: true,
          coverImage: true,
          releaseDate: true,
          releaseDatePrecision: true,
          releaseDateMovedFrom: true,
          releaseDateMovedAt: true,
          timeToCreditsSeconds: true,
          coverHue: true,
          coverChroma: true,
        },
      },
    },
  });

  return { items, total: items.length };
}
