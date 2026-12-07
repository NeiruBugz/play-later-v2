import type {
  Game,
  ImportedGame,
  ImportJob,
  JournalEntry,
  LibraryItem,
  Playthrough,
  Prisma,
  PrismaClient,
  SteamAchievementUnlock,
  SteamLastPlayed,
  SteamPlaytimeDelta,
  user as User,
  YearReview,
} from "../../shared/lib/prisma/client.ts";
import { nextSequence } from "./sequence.ts";

export type FactoryDb = Pick<
  PrismaClient,
  | "user"
  | "game"
  | "libraryItem"
  | "playthrough"
  | "journalEntry"
  | "importedGame"
  | "importJob"
  | "yearReview"
  | "steamPlaytimeDelta"
  | "steamLastPlayed"
  | "steamAchievementUnlock"
>;

export async function createUser(
  db: FactoryDb,
  overrides: Partial<Prisma.userUncheckedCreateInput> = {}
): Promise<User> {
  const n = nextSequence();
  return db.user.create({
    data: {
      id: `factory-user-${n}`,
      email: `factory-user-${n}@example.com`,
      name: `Factory User ${n}`,
      emailVerified: true,
      username: `factoryuser${n}`,
      usernameNormalized: `factoryuser${n}`,
      isPublicProfile: false,
      ...overrides,
    },
  });
}

export async function createGame(
  db: FactoryDb,
  overrides: Partial<Prisma.GameUncheckedCreateInput> = {}
): Promise<Game> {
  const n = nextSequence();
  return db.game.create({
    data: {
      igdbId: 100_000 + n,
      title: `Factory Game ${n}`,
      slug: `factory-game-${n}`,
      ...overrides,
    },
  });
}

type CreateLibraryItemOverrides = Omit<
  Prisma.LibraryItemUncheckedCreateInput,
  "userId" | "gameId"
> & {
  userId: string;
  gameId: string;
  withOpenPlay?: boolean;
};

export async function createLibraryItem(
  db: FactoryDb,
  overrides: CreateLibraryItemOverrides
): Promise<LibraryItem> {
  const { withOpenPlay = true, ...data } = overrides;
  const item = await db.libraryItem.create({
    data: { status: "WANT", isOwned: true, ...data },
  });
  if (item.status === "PLAYING" && withOpenPlay) {
    await createPlay(db, { libraryItemId: item.id });
  }
  return item;
}

export async function createPlay(
  db: FactoryDb,
  overrides: Partial<Prisma.PlaythroughUncheckedCreateInput> & {
    libraryItemId: number;
  }
): Promise<Playthrough> {
  const { libraryItemId } = overrides;
  const existing = await db.playthrough.count({ where: { libraryItemId } });
  const ended = overrides.finishedAt != null;
  return db.playthrough.create({
    data: {
      ordinal: existing + 1,
      kind: existing === 0 ? "FIRST" : "REPLAY",
      status: ended ? "FINISHED" : "PLAYING",
      startedAt: new Date("2025-01-01T00:00:00.000Z"),
      ...overrides,
    },
  });
}

export async function createNote(
  db: FactoryDb,
  overrides: Partial<Prisma.JournalEntryUncheckedCreateInput> & {
    userId: string;
  }
): Promise<JournalEntry> {
  const n = nextSequence();
  return db.journalEntry.create({
    data: { content: `Factory note ${n}`, ...overrides },
  });
}

export async function createImportedGame(
  db: FactoryDb,
  overrides: Partial<Prisma.ImportedGameUncheckedCreateInput> & {
    userId: string;
  }
): Promise<ImportedGame> {
  const n = nextSequence();
  return db.importedGame.create({
    data: {
      name: `Factory Imported Game ${n}`,
      storefront: "STEAM",
      storefrontGameId: `${500_000 + n}`,
      ...overrides,
    },
  });
}

export async function createImportJob(
  db: FactoryDb,
  overrides: Partial<Prisma.ImportJobUncheckedCreateInput> & {
    userId: string;
  }
): Promise<ImportJob> {
  const n = nextSequence();
  const terminal =
    overrides.status === "FINISHED" || overrides.status === "FAILED";
  return db.importJob.create({
    data: {
      storefront: "STEAM",
      storefrontAccountId: `factory-steam-account-${n}`,
      ...(terminal ? { finishedAt: new Date() } : {}),
      ...overrides,
    },
  });
}

export async function createYearReview(
  db: FactoryDb,
  overrides: Partial<Prisma.YearReviewUncheckedCreateInput> & {
    userId: string;
  }
): Promise<YearReview> {
  const closed = overrides.status === "CLOSED";
  const year = overrides.year ?? 2026;
  return db.yearReview.create({
    data: {
      year,
      timeZone: "UTC",
      ...(closed
        ? { closedAt: new Date(`${year + 1}-01-01T14:00:00.000Z`) }
        : {}),
      ...(closed ? { content: { v: 1, year } } : {}),
      ...overrides,
    },
  });
}

export async function createSteamPlaytimeDelta(
  db: FactoryDb,
  overrides: Partial<Prisma.SteamPlaytimeDeltaUncheckedCreateInput> & {
    userId: string;
  }
): Promise<SteamPlaytimeDelta> {
  const n = nextSequence();
  return db.steamPlaytimeDelta.create({
    data: { storefrontGameId: `${500_000 + n}`, minutes: 60, ...overrides },
  });
}

export async function createSteamLastPlayed(
  db: FactoryDb,
  overrides: Partial<Prisma.SteamLastPlayedUncheckedCreateInput> & {
    userId: string;
  }
): Promise<SteamLastPlayed> {
  const n = nextSequence();
  return db.steamLastPlayed.create({
    data: {
      storefrontGameId: `${500_000 + n}`,
      playedAt: new Date("2026-06-10T12:00:00.000Z"),
      ...overrides,
    },
  });
}

export async function createSteamAchievementUnlock(
  db: FactoryDb,
  overrides: Partial<Prisma.SteamAchievementUnlockUncheckedCreateInput> & {
    userId: string;
  }
): Promise<SteamAchievementUnlock> {
  const n = nextSequence();
  return db.steamAchievementUnlock.create({
    data: {
      storefrontGameId: `${500_000 + n}`,
      apiName: `ACHIEVEMENT_${n}`,
      unlockedAt: new Date("2026-06-10T12:00:00.000Z"),
      ...overrides,
    },
  });
}
