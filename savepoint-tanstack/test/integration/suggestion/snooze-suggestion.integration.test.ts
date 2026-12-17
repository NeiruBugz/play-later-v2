import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { resolveHomeSuggestions } from "@/entities/suggestion/api/resolve-home-suggestions.server";
import {
  snoozeSuggestion,
  unsnoozeSuggestion,
} from "@/entities/suggestion/api/snooze-suggestion.server";
import { NotFoundError } from "@/shared/lib/errors";

import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import {
  seedLibraryGame,
  seedPerson,
  seedTasteUser,
  snoozeUntil,
} from "./seed.ts";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("suggestion-snooze");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

const DAY_1 = "2026-12-10";
const DAY_2 = "2026-12-11";
const DAY_3 = "2026-12-12";
const MISSING_LIBRARY_ITEM_ID = 2_000_000_000;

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
  return { userId, items };
}

async function titleOn(userId: string, day: string) {
  const suggestions = await resolveHomeSuggestions(userId, day);
  return suggestions.map(({ game }) => game.title);
}

async function hiddenUntilOf(libraryItemId: number) {
  const rows = await db.prisma.$queryRaw<Array<{ hiddenUntil: string }>>`
    SELECT "hiddenUntil"::text AS "hiddenUntil"
    FROM "SuggestionSnooze" WHERE "libraryItemId" = ${libraryItemId}`;
  return rows[0]?.hiddenUntil ?? null;
}

async function seedForeignItem() {
  const stranger = await seedPerson(db.prisma);
  const { item } = await seedLibraryGame(db.prisma, { userId: stranger.id });
  return { strangerId: stranger.id, itemId: item.id };
}

describe("snoozeSuggestion", () => {
  describe("given an owned item", () => {
    it.each([
      { day: "2026-12-10", hiddenUntil: "2026-12-24", why: "within a month" },
      {
        day: "2026-12-25",
        hiddenUntil: "2027-01-08",
        why: "across a year end",
      },
      {
        day: "2028-02-20",
        hiddenUntil: "2028-03-05",
        why: "across a leap day",
      },
    ])("hides it for 14 days $why", async ({ day, hiddenUntil }) => {
      const { userId, items } = await seedBacklog(["Only"]);
      const itemId = items.get("Only")!;

      await snoozeSuggestion(userId, itemId, day);

      expect(await hiddenUntilOf(itemId)).toBe(hiddenUntil);
    });

    it("extends the hiding when snoozed again", async () => {
      const { userId, items } = await seedBacklog(["Only"]);
      const itemId = items.get("Only")!;
      await snoozeSuggestion(userId, itemId, DAY_1);

      await snoozeSuggestion(userId, itemId, "2026-12-15");

      expect(await hiddenUntilOf(itemId)).toBe("2026-12-29");
    });

    it("writes nothing to the library item", async () => {
      const { userId, items } = await seedBacklog(["Only"]);
      const itemId = items.get("Only")!;
      const before = await db.prisma.libraryItem.findUniqueOrThrow({
        where: { id: itemId },
      });

      await snoozeSuggestion(userId, itemId, DAY_1);
      await unsnoozeSuggestion(userId, itemId);

      const after = await db.prisma.libraryItem.findUniqueOrThrow({
        where: { id: itemId },
      });
      expect(after).toEqual(before);
    });
  });

  describe("given an item owned by someone else", () => {
    it("throws NotFoundError and writes nothing", async () => {
      const { userId } = await seedBacklog(["Mine"]);
      const { itemId } = await seedForeignItem();

      await expect(snoozeSuggestion(userId, itemId, DAY_1)).rejects.toThrow(
        NotFoundError
      );

      expect(await hiddenUntilOf(itemId)).toBeNull();
    });

    it("leaves an existing snooze of the owner as it was", async () => {
      const { userId } = await seedBacklog(["Mine"]);
      const { itemId } = await seedForeignItem();
      await snoozeUntil(db.prisma, itemId, "2026-12-20");

      await expect(snoozeSuggestion(userId, itemId, DAY_3)).rejects.toThrow(
        NotFoundError
      );

      expect(await hiddenUntilOf(itemId)).toBe("2026-12-20");
    });
  });

  describe("given an item that does not exist", () => {
    it("throws NotFoundError and writes nothing", async () => {
      const { userId } = await seedBacklog(["Mine"]);
      const snoozesBefore = await db.prisma.suggestionSnooze.count();

      await expect(
        snoozeSuggestion(userId, MISSING_LIBRARY_ITEM_ID, DAY_1)
      ).rejects.toThrow(NotFoundError);

      expect(await db.prisma.suggestionSnooze.count()).toBe(snoozesBefore);
    });
  });
});

describe("unsnoozeSuggestion", () => {
  describe("given a snoozed owned item", () => {
    it("deletes the snooze", async () => {
      const { userId, items } = await seedBacklog(["Only"]);
      const itemId = items.get("Only")!;
      await snoozeSuggestion(userId, itemId, DAY_1);

      await unsnoozeSuggestion(userId, itemId);

      expect(await hiddenUntilOf(itemId)).toBeNull();
    });
  });

  describe("given an owned item with no snooze", () => {
    it("throws NotFoundError, as for any delete that removes nothing", async () => {
      const { userId, items } = await seedBacklog(["Only"]);

      await expect(
        unsnoozeSuggestion(userId, items.get("Only")!)
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe("given an item owned by someone else", () => {
    it("throws NotFoundError and keeps the owner's snooze", async () => {
      const { userId } = await seedBacklog(["Mine"]);
      const { itemId } = await seedForeignItem();
      await snoozeUntil(db.prisma, itemId, "2026-12-20");

      await expect(unsnoozeSuggestion(userId, itemId)).rejects.toThrow(
        NotFoundError
      );

      expect(await hiddenUntilOf(itemId)).toBe("2026-12-20");
    });
  });

  describe("given an item that does not exist", () => {
    it("throws NotFoundError", async () => {
      const { userId } = await seedBacklog(["Mine"]);

      await expect(
        unsnoozeSuggestion(userId, MISSING_LIBRARY_ITEM_ID)
      ).rejects.toThrow(NotFoundError);
    });
  });
});

describe("a snoozed suggestion", () => {
  describe.each([
    { daysLater: 0, day: "2026-12-10", shown: false },
    { daysLater: 13, day: "2026-12-23", shown: false },
    { daysLater: 14, day: "2026-12-24", shown: true },
    { daysLater: 15, day: "2026-12-25", shown: true },
  ])("given it was snoozed on 2026-12-10", ({ daysLater, day, shown }) => {
    it(`is ${shown ? "back" : "hidden"} ${daysLater} days later`, async () => {
      const { userId, items } = await seedBacklog(["Only"]);
      await snoozeSuggestion(userId, items.get("Only")!, DAY_1);

      expect(await titleOn(userId, day)).toEqual(shown ? ["Only"] : []);
    });
  });

  it("rejoins the rotation in its usual place", async () => {
    const { userId, items } = await seedBacklog(["First", "Second", "Third"]);
    expect(await titleOn(userId, DAY_1)).toEqual(["First"]);
    await snoozeSuggestion(userId, items.get("First")!, DAY_1);

    expect(await titleOn(userId, DAY_2)).toEqual(["Second"]);
    expect(await titleOn(userId, DAY_3)).toEqual(["Third"]);
    expect(await titleOn(userId, "2026-12-24")).toEqual(["First"]);
  });

  describe("given it is today's pick", () => {
    it("shows the replacement after the snooze", async () => {
      const { userId, items } = await seedBacklog(["First", "Second"]);
      expect(await titleOn(userId, DAY_1)).toEqual(["First"]);

      await snoozeSuggestion(userId, items.get("First")!, DAY_1);

      expect(await titleOn(userId, DAY_1)).toEqual(["Second"]);
    });

    it("restores the original in place when unsnoozed the same day", async () => {
      const { userId, items } = await seedBacklog(["First", "Second"]);
      const firstId = items.get("First")!;
      expect(await titleOn(userId, DAY_1)).toEqual(["First"]);
      await snoozeSuggestion(userId, firstId, DAY_1);
      expect(await titleOn(userId, DAY_1)).toEqual(["Second"]);

      await unsnoozeSuggestion(userId, firstId);

      expect(await titleOn(userId, DAY_1)).toEqual(["First"]);
    });
  });
});
