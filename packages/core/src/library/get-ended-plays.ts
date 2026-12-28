import type { PrismaClient } from "../db.js";

export type EndedPlay = {
  id: string;
  startedAt: Date | null;
  finishedAt: Date;
};

export async function getEndedPlays(
  db: PrismaClient,
  userId: string,
  gameId: string,
): Promise<EndedPlay[]> {
  const plays = await db.playthrough.findMany({
    where: {
      finishedAt: { not: null },
      libraryItem: { userId, gameId },
    },
    select: { id: true, startedAt: true, finishedAt: true },
    orderBy: [
      { finishedAt: "desc" },
      { startedAt: { sort: "desc", nulls: "last" } },
    ],
  });
  return plays.map((play) => ({
    id: play.id,
    startedAt: play.startedAt,
    finishedAt: play.finishedAt as Date,
  }));
}
