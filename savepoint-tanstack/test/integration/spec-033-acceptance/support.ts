import { getYearReviewPageDataWorker } from "@/features/view-year-review/api/get-year-review-page-data.worker";

import {
  createGame,
  createLibraryItem,
  createNote,
  createPlay,
  createUser,
  type FactoryDb,
} from "../../factories/db.ts";

export const SPEC_TAG = "@spec: 033-year-in-review";

export const NOVEMBER_30_2026 = new Date("2026-11-30T12:00:00.000Z");
export const DECEMBER_1_2026 = new Date("2026-12-01T12:00:00.000Z");
export const DECEMBER_10_2026 = new Date("2026-12-10T12:00:00.000Z");
export const JANUARY_2_2027 = new Date("2027-01-02T12:00:00.000Z");
export const JANUARY_10_2027 = new Date("2027-01-10T12:00:00.000Z");
export const NOVEMBER_30_2027 = new Date("2027-11-30T12:00:00.000Z");

export const UTC = "UTC";
export const ACCOUNT_CREATED_AT = new Date("2025-06-01T12:00:00.000Z");

export type ReadyPage = Extract<
  Awaited<ReturnType<typeof getYearReviewPageDataWorker>>,
  { kind: "ready" }
>;

export function at(isoUtc: string): Date {
  return new Date(`${isoUtc}Z`);
}

export function createOwner(
  db: { prisma: FactoryDb },
  overrides: Parameters<typeof createUser>[1] = {}
) {
  return createUser(db.prisma, {
    createdAt: ACCOUNT_CREATED_AT,
    isPublicProfile: true,
    eveningMinutes: 105,
    timeZone: UTC,
    ...overrides,
  });
}

export async function openRecap({
  owner,
  year = "2026",
  now,
  timeZone = UTC,
}: {
  owner: { id: string; username: string | null };
  year?: string;
  now: Date;
  timeZone?: string;
}): Promise<ReadyPage> {
  const page = await getYearReviewPageDataWorker(
    owner.id,
    { handle: owner.username as string, year },
    { timeZone, now }
  );
  if (page.kind !== "ready") {
    throw new Error(`expected a ready recap, got ${page.kind}`);
  }
  return page;
}

type SeededGame = Awaited<ReturnType<typeof createGame>>;

export type SeededYear = {
  alpha: SeededGame;
  bravo: SeededGame;
  charlie: SeededGame;
  delta: SeededGame;
  echo: SeededGame;
  foxtrot: SeededGame;
  golf: SeededGame;
  items: Record<
    "alpha" | "bravo" | "charlie" | "delta" | "echo" | "foxtrot" | "golf",
    Awaited<ReturnType<typeof createLibraryItem>>
  >;
  stayedNote: Awaited<ReturnType<typeof createNote>>;
};

/**
 * One person's 2026, written as the app would have recorded it:
 * Alpha started Jan 4 and is still Playing (sessions Jan 4 and Dec 2);
 * Bravo has been Playing since Nov 2025 (one session in Feb);
 * Charlie started Mar 3, 10 h of play, finished Apr 20 with a "stayed" note;
 * Delta went Want to Done (Let go) on May 5 with no session;
 * Echo only has two notes in May; Foxtrot and Golf wait in Up Next.
 */
export async function seedYear2026(
  db: { prisma: FactoryDb },
  userId: string
): Promise<SeededYear> {
  const prisma = db.prisma;
  const alpha = await createGame(prisma, {
    title: "Alpha Quest",
    coverHue: 30,
    coverChroma: 0.08,
  });
  const bravo = await createGame(prisma, { title: "Bravo Bay" });
  const charlie = await createGame(prisma, {
    title: "Charlie Chase",
    coverHue: 210,
    coverChroma: 0.09,
  });
  const delta = await createGame(prisma, { title: "Delta Dusk" });
  const echo = await createGame(prisma, { title: "Echo Estate" });
  const foxtrot = await createGame(prisma, { title: "Foxtrot Falls" });
  const golf = await createGame(prisma, { title: "Golf Grove" });

  const alphaItem = await createLibraryItem(prisma, {
    userId,
    gameId: alpha.id,
    status: "PLAYING",
    withOpenPlay: false,
  });
  await createPlay(prisma, {
    libraryItemId: alphaItem.id,
    startedAt: at("2026-01-04T18:00:00.000"),
  });
  await createNote(prisma, {
    userId,
    gameId: alpha.id,
    libraryItemId: alphaItem.id,
    playedMinutes: 60,
    createdAt: at("2026-01-04T19:00:00.000"),
  });
  await createNote(prisma, {
    userId,
    gameId: alpha.id,
    libraryItemId: alphaItem.id,
    playedMinutes: 120,
    createdAt: at("2026-12-02T20:00:00.000"),
  });

  const bravoItem = await createLibraryItem(prisma, {
    userId,
    gameId: bravo.id,
    status: "PLAYING",
    withOpenPlay: false,
  });
  await createPlay(prisma, {
    libraryItemId: bravoItem.id,
    startedAt: at("2025-11-10T18:00:00.000"),
  });
  await createNote(prisma, {
    userId,
    gameId: bravo.id,
    libraryItemId: bravoItem.id,
    playedMinutes: 90,
    createdAt: at("2026-02-12T20:00:00.000"),
  });

  const charlieItem = await createLibraryItem(prisma, {
    userId,
    gameId: charlie.id,
    status: "DONE",
    doneOutcome: "FINISHED",
    statusChangedAt: at("2026-04-20T18:00:00.000"),
  });
  await createPlay(prisma, {
    libraryItemId: charlieItem.id,
    startedAt: at("2026-03-03T18:00:00.000"),
    finishedAt: at("2026-04-20T18:00:00.000"),
  });
  await createNote(prisma, {
    userId,
    gameId: charlie.id,
    libraryItemId: charlieItem.id,
    playedMinutes: 600,
    createdAt: at("2026-03-10T20:00:00.000"),
  });
  const stayedNote = await createNote(prisma, {
    userId,
    gameId: charlie.id,
    libraryItemId: charlieItem.id,
    prompt: "STAYED",
    content: "The ending stayed with me.",
    createdAt: at("2026-04-20T19:00:00.000"),
  });

  const deltaItem = await createLibraryItem(prisma, {
    userId,
    gameId: delta.id,
    status: "DONE",
    doneOutcome: "LET_GO",
    statusChangedAt: at("2026-05-05T18:00:00.000"),
  });

  const echoItem = await createLibraryItem(prisma, {
    userId,
    gameId: echo.id,
    status: "WANT",
  });
  await createNote(prisma, {
    userId,
    gameId: echo.id,
    libraryItemId: echoItem.id,
    content: "First thoughts on Echo.",
    createdAt: at("2026-05-08T20:00:00.000"),
  });
  await createNote(prisma, {
    userId,
    gameId: echo.id,
    libraryItemId: echoItem.id,
    content: "Second thoughts on Echo.",
    createdAt: at("2026-05-20T20:00:00.000"),
  });

  const foxtrotItem = await createLibraryItem(prisma, {
    userId,
    gameId: foxtrot.id,
    status: "WANT",
    upNextPosition: 1,
  });
  const golfItem = await createLibraryItem(prisma, {
    userId,
    gameId: golf.id,
    status: "WANT",
    upNextPosition: 2,
  });

  return {
    alpha,
    bravo,
    charlie,
    delta,
    echo,
    foxtrot,
    golf,
    items: {
      alpha: alphaItem,
      bravo: bravoItem,
      charlie: charlieItem,
      delta: deltaItem,
      echo: echoItem,
      foxtrot: foxtrotItem,
      golf: golfItem,
    },
    stayedNote,
  };
}

export async function seedSession(
  db: { prisma: FactoryDb },
  {
    userId,
    title,
    minutes,
    writtenAt,
    gameId,
    libraryItemId,
  }: {
    userId: string;
    title: string;
    minutes: number;
    writtenAt: string;
    gameId?: string;
    libraryItemId?: number;
  }
) {
  const game =
    gameId === undefined
      ? await createGame(db.prisma, { title })
      : { id: gameId };
  const item =
    libraryItemId === undefined
      ? await createLibraryItem(db.prisma, {
          userId,
          gameId: game.id,
          status: "WANT",
        })
      : { id: libraryItemId };
  await createNote(db.prisma, {
    userId,
    gameId: game.id,
    libraryItemId: item.id,
    playedMinutes: minutes,
    content: "",
    createdAt: at(writtenAt),
  });
  return { game, item };
}
