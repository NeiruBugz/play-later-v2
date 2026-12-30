import { resolveHomeSuggestions as resolveCore } from "@continue/core/suggestions";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { resolveHomeSuggestions } from "@/entities/suggestion/api/resolve-home-suggestions.server";

import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import {
  readDayMarker,
  readPickRows,
  seedLibraryGame,
  seedTasteUser,
} from "./seed.ts";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("suggestion-concurrency");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

const DAY = "2026-12-10";
const LOCK_PROBE_MS = 400;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function seedBacklog() {
  const { userId, genre } = await seedTasteUser(db.prisma);
  for (const title of ["First", "Second"]) {
    await seedLibraryGame(db.prisma, {
      userId,
      genreIds: [genre.id],
      title,
    });
  }
  return userId;
}

describe("two concurrent resolves", () => {
  describe("given the first visit of the day from two tabs at once", () => {
    it("agree on one pick and leave one pick row and one day marker", async () => {
      const userId = await seedBacklog();

      const [one, other] = await Promise.all([
        resolveCore(db.prisma, userId, DAY),
        resolveHomeSuggestions(userId, DAY),
      ]);

      expect(one).toEqual(other);
      expect(one).toHaveLength(1);
      expect(await readPickRows(db.prisma, userId)).toHaveLength(1);
      expect(await readDayMarker(db.prisma, userId)).toEqual({
        day: DAY,
        sectionShown: true,
      });
    });
  });

  describe("given two devices on different days at once", () => {
    it("ends on the later day whichever commits last", async () => {
      const userId = await seedBacklog();

      await Promise.all([
        resolveHomeSuggestions(userId, "2026-12-11"),
        resolveHomeSuggestions(userId, "2026-12-10"),
      ]);

      expect((await readDayMarker(db.prisma, userId))?.day).toBe("2026-12-11");
    });
  });

  describe("given another transaction holds the person's suggestion lock", () => {
    it("waits for it and then resolves", async () => {
      const userId = await seedBacklog();
      let releaseLock: () => void = () => {};
      const lockHeld = new Promise<void>((resolve) => {
        releaseLock = resolve;
      });
      const holder = db.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('home-suggestions:' || ${userId}::text))`;
        await lockHeld;
      });
      await pause(LOCK_PROBE_MS);

      let settled = false;
      const resolving = resolveHomeSuggestions(userId, DAY).finally(() => {
        settled = true;
      });
      await pause(LOCK_PROBE_MS);
      const settledWhileLocked = settled;
      releaseLock();
      await holder;
      const suggestions = await resolving;

      expect(settledWhileLocked).toBe(false);
      expect(suggestions).toHaveLength(1);
    });
  });
});
