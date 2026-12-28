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
  snoozeUntil,
  unsnooze,
} from "./seed.ts";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("suggestion-turns");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

const DAY_1 = "2026-12-10";
const DAY_2 = "2026-12-11";
const DAY_3 = "2026-12-12";
const DAY_4 = "2026-12-13";

async function seedBacklog(titles: string[]) {
  const { userId, genre } = await seedTasteUser(db.prisma);
  const items = new Map<string, number>();
  for (const [index, title] of titles.entries()) {
    const { item } = await seedLibraryGame(db.prisma, {
      userId,
      genreIds: [genre.id],
      title,
      libraryItem: { createdAt: new Date(Date.UTC(2026, 0, 1 + index)) },
    });
    items.set(title, item.id);
  }
  return { userId, genre, items };
}

async function titleOn(userId: string, day: string) {
  const suggestions = await resolveHomeSuggestions(userId, day);
  return suggestions.map(({ game }) => game.title);
}

describe("a stable pick through the day", () => {
  describe("given a first visit and a second visit on the same day", () => {
    it("shows the same game both times", async () => {
      const { userId } = await seedBacklog(["Oldest", "Newer"]);

      expect(await titleOn(userId, DAY_1)).toEqual(["Oldest"]);
      expect(await titleOn(userId, DAY_1)).toEqual(["Oldest"]);
    });
  });

  describe("given a never-shown game that arrives after today's pick was made", () => {
    it("keeps today's pick instead of switching to the newcomer", async () => {
      const { userId, genre } = await seedBacklog(["Today's pick"]);
      expect(await titleOn(userId, DAY_1)).toEqual(["Today's pick"]);
      await seedLibraryGame(db.prisma, {
        userId,
        genreIds: [genre.id],
        title: "Never shown, added earlier",
        libraryItem: { createdAt: new Date("2019-01-01T00:00:00Z") },
      });

      expect(await titleOn(userId, DAY_1)).toEqual(["Today's pick"]);
    });
  });
});

describe("rotation across days", () => {
  describe("given three games and a visit every day", () => {
    it("shows each game once, oldest added first, before repeating", async () => {
      const { userId } = await seedBacklog(["First", "Second", "Third"]);

      expect(await titleOn(userId, DAY_1)).toEqual(["First"]);
      const second = await resolveCore(db.prisma, userId, DAY_2);
      expect(second.map(({ game }) => game.title)).toEqual(["Second"]);
      expect(await titleOn(userId, DAY_3)).toEqual(["Third"]);
      expect(await titleOn(userId, DAY_4)).toEqual(["First"]);
    });
  });

  describe("given a day nobody opened Home", () => {
    it("uses no turn", async () => {
      const { userId } = await seedBacklog(["First", "Second", "Third"]);

      expect(await titleOn(userId, DAY_1)).toEqual(["First"]);
      expect(await titleOn(userId, DAY_3)).toEqual(["Second"]);
      expect(await titleOn(userId, DAY_4)).toEqual(["Third"]);
    });
  });
});

describe("a day on which the section was not shown", () => {
  describe("given nothing to suggest at the first visit", () => {
    it("stays hidden all day, writes no pick, and uses no turn", async () => {
      const { userId, genre } = await seedTasteUser(db.prisma);
      expect(await titleOn(userId, DAY_1)).toEqual([]);
      await seedLibraryGame(db.prisma, {
        userId,
        genreIds: [genre.id],
        title: "Arrives later",
      });

      expect(await titleOn(userId, DAY_1)).toEqual([]);
      expect(await readDayMarker(db.prisma, userId)).toEqual({
        day: DAY_1,
        sectionShown: false,
      });
      expect(await readPickRows(db.prisma, userId)).toEqual([]);
      expect(await titleOn(userId, DAY_2)).toEqual(["Arrives later"]);
    });
  });
});

describe("a monotonic day", () => {
  describe("given a second device whose clock is behind the first", () => {
    it("keeps resolving the later day", async () => {
      const { userId } = await seedBacklog(["First", "Second"]);
      expect(await titleOn(userId, DAY_2)).toEqual(["First"]);

      expect(await titleOn(userId, DAY_1)).toEqual(["First"]);
      expect(await readDayMarker(db.prisma, userId)).toEqual({
        day: DAY_2,
        sectionShown: true,
      });
      expect(await readPickRows(db.prisma, userId)).toHaveLength(1);
    });

    it("does not reopen a day that was decided hidden", async () => {
      const { userId, genre } = await seedTasteUser(db.prisma);
      expect(await titleOn(userId, DAY_2)).toEqual([]);
      await seedLibraryGame(db.prisma, {
        userId,
        genreIds: [genre.id],
        title: "Arrives later",
      });

      expect(await titleOn(userId, DAY_1)).toEqual([]);
      expect((await readDayMarker(db.prisma, userId))?.day).toBe(DAY_2);
    });
  });
});

describe("hiding a suggestion and undoing it", () => {
  describe("given today's pick is snoozed", () => {
    it("replaces it, and the replacement uses its turn", async () => {
      const { userId, items } = await seedBacklog(["First", "Second", "Third"]);
      expect(await titleOn(userId, DAY_1)).toEqual(["First"]);

      await snoozeUntil(db.prisma, items.get("First")!, "2026-12-24");

      expect(await titleOn(userId, DAY_1)).toEqual(["Second"]);
      expect(await titleOn(userId, DAY_1)).toEqual(["Second"]);
      expect(await readPickRows(db.prisma, userId)).toHaveLength(2);
    });

    it("brings the original back after Undo", async () => {
      const { userId, items } = await seedBacklog(["First", "Second"]);
      await titleOn(userId, DAY_1);
      await snoozeUntil(db.prisma, items.get("First")!, "2026-12-24");
      expect(await titleOn(userId, DAY_1)).toEqual(["Second"]);

      await unsnooze(db.prisma, items.get("First")!);

      expect(await titleOn(userId, DAY_1)).toEqual(["First"]);
      expect(await titleOn(userId, DAY_1)).toEqual(["First"]);
    });

    it("takes a fresh game when the replacement is hidden too", async () => {
      const { userId, items } = await seedBacklog(["First", "Second", "Third"]);
      await titleOn(userId, DAY_1);
      await snoozeUntil(db.prisma, items.get("First")!, "2026-12-24");
      await titleOn(userId, DAY_1);
      await snoozeUntil(db.prisma, items.get("Second")!, "2026-12-24");

      expect(await titleOn(userId, DAY_1)).toEqual(["Third"]);
    });
  });

  describe("given the only suggestion is snoozed", () => {
    it("shows no section for the rest of the day, and brings it back after Undo", async () => {
      const { userId, items } = await seedBacklog(["Only"]);
      await titleOn(userId, DAY_1);
      await snoozeUntil(db.prisma, items.get("Only")!, "2026-12-24");

      expect(await titleOn(userId, DAY_1)).toEqual([]);

      await unsnooze(db.prisma, items.get("Only")!);

      expect(await titleOn(userId, DAY_1)).toEqual(["Only"]);
    });
  });

  describe("given a game snoozed on a previous day", () => {
    it("rejoins the rotation in its usual place once the snooze is over", async () => {
      const { userId, items } = await seedBacklog(["First", "Second", "Third"]);
      expect(await titleOn(userId, DAY_1)).toEqual(["First"]);
      await snoozeUntil(db.prisma, items.get("First")!, "2026-12-11");

      expect(await titleOn(userId, DAY_2)).toEqual(["Second"]);
      expect(await titleOn(userId, DAY_3)).toEqual(["Third"]);
      expect(await titleOn(userId, DAY_4)).toEqual(["First"]);
    });
  });
});
