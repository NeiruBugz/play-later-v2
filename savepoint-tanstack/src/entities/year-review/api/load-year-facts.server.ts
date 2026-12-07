import { prisma } from "@/shared/lib/db.server";
import { orderContinueGames } from "@/shared/lib/order-continue-games";
import { parseTimeZone } from "@/shared/lib/time-zone";

import type { Prisma } from "../../../../shared/lib/prisma/client.ts";
import type {
  ContinueFact,
  ContinueFacts,
  DoneFact,
  GameFact,
  NoteFact,
  PlayFact,
  YearFacts,
} from "../model/year-facts.type";

type YearFactsDb = Pick<Prisma.TransactionClient, "$queryRaw">;

type LoadYearFactsInput = {
  userId: string;
  year: number;
  timeZone: string;
};

export async function loadYearFacts(
  { userId, year, timeZone }: LoadYearFactsInput,
  db: YearFactsDb = prisma
): Promise<YearFacts> {
  const zone = parseTimeZone(timeZone);
  const [plays, doneItems, notes, continueFacts] = await Promise.all([
    loadPlays(db, userId, year, zone),
    loadDoneItems(db, userId, year, zone),
    loadNotes(db, userId, year, zone),
    loadContinue(db, userId),
  ]);
  const games = await loadGames(
    db,
    collectGameIds(plays, doneItems, notes, continueFacts)
  );
  return { plays, doneItems, notes, continue: continueFacts, games };
}

function collectGameIds(
  plays: PlayFact[],
  doneItems: DoneFact[],
  notes: NoteFact[],
  { playing, upNext }: ContinueFacts
): string[] {
  const ids = new Set<string>();
  for (const { gameId } of [
    ...plays,
    ...doneItems,
    ...notes,
    ...playing,
    ...upNext,
  ]) {
    if (gameId !== null) ids.add(gameId);
  }
  return [...ids];
}

type PlayingRow = ContinueFact & {
  title: string;
  lastSessionAt: Date | null;
  becamePlayingAt: Date | null;
};

async function loadContinue(
  db: YearFactsDb,
  userId: string
): Promise<ContinueFacts> {
  const [playingRows, upNext] = await Promise.all([
    db.$queryRaw<PlayingRow[]>`
      SELECT
        li."id"::text AS "libraryItemId",
        li."gameId" AS "gameId",
        g."title" AS "title",
        li."statusChangedAt" AS "becamePlayingAt",
        (
          SELECT MAX(j."createdAt")
          FROM "JournalEntry" j
          WHERE j."userId" = li."userId"
            AND j."gameId" = li."gameId"
            AND j."playedMinutes" > 0
        ) AS "lastSessionAt"
      FROM "LibraryItem" li
      JOIN "Game" g ON g."id" = li."gameId"
      WHERE li."userId" = ${userId}
        AND li."status" = 'PLAYING'
    `,
    db.$queryRaw<ContinueFact[]>`
      SELECT
        li."id"::text AS "libraryItemId",
        li."gameId" AS "gameId"
      FROM "LibraryItem" li
      WHERE li."userId" = ${userId}
        AND li."upNextPosition" IS NOT NULL
      ORDER BY li."upNextPosition"
    `,
  ]);
  const playing = orderContinueGames(
    playingRows.map((row) => ({ ...row, game: { title: row.title } }))
  ).map(({ libraryItemId, gameId }) => ({ libraryItemId, gameId }));
  return { playing, upNext };
}

type GameRow = {
  id: string;
  title: string;
  slug: string;
  coverImage: string | null;
  coverHue: number | null;
  coverChroma: number | null;
};

async function loadGames(
  db: YearFactsDb,
  gameIds: string[]
): Promise<Record<string, GameFact>> {
  if (gameIds.length === 0) return {};
  const rows = await db.$queryRaw<GameRow[]>`
    SELECT
      g."id" AS "id",
      g."title" AS "title",
      g."slug" AS "slug",
      g."coverImage" AS "coverImage",
      g."coverHue" AS "coverHue",
      g."coverChroma" AS "coverChroma"
    FROM "Game" g
    WHERE g."id" = ANY(${gameIds}::text[])
  `;
  return Object.fromEntries(
    rows.map((row) => [
      row.id,
      {
        title: row.title,
        slug: row.slug,
        coverImageId: row.coverImage,
        tint:
          row.coverHue !== null && row.coverChroma !== null
            ? { hue: row.coverHue, chroma: row.coverChroma }
            : null,
      },
    ])
  );
}

function loadPlays(
  db: YearFactsDb,
  userId: string,
  year: number,
  zone: string
): Promise<PlayFact[]> {
  return db.$queryRaw<PlayFact[]>`
    WITH bounds AS (
      SELECT
        make_timestamptz(${year}::int, 1, 1, 0, 0, 0, ${zone}::text) AT TIME ZONE 'UTC' AS year_start,
        make_timestamptz(${year}::int + 1, 1, 1, 0, 0, 0, ${zone}::text) AT TIME ZONE 'UTC' AS year_end
    )
    SELECT
      li."id"::text AS "libraryItemId",
      li."gameId" AS "gameId",
      (p."startedAt" >= bounds.year_start) AS "startedInYear",
      CASE
        WHEN p."startedAt" >= bounds.year_start
        THEN EXTRACT(MONTH FROM (p."startedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zone}::text)::int
      END AS "startedLocalMonth",
      CASE
        WHEN p."startedAt" >= bounds.year_start
        THEN to_char((p."startedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zone}::text, 'YYYY-MM-DD')
      END AS "startedLocalDay",
      (p."startedAt" < bounds.year_start) AS "carriedOver"
    FROM "Playthrough" p
    JOIN "LibraryItem" li ON li."id" = p."libraryItemId"
    CROSS JOIN bounds
    WHERE li."userId" = ${userId}
      AND p."startedAt" < bounds.year_end
      AND (p."finishedAt" IS NULL OR p."finishedAt" >= bounds.year_start)
    ORDER BY p."startedAt", p."id"
  `;
}

function loadDoneItems(
  db: YearFactsDb,
  userId: string,
  year: number,
  zone: string
): Promise<DoneFact[]> {
  return db.$queryRaw<DoneFact[]>`
    WITH bounds AS (
      SELECT
        make_timestamptz(${year}::int, 1, 1, 0, 0, 0, ${zone}::text) AT TIME ZONE 'UTC' AS year_start,
        make_timestamptz(${year}::int + 1, 1, 1, 0, 0, 0, ${zone}::text) AT TIME ZONE 'UTC' AS year_end
    )
    SELECT
      li."id"::text AS "libraryItemId",
      li."gameId" AS "gameId",
      EXTRACT(MONTH FROM (li."statusChangedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zone}::text)::int AS "localMonth",
      to_char((li."statusChangedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zone}::text, 'YYYY-MM-DD') AS "localDay",
      li."doneOutcome"::text AS "ending"
    FROM "LibraryItem" li
    CROSS JOIN bounds
    WHERE li."userId" = ${userId}
      AND li."status" = 'DONE'
      AND li."statusChangedAt" >= bounds.year_start
      AND li."statusChangedAt" < bounds.year_end
    ORDER BY li."statusChangedAt", li."id"
  `;
}

function loadNotes(
  db: YearFactsDb,
  userId: string,
  year: number,
  zone: string
): Promise<NoteFact[]> {
  return db.$queryRaw<NoteFact[]>`
    WITH bounds AS (
      SELECT
        make_timestamptz(${year}::int, 1, 1, 0, 0, 0, ${zone}::text) AT TIME ZONE 'UTC' AS year_start,
        make_timestamptz(${year}::int + 1, 1, 1, 0, 0, 0, ${zone}::text) AT TIME ZONE 'UTC' AS year_end
    )
    SELECT
      j."id" AS "id",
      j."gameId" AS "gameId",
      EXTRACT(MONTH FROM (j."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zone}::text)::int AS "localMonth",
      to_char((j."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zone}::text, 'YYYY-MM-DD') AS "localDay",
      j."playedMinutes" AS "playedMinutes",
      j."prompt"::text AS "prompt",
      j."content" AS "text"
    FROM "JournalEntry" j
    CROSS JOIN bounds
    WHERE j."userId" = ${userId}
      AND j."createdAt" >= bounds.year_start
      AND j."createdAt" < bounds.year_end
    ORDER BY j."createdAt", j."id"
  `;
}
