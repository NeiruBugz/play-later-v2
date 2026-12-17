import { vi } from "vitest";

import { deleteLibraryItem } from "@/entities/library-item/api/delete-library-item.server";
import { updateLibraryItem } from "@/entities/library-item/api/update-library-item.server";
import type { HomeSuggestion } from "@/entities/suggestion";
import { updateProfileWorker } from "@/features/edit-profile/api/update-profile.worker";
import { followUserWorker } from "@/features/follow-user/api/follow-user.worker";
import { getHomeSuggestionsWorker } from "@/features/home-suggestions/api/get-home-suggestions-fn.worker";
import { hideSuggestionWorker } from "@/features/home-suggestions/api/hide-suggestion-fn.worker";
import { unhideSuggestionWorker } from "@/features/home-suggestions/api/unhide-suggestion-fn.worker";
import { setOwnershipWorker } from "@/features/manage-library-entry/api/set-ownership-fn.worker";
import { setStatusWorker } from "@/features/manage-library-entry/api/set-status-fn.worker";
import { undoStatusWorker } from "@/features/manage-library-entry/api/undo-status-fn.worker";
import { setEveningLengthWorker } from "@/features/set-evening-length/api/set-evening-length.worker";
import { unfollowUserWorker } from "@/features/unfollow-user/api/unfollow-user.worker";
import { addToUpNextWorker } from "@/features/up-next/api/add-to-up-next-fn.worker";

import {
  createGame,
  createLibraryItem,
  createUser,
} from "../../factories/index.ts";
import type { IsolatedDatabase } from "../../setup/isolated-db.ts";

export const SPEC_TAG = "@spec: 032-suggestions-from-owned-backlog";

type Db = IsolatedDatabase["prisma"];

const MILLISECONDS_PER_DAY = 86_400_000;

export const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00.000Z`) + days * MILLISECONDS_PER_DAY)
    .toISOString()
    .slice(0, 10);

/**
 * The calendar the whole scenario lives in. Faking only `Date` moves "now" for
 * the real workers: `parseDeviceDay` accepts the device day because it is
 * within a day of the faked server day, and status changes are stamped with
 * the faked moment, so "started 10 days ago" is a real action taken 10 days
 * ago rather than a back-dated row. Timers stay real, so the pg driver is
 * unaffected.
 */
export const clock = {
  freeze: () => vi.useFakeTimers({ toFake: ["Date"] }),
  release: () => vi.useRealTimers(),
  at: (day: string, hour = 12) =>
    vi.setSystemTime(
      new Date(`${day}T${String(hour).padStart(2, "0")}:00:00.000Z`)
    ),
  today: () => new Date().toISOString().slice(0, 10),
};

export const TODAY = "2026-12-15";
export const tomorrow = addDays(TODAY, 1);

const LONG_AGO = new Date("2020-01-01T00:00:00.000Z");

export type Release = {
  releaseDate: Date | null;
  releaseDatePrecision: "DAY" | "MONTH" | "QUARTER" | "YEAR" | "TBA" | null;
};

export const releasedLongAgo: Release = {
  releaseDate: LONG_AGO,
  releaseDatePrecision: "DAY",
};

export const releasingOn = (day: string): Release => ({
  releaseDate: new Date(`${day}T00:00:00.000Z`),
  releaseDatePrecision: "DAY",
});

export const releasingInYear = (year: number): Release => ({
  releaseDate: new Date(`${year}-01-01T00:00:00.000Z`),
  releaseDatePrecision: "YEAR",
});

const CATALOGUE_IDS = {
  genre: { Platform: 8, Adventure: 31, "Role-playing (RPG)": 12 },
  theme: { Horror: 19, "Open world": 38, Fantasy: 17 },
} as const;

type GenreName = keyof typeof CATALOGUE_IDS.genre;
type ThemeName = keyof typeof CATALOGUE_IDS.theme;

async function ensureGenre(db: Db, name: GenreName) {
  return db.genre.upsert({
    where: { name },
    update: {},
    create: {
      igdbId: CATALOGUE_IDS.genre[name],
      name,
      slug: name.toLowerCase(),
    },
  });
}

async function ensureTheme(db: Db, name: ThemeName) {
  return db.theme.upsert({
    where: { name },
    update: {},
    create: {
      igdbId: CATALOGUE_IDS.theme[name],
      name,
      slug: name.toLowerCase(),
    },
  });
}

export type GameSpec = {
  title: string;
  genres?: GenreName[];
  themes?: ThemeName[];
  categoriesKnown?: boolean;
  hoursToCredits?: number | null;
  release?: Release;
};

export async function createCatalogueGame(
  db: Db,
  {
    title,
    genres = [],
    themes = [],
    categoriesKnown = true,
    hoursToCredits = null,
    release = releasedLongAgo,
  }: GameSpec
) {
  const genreRows = await Promise.all(
    genres.map((name) => ensureGenre(db, name))
  );
  const themeRows = await Promise.all(
    themes.map((name) => ensureTheme(db, name))
  );
  return createGame(db, {
    title,
    slug: title.toLowerCase().replaceAll(" ", "-"),
    ...release,
    timeToCreditsSeconds:
      hoursToCredits === null ? null : Math.round(hoursToCredits * 3600),
    categoriesFetchedAt: categoriesKnown ? LONG_AGO : null,
    genres: { create: genreRows.map(({ id }) => ({ genreId: id })) },
    themes: { create: themeRows.map(({ id }) => ({ themeId: id })) },
  });
}

export type Status = "WANT" | "PLAYING" | "DONE";

export type LibraryEntrySpec = {
  status?: Status;
  stars?: number;
  isOwned?: boolean;
};

let addedSequence = 0;

/**
 * Library items are added one minute apart, in the order they are created, so
 * "oldest added first" is the creation order whatever the faked clock says.
 */
function nextAddedAt(): Date {
  addedSequence += 1;
  return new Date(
    Date.parse("2025-01-01T00:00:00.000Z") + addedSequence * 60_000
  );
}

export const storedRating = (stars: number): number => Math.round(stars * 2);

export async function addToLibrary(
  db: Db,
  userId: string,
  gameId: string,
  { status = "WANT", stars, isOwned = true }: LibraryEntrySpec = {}
) {
  return createLibraryItem(db, {
    userId,
    gameId,
    status,
    isOwned,
    rating: stars === undefined ? null : storedRating(stars),
    createdAt: nextAddedAt(),
  });
}

export type LibraryGameSpec = GameSpec & LibraryEntrySpec;

export async function createLibraryGame(
  db: Db,
  userId: string,
  spec: LibraryGameSpec
) {
  const game = await createCatalogueGame(db, spec);
  const item = await addToLibrary(db, userId, game.id, spec);
  return { game, item };
}

export function createPerson(
  db: Db,
  overrides: Parameters<typeof createUser>[1] = {}
) {
  return createUser(db, { eveningMinutes: 105, ...overrides });
}

export function createPublicPerson(db: Db, name: string) {
  return createPerson(db, { name, isPublicProfile: true });
}

/** Rates `titles.length` Done games in the catalogue category, one per rating. */
export async function rateGames(
  db: Db,
  userId: string,
  category: { themes: ThemeName[] } | { genres: GenreName[] },
  ratings: number[]
) {
  const label =
    "themes" in category
      ? category.themes.join("+")
      : category.genres.join("+");
  const rated = [];
  for (const [index, stars] of ratings.entries()) {
    rated.push(
      await createLibraryGame(db, userId, {
        title: `Rated ${label} ${index + 1} of ${userId}`,
        ...category,
        status: "DONE",
        stars,
      })
    );
  }
  return rated;
}

export const horror = { themes: ["Horror"] as ThemeName[] };
export const platform = { genres: ["Platform"] as GenreName[] };

export async function wipeAllTables(db: IsolatedDatabase): Promise<void> {
  await db.prisma.suggestionDay.deleteMany();
  await db.prisma.importedGame.deleteMany();
  await db.prisma.importJob.deleteMany();
  await db.prisma.journalEntry.deleteMany();
  await db.prisma.playthrough.deleteMany();
  await db.prisma.libraryItem.deleteMany();
  await db.prisma.game.deleteMany();
  await db.prisma.genre.deleteMany();
  await db.prisma.theme.deleteMany();
  await db.prisma.user.deleteMany();
}

export const visit = async (
  userId: string,
  day: string,
  hour = 12
): Promise<HomeSuggestion[]> => {
  clock.at(day, hour);
  const { suggestions } = await getHomeSuggestionsWorker(userId, {
    today: day,
  });
  return suggestions;
};

export const titlesOf = (suggestions: HomeSuggestion[]): string[] =>
  suggestions.map(({ game }) => game.title);

export const kindsOf = (suggestions: HomeSuggestion[]) =>
  suggestions.map(({ kind }) => kind);

export const tasteTitle = (suggestions: HomeSuggestion[]) =>
  suggestions.find(({ kind }) => kind === "TASTE")?.game.title;

export const followedTitle = (suggestions: HomeSuggestion[]) =>
  suggestions.find(({ kind }) => kind === "FOLLOWED")?.game.title;

export const shortTitle = (suggestions: HomeSuggestion[]) =>
  suggestions.find(({ kind }) => kind === "SHORT")?.game.title;

export const actions = {
  startPlaying: (userId: string, itemId: number) =>
    setStatusWorker(userId, { id: itemId, to: "PLAYING" }),
  markDone: (
    userId: string,
    itemId: number,
    doneOutcome?: "FINISHED" | "LET_GO"
  ) => setStatusWorker(userId, { id: itemId, to: "DONE", doneOutcome }),
  moveBackToWant: (userId: string, itemId: number) =>
    setStatusWorker(userId, { id: itemId, to: "WANT" }),
  undoStatusChange: (
    userId: string,
    itemId: number,
    undo: Awaited<ReturnType<typeof setStatusWorker>>["undo"]
  ) => undoStatusWorker(userId, { id: itemId, undo }),
  putInUpNext: (userId: string, itemId: number) =>
    addToUpNextWorker(userId, { id: itemId }),
  markNotOwned: (userId: string, itemId: number) =>
    setOwnershipWorker(userId, { id: itemId, isOwned: false }),
  rate: (userId: string, itemId: number, stars: number) =>
    updateLibraryItem(userId, itemId, { rating: storedRating(stars) }),
  removeFromLibrary: (userId: string, itemId: number) =>
    deleteLibraryItem(userId, itemId),
  follow: (userId: string, targetUserId: string) =>
    followUserWorker(userId, { targetUserId }),
  unfollow: (userId: string, targetUserId: string) =>
    unfollowUserWorker(userId, { targetUserId }),
  makeProfilePrivate: (userId: string) =>
    updateProfileWorker(userId, { isPublicProfile: false }),
  setEveningMinutes: (userId: string, eveningMinutes: number) =>
    setEveningLengthWorker(userId, { eveningMinutes }),
  hideSuggestion: (userId: string, itemId: number) =>
    hideSuggestionWorker(userId, {
      libraryItemId: itemId,
      today: clock.today(),
    }),
  unhideSuggestion: (userId: string, itemId: number) =>
    unhideSuggestionWorker(userId, { libraryItemId: itemId }),
};

/**
 * `followee` plays or finishes `gameId` on `day`: a real status change taken
 * that day. A followee's library entry is added long before it.
 */
export async function followeeMovesGame(
  db: Db,
  followee: { id: string },
  gameId: string,
  day: string,
  to: "PLAYING" | "DONE",
  doneOutcome?: "FINISHED" | "LET_GO"
) {
  const entry = await addToLibrary(db, followee.id, gameId, { stars: 5 });
  clock.at(day);
  if (to === "PLAYING") await actions.startPlaying(followee.id, entry.id);
  else await actions.markDone(followee.id, entry.id, doneOutcome);
  return entry;
}
