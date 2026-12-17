import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { deleteLibraryItem } from "@/entities/library-item/api/delete-library-item.server";
import { setLibraryItemStatus } from "@/entities/library-item/api/set-library-item-status.server";
import {
  joinQueue,
  leaveQueue,
  moveInQueue,
  restoreQueuePlace,
} from "@/entities/library-item/api/up-next-queue.server";
import { UP_NEXT_MAX } from "@/entities/library-item/model";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/shared/lib/errors";

import {
  createGame,
  createLibraryItem,
  createUser,
} from "../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../setup/isolated-db.ts";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("up-next-queue-module");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  await db.prisma.playthrough.deleteMany();
  await db.prisma.journalEntry.deleteMany();
  await db.prisma.libraryItem.deleteMany();
  await db.prisma.game.deleteMany();
  await db.prisma.user.deleteMany();
});

async function seedItem(
  userId: string,
  overrides: {
    status?: "WANT" | "PLAYING" | "DONE";
    upNextPosition?: number | null;
  } = {}
) {
  const game = await createGame(db.prisma);
  return createLibraryItem(db.prisma, {
    userId,
    gameId: game.id,
    status: "WANT",
    withOpenPlay: false,
    ...overrides,
  });
}

async function seedQueue(userId: string, size: number) {
  const items = [];
  for (let position = 1; position <= size; position++) {
    items.push(await seedItem(userId, { upNextPosition: position }));
  }
  return items;
}

const join = (userId: string, id: number) =>
  db.prisma.$transaction((tx) => joinQueue(tx, userId, id));
const leave = (userId: string, id: number) =>
  db.prisma.$transaction((tx) => leaveQueue(tx, userId, id));
const move = (
  userId: string,
  id: number,
  target: Parameters<typeof moveInQueue>[3]
) => db.prisma.$transaction((tx) => moveInQueue(tx, userId, id, target));
const restorePlace = (userId: string, id: number, wanted: number | null) =>
  db.prisma.$transaction((tx) => restoreQueuePlace(tx, userId, id, wanted));

async function queuedRows(userId: string) {
  return db.prisma.libraryItem.findMany({
    where: { userId, upNextPosition: { not: null } },
    orderBy: { upNextPosition: "asc" },
    select: { id: true, status: true, upNextPosition: true },
  });
}

async function queuedIds(userId: string) {
  return (await queuedRows(userId)).map((row) => row.id);
}

async function expectQueueInvariant(userId: string) {
  const rows = await queuedRows(userId);
  expect(rows.map((row) => row.upNextPosition)).toEqual(
    rows.map((_, index) => index + 1)
  );
  expect(rows.length).toBeLessThanOrEqual(UP_NEXT_MAX);
  expect(rows.filter((row) => row.status === "PLAYING")).toEqual([]);
}

describe(joinQueue, () => {
  it("appends at the bottom and is idempotent for a queued game", async () => {
    const user = await createUser(db.prisma);
    const first = await seedItem(user.id);
    const second = await seedItem(user.id, { status: "DONE" });

    expect(await join(user.id, first.id)).toEqual({ position: 1 });
    expect(await join(user.id, second.id)).toEqual({ position: 2 });
    expect(await join(user.id, first.id)).toEqual({ position: 1 });
    await expectQueueInvariant(user.id);
  });

  it("refuses a sixth game with UP_NEXT_FULL", async () => {
    const user = await createUser(db.prisma);
    await seedQueue(user.id, UP_NEXT_MAX);
    const extra = await seedItem(user.id);

    const failure = await join(user.id, extra.id).catch(
      (error: unknown) => error
    );

    expect(failure).toBeInstanceOf(ConflictError);
    expect((failure as ConflictError).context?.code).toBe("UP_NEXT_FULL");
    await expectQueueInvariant(user.id);
  });

  it("refuses a Playing game and another user's game", async () => {
    const owner = await createUser(db.prisma);
    const stranger = await createUser(db.prisma);
    const playing = await seedItem(owner.id, { status: "PLAYING" });
    const idle = await seedItem(owner.id);

    await expect(join(owner.id, playing.id)).rejects.toBeInstanceOf(
      ValidationError
    );
    await expect(join(stranger.id, idle.id)).rejects.toBeInstanceOf(
      NotFoundError
    );
  });

  it("lets exactly one of two concurrent joins take the last slot", async () => {
    const user = await createUser(db.prisma);
    await seedQueue(user.id, UP_NEXT_MAX - 1);
    const a = await seedItem(user.id);
    const b = await seedItem(user.id);

    const results = await Promise.allSettled([
      join(user.id, a.id),
      join(user.id, b.id),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expectQueueInvariant(user.id);
    expect(await queuedIds(user.id)).toHaveLength(UP_NEXT_MAX);
  });
});

describe(leaveQueue, () => {
  it("renumbers the games behind the vacated place", async () => {
    const user = await createUser(db.prisma);
    const [one, two, three, four] = await seedQueue(user.id, 4);

    await leave(user.id, two.id);

    expect(await queuedIds(user.id)).toEqual([one.id, three.id, four.id]);
    await expectQueueInvariant(user.id);
  });

  it("is a no-op for a game that is not queued and throws for a stranger's", async () => {
    const owner = await createUser(db.prisma);
    const stranger = await createUser(db.prisma);
    const [queued] = await seedQueue(owner.id, 1);
    const loose = await seedItem(owner.id);

    await leave(owner.id, loose.id);

    expect(await queuedIds(owner.id)).toEqual([queued.id]);
    await expect(leave(stranger.id, queued.id)).rejects.toBeInstanceOf(
      NotFoundError
    );
  });
});

describe(moveInQueue, () => {
  it("keeps the queue gap-free across swaps and inserts", async () => {
    const user = await createUser(db.prisma);
    const [one, two, three, four, five] = await seedQueue(user.id, 5);

    await move(user.id, three.id, { direction: "up" });
    await move(user.id, five.id, { toPosition: 1 });
    await move(user.id, one.id, { toPosition: 99 });

    expect(await queuedIds(user.id)).toEqual([
      five.id,
      three.id,
      two.id,
      four.id,
      one.id,
    ]);
    await expectQueueInvariant(user.id);
  });

  it("refuses a game that is not queued", async () => {
    const user = await createUser(db.prisma);
    const loose = await seedItem(user.id);

    await expect(
      move(user.id, loose.id, { direction: "up" })
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe(restoreQueuePlace, () => {
  it("re-inserts at the wanted place and shifts the games behind", async () => {
    const user = await createUser(db.prisma);
    const [one, two] = await seedQueue(user.id, 2);
    const returning = await seedItem(user.id);

    const outcome = await restorePlace(user.id, returning.id, 1);

    expect(outcome).toEqual({ position: 1, queueFull: false });
    expect(await queuedIds(user.id)).toEqual([returning.id, one.id, two.id]);
    await expectQueueInvariant(user.id);
  });

  it("clamps a place beyond the end of the queue to the bottom", async () => {
    const user = await createUser(db.prisma);
    await seedQueue(user.id, 2);
    const returning = await seedItem(user.id);

    expect(await restorePlace(user.id, returning.id, 5)).toEqual({
      position: 3,
      queueFull: false,
    });
  });

  it("reports queueFull and leaves the game out when the queue is full", async () => {
    const user = await createUser(db.prisma);
    await seedQueue(user.id, UP_NEXT_MAX);
    const returning = await seedItem(user.id);

    expect(await restorePlace(user.id, returning.id, 1)).toEqual({
      position: null,
      queueFull: true,
    });
    await expectQueueInvariant(user.id);
  });

  it("takes a Playing game out of the queue", async () => {
    const user = await createUser(db.prisma);
    const [one, two, three] = await seedQueue(user.id, 3);
    await db.prisma.libraryItem.update({
      where: { id: one.id },
      data: { status: "PLAYING" },
    });

    const outcome = await restorePlace(user.id, one.id, 1);

    expect(outcome).toEqual({ position: null, queueFull: false });
    expect(await queuedIds(user.id)).toEqual([two.id, three.id]);
    await expectQueueInvariant(user.id);
  });

  it("leaves an already queued game where it is", async () => {
    const user = await createUser(db.prisma);
    const [, two] = await seedQueue(user.id, 3);

    expect(await restorePlace(user.id, two.id, 1)).toEqual({
      position: 2,
      queueFull: false,
    });
    await expectQueueInvariant(user.id);
  });
});

describe("the queue stays 1..N, capped, with nobody Playing", () => {
  it("holds after a queued game is deleted or becomes Playing", async () => {
    const user = await createUser(db.prisma);
    const [one, two, three, four, five] = await seedQueue(user.id, 5);

    await deleteLibraryItem(user.id, two.id);
    await expectQueueInvariant(user.id);
    await setLibraryItemStatus(user.id, four.id, "PLAYING");
    await expectQueueInvariant(user.id);

    expect(await queuedIds(user.id)).toEqual([one.id, three.id, five.id]);
  });

  it("holds across a long mixed sequence of every kind of change", async () => {
    const user = await createUser(db.prisma);
    const items = [];
    for (let index = 0; index < 8; index++) items.push(await seedItem(user.id));
    let seed = 7;
    const nextInt = (bound: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % bound;
    };

    for (let step = 0; step < 80; step++) {
      const item = items[nextInt(items.length)];
      const attempt = [
        () => join(user.id, item.id),
        () => leave(user.id, item.id),
        () => move(user.id, item.id, { direction: nextInt(2) ? "up" : "down" }),
        () => move(user.id, item.id, { toPosition: 1 + nextInt(5) }),
        () =>
          setLibraryItemStatus(
            user.id,
            item.id,
            (["WANT", "PLAYING", "DONE"] as const)[nextInt(3)]
          ),
        () => restorePlace(user.id, item.id, 1 + nextInt(5)),
      ][nextInt(6)]();
      await attempt.catch((error: unknown) => {
        if (
          !(error instanceof ConflictError) &&
          !(error instanceof ValidationError)
        ) {
          throw error;
        }
      });
      await expectQueueInvariant(user.id);
    }
  });
});
