import {
  createGame,
  createLibraryItem,
  createUser,
} from "../../factories/index.ts";
import type { IsolatedDatabase } from "../../setup/isolated-db.ts";

type Db = IsolatedDatabase["prisma"];

let categorySequence = 0;

export async function seedGenre(db: Db, name: string) {
  categorySequence += 1;
  return db.genre.upsert({
    where: { name },
    update: {},
    create: { igdbId: 1000 + categorySequence, name, slug: name.toLowerCase() },
  });
}

export async function seedTheme(db: Db, name: string) {
  categorySequence += 1;
  return db.theme.upsert({
    where: { name },
    update: {},
    create: { igdbId: 2000 + categorySequence, name, slug: name.toLowerCase() },
  });
}

export const seedPerson = (db: Db) => createUser(db);

export type SeedGameOptions = {
  userId: string;
  genreIds?: string[];
  themeIds?: string[];
  categoriesFetched?: boolean;
  releaseDate?: Date | null;
  releaseDatePrecision?: "DAY" | "MONTH" | "QUARTER" | "YEAR" | "TBA" | null;
  libraryItem?: Partial<Parameters<typeof createLibraryItem>[1]>;
  title?: string;
  timeToCreditsSeconds?: number | null;
};

const LONG_AGO = new Date("2020-01-01T00:00:00Z");

export async function seedLibraryGame(db: Db, options: SeedGameOptions) {
  const {
    userId,
    genreIds = [],
    themeIds = [],
    categoriesFetched = true,
    releaseDate = LONG_AGO,
    releaseDatePrecision = "DAY",
    libraryItem = {},
    title,
    timeToCreditsSeconds = null,
  } = options;
  const game = await createGame(db, {
    ...(title ? { title } : {}),
    releaseDate,
    releaseDatePrecision,
    timeToCreditsSeconds,
    categoriesFetchedAt: categoriesFetched ? new Date() : null,
    genres: { create: genreIds.map((genreId) => ({ genreId })) },
    themes: { create: themeIds.map((themeId) => ({ themeId })) },
  });
  const item = await createLibraryItem(db, {
    userId,
    gameId: game.id,
    ...libraryItem,
  });
  return { game, item };
}

export async function seedLikedGenre(
  db: Db,
  userId: string,
  genreId: string,
  ratings: number[]
) {
  for (const rating of ratings) {
    await seedLibraryGame(db, {
      userId,
      genreIds: [genreId],
      libraryItem: { status: "DONE", rating },
    });
  }
}

export async function seedTasteUser(db: Db, genreName = "Horror") {
  const user = await seedPerson(db);
  const genre = await seedGenre(db, genreName);
  await seedLikedGenre(db, user.id, genre.id, [9, 9, 9]);
  return { userId: user.id, genre };
}

export function snoozeUntil(
  db: Db,
  libraryItemId: number,
  hiddenUntil: string
) {
  return db.$executeRaw`
    INSERT INTO "SuggestionSnooze" ("libraryItemId", "hiddenUntil")
    VALUES (${libraryItemId}, ${hiddenUntil}::date)
    ON CONFLICT ("libraryItemId") DO UPDATE SET "hiddenUntil" = EXCLUDED."hiddenUntil"`;
}

export function unsnooze(db: Db, libraryItemId: number) {
  return db.suggestionSnooze.delete({ where: { libraryItemId } });
}

export async function readDayMarker(db: Db, userId: string) {
  const rows = await db.$queryRaw<
    Array<{ day: string; sectionShown: boolean }>
  >`
    SELECT day::text AS day, "sectionShown" FROM "SuggestionDay" WHERE "userId" = ${userId}`;
  return rows[0] ?? null;
}

export async function readPickRows(db: Db, userId: string) {
  return db.$queryRaw<
    Array<{ libraryItemId: number; kind: string; lastShownDay: string }>
  >`
    SELECT p."libraryItemId", p.kind::text AS kind, p."lastShownDay"::text AS "lastShownDay"
    FROM "SuggestionPick" p JOIN "LibraryItem" li ON li.id = p."libraryItemId"
    WHERE li."userId" = ${userId}
    ORDER BY p."shownAt", p."libraryItemId"`;
}

export async function readShownKinds(db: Db, userId: string) {
  const rows = await db.$queryRaw<Array<{ shownKinds: string[] }>>`
    SELECT "shownKinds"::text[] AS "shownKinds" FROM "SuggestionDay" WHERE "userId" = ${userId}`;
  return rows[0]?.shownKinds ?? null;
}
