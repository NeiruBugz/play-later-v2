import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { resolveHomeSuggestions } from "@/entities/suggestion/api/resolve-home-suggestions.server";

import { createLibraryItem } from "../../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import {
  readDayMarker,
  readPickRows,
  readShownKinds,
  seedLibraryGame,
  seedPerson,
  seedTasteUser,
} from "./seed.ts";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("suggestion-replacement");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

const DAY_1 = "2026-12-10";
const DAY_2 = "2026-12-11";
const DAY_3 = "2026-12-12";
const HOURS = 3600;

const addedInOrder = (position: number) => ({
  createdAt: new Date(Date.UTC(2026, 0, 1 + position)),
});

async function seedBacklog(options: { taste: string[]; short?: string[] }) {
  const { userId, genre } = await seedTasteUser(db.prisma);
  const items = new Map<string, number>();
  for (const [position, title] of options.taste.entries()) {
    const { item } = await seedLibraryGame(db.prisma, {
      userId,
      genreIds: [genre.id],
      title,
      timeToCreditsSeconds: 40 * HOURS,
      libraryItem: addedInOrder(position),
    });
    items.set(title, item.id);
  }
  for (const [position, title] of (options.short ?? []).entries()) {
    const { item } = await seedLibraryGame(db.prisma, {
      userId,
      title,
      timeToCreditsSeconds: HOURS,
      libraryItem: addedInOrder(100 + position),
    });
    items.set(title, item.id);
  }
  return { userId, genre, items };
}

async function shownOn(userId: string, day: string) {
  const suggestions = await resolveHomeSuggestions(userId, day);
  return suggestions.map(({ kind, game }) => `${kind}:${game.title}`);
}

const changeItem = (
  libraryItemId: number,
  data: Parameters<typeof db.prisma.libraryItem.update>[0]["data"]
) => db.prisma.libraryItem.update({ where: { id: libraryItemId }, data });

describe("a suggestion that stops being eligible", () => {
  describe.each([
    { how: "started", data: { status: "PLAYING" } as const },
    { how: "put in Up Next", data: { upNextPosition: 1 } as const },
    { how: "marked Done", data: { status: "DONE" } as const },
    { how: "marked not owned", data: { isOwned: false } as const },
  ])("given it was $how", ({ data }) => {
    it("is replaced by the next game in turn, and the replacement stays", async () => {
      const { userId, items } = await seedBacklog({
        taste: ["First", "Second", "Third"],
      });
      expect(await shownOn(userId, DAY_1)).toEqual(["TASTE:First"]);

      await changeItem(items.get("First")!, data);

      expect(await shownOn(userId, DAY_1)).toEqual(["TASTE:Second"]);
      expect(await shownOn(userId, DAY_1)).toEqual(["TASTE:Second"]);
      expect(await readPickRows(db.prisma, userId)).toHaveLength(2);
    });
  });

  describe("given a short suggestion that was started", () => {
    it("is replaced by the next short game and the taste suggestion stays", async () => {
      const { userId, items } = await seedBacklog({
        taste: ["Lead"],
        short: ["Short 1", "Short 2"],
      });
      expect(await shownOn(userId, DAY_1)).toEqual([
        "TASTE:Lead",
        "SHORT:Short 1",
      ]);

      await changeItem(items.get("Short 1")!, { status: "PLAYING" });

      expect(await shownOn(userId, DAY_1)).toEqual([
        "TASTE:Lead",
        "SHORT:Short 2",
      ]);
    });
  });

  describe("given the suggested game was removed from the library", () => {
    it("is replaced by the next game in turn", async () => {
      const { userId, items } = await seedBacklog({
        taste: ["First", "Second"],
        short: ["Short 1"],
      });
      expect(await shownOn(userId, DAY_1)).toEqual([
        "TASTE:First",
        "SHORT:Short 1",
      ]);

      await db.prisma.libraryItem.delete({
        where: { id: items.get("First")! },
      });

      expect(await shownOn(userId, DAY_1)).toEqual([
        "TASTE:Second",
        "SHORT:Short 1",
      ]);
    });
  });
});

describe("a replacement and the other kinds", () => {
  describe("given the next taste game is today's short suggestion", () => {
    it("never takes it, and takes a game no other kind shows", async () => {
      const { userId, genre, items } = await seedBacklog({
        taste: ["Lead"],
        short: [],
      });
      await seedLibraryGame(db.prisma, {
        userId,
        genreIds: [genre.id],
        title: "Short horror",
        timeToCreditsSeconds: HOURS,
        libraryItem: addedInOrder(50),
      });
      expect(await shownOn(userId, DAY_1)).toEqual([
        "TASTE:Lead",
        "SHORT:Short horror",
      ]);
      await seedLibraryGame(db.prisma, {
        userId,
        genreIds: [genre.id],
        title: "Later horror",
        timeToCreditsSeconds: 40 * HOURS,
        libraryItem: addedInOrder(60),
      });
      await changeItem(items.get("Lead")!, { status: "PLAYING" });

      expect(await shownOn(userId, DAY_1)).toEqual([
        "TASTE:Later horror",
        "SHORT:Short horror",
      ]);
    });

    it("leaves no taste suggestion when only that game is left", async () => {
      const { userId, genre, items } = await seedBacklog({ taste: ["Lead"] });
      await seedLibraryGame(db.prisma, {
        userId,
        genreIds: [genre.id],
        title: "Short horror",
        timeToCreditsSeconds: HOURS,
        libraryItem: addedInOrder(50),
      });
      await shownOn(userId, DAY_1);
      await changeItem(items.get("Lead")!, { status: "PLAYING" });

      expect(await shownOn(userId, DAY_1)).toEqual([]);
    });
  });

  describe("given a taste replacement and a short suggestion that stays", () => {
    it("does not reshuffle the later kind", async () => {
      const { userId, items } = await seedBacklog({
        taste: ["First", "Second"],
        short: ["Short 1", "Short 2"],
      });
      await shownOn(userId, DAY_1);
      const before = await readPickRows(db.prisma, userId);

      await changeItem(items.get("First")!, { status: "PLAYING" });

      expect(await shownOn(userId, DAY_1)).toEqual([
        "TASTE:Second",
        "SHORT:Short 1",
      ]);
      const shortRowsAfter = (await readPickRows(db.prisma, userId)).filter(
        ({ kind }) => kind === "SHORT"
      );
      expect(shortRowsAfter).toEqual(
        before.filter(({ kind }) => kind === "SHORT")
      );
    });
  });

  describe("given a followed suggestion", () => {
    it("is never taken by a taste replacement", async () => {
      const { userId, genre, items } = await seedBacklog({ taste: ["Lead"] });
      const { game: followedGame } = await seedLibraryGame(db.prisma, {
        userId,
        genreIds: [genre.id],
        title: "Followed horror",
        timeToCreditsSeconds: 40 * HOURS,
        libraryItem: addedInOrder(10),
      });
      const followee = await seedPerson(db.prisma);
      await db.prisma.user.update({
        where: { id: followee.id },
        data: { isPublicProfile: true },
      });
      await db.prisma.follow.create({
        data: { followerId: userId, followingId: followee.id },
      });
      await createLibraryItem(db.prisma, {
        userId: followee.id,
        gameId: followedGame.id,
        status: "PLAYING",
      });
      await seedLibraryGame(db.prisma, {
        userId,
        genreIds: [genre.id],
        title: "Later horror",
        timeToCreditsSeconds: 40 * HOURS,
        libraryItem: addedInOrder(20),
      });
      expect(await shownOn(userId, DAY_1)).toEqual([
        "TASTE:Lead",
        "FOLLOWED:Followed horror",
      ]);
      await changeItem(items.get("Lead")!, { status: "PLAYING" });

      expect(await shownOn(userId, DAY_1)).toEqual([
        "TASTE:Later horror",
        "FOLLOWED:Followed horror",
      ]);
    });
  });
});

describe("Undo of a start", () => {
  describe("given the replacement is showing", () => {
    it("restores the original in place, drops the replacement, and stays stable", async () => {
      const { userId, items } = await seedBacklog({
        taste: ["First", "Second"],
        short: ["Short 1"],
      });
      await shownOn(userId, DAY_1);
      await changeItem(items.get("First")!, { status: "PLAYING" });
      expect(await shownOn(userId, DAY_1)).toEqual([
        "TASTE:Second",
        "SHORT:Short 1",
      ]);

      await changeItem(items.get("First")!, { status: "WANT" });

      const restored = ["TASTE:First", "SHORT:Short 1"];
      expect(await shownOn(userId, DAY_1)).toEqual(restored);
      expect(await shownOn(userId, DAY_1)).toEqual(restored);
    });
  });
});

describe("the last lead leaving", () => {
  describe("given only a taste lead and a short suggestion", () => {
    it("removes the section with the marker still true, and Undo brings it back with the short card", async () => {
      const { userId, items } = await seedBacklog({
        taste: ["Lead"],
        short: ["Short 1"],
      });
      expect(await shownOn(userId, DAY_1)).toEqual([
        "TASTE:Lead",
        "SHORT:Short 1",
      ]);
      const rowsBefore = await readPickRows(db.prisma, userId);

      await changeItem(items.get("Lead")!, { status: "PLAYING" });

      expect(await shownOn(userId, DAY_1)).toEqual([]);
      expect(await readDayMarker(db.prisma, userId)).toEqual({
        day: DAY_1,
        sectionShown: true,
      });
      expect(await readPickRows(db.prisma, userId)).toEqual(rowsBefore);

      await changeItem(items.get("Lead")!, { status: "WANT" });

      expect(await shownOn(userId, DAY_1)).toEqual([
        "TASTE:Lead",
        "SHORT:Short 1",
      ]);
    });
  });
});

describe("the removed suggestion was the only lead", () => {
  describe("given no other game can lead", () => {
    it("takes the section away with the marker still true, whatever else shows", async () => {
      const { userId, items } = await seedBacklog({
        taste: ["Lead"],
        short: ["Short 1"],
      });
      await shownOn(userId, DAY_1);

      await db.prisma.libraryItem.delete({ where: { id: items.get("Lead")! } });

      expect(await shownOn(userId, DAY_1)).toEqual([]);
      expect(await readDayMarker(db.prisma, userId)).toEqual({
        day: DAY_1,
        sectionShown: true,
      });
    });
  });
});

describe("the kinds the first visit showed", () => {
  it("are recorded in turn order, and none when the section stayed hidden", async () => {
    const { userId } = await seedBacklog({
      taste: ["Lead"],
      short: ["Short 1"],
    });
    const hidden = await seedPerson(db.prisma);

    await shownOn(userId, DAY_1);
    await shownOn(hidden.id, DAY_1);

    expect(await readShownKinds(db.prisma, userId)).toEqual(["TASTE", "SHORT"]);
    expect(await readShownKinds(db.prisma, hidden.id)).toEqual([]);
  });
});

describe("no late fill-in", () => {
  describe("given a kind with no candidate at the first visit", () => {
    it("stays absent even when a candidate appears later that day", async () => {
      const { userId } = await seedBacklog({ taste: ["Lead"] });
      expect(await shownOn(userId, DAY_1)).toEqual(["TASTE:Lead"]);

      await seedLibraryGame(db.prisma, {
        userId,
        title: "Short arrives",
        timeToCreditsSeconds: HOURS,
      });

      expect(await shownOn(userId, DAY_1)).toEqual(["TASTE:Lead"]);
      expect(await shownOn(userId, DAY_2)).toEqual([
        "TASTE:Lead",
        "SHORT:Short arrives",
      ]);
    });
  });

  describe("given a kind that was not shown, and its sibling's game removed", () => {
    it("still does not fill in the missing kind", async () => {
      const { userId, items } = await seedBacklog({
        taste: ["First", "Second"],
      });
      await shownOn(userId, DAY_1);
      await seedLibraryGame(db.prisma, {
        userId,
        title: "Short arrives",
        timeToCreditsSeconds: HOURS,
      });

      await db.prisma.libraryItem.delete({
        where: { id: items.get("First")! },
      });

      expect(await shownOn(userId, DAY_1)).toEqual(["TASTE:Second"]);
    });
  });
});

describe("a replacement uses its turn", () => {
  describe("given a replacement that was shown, then the original came back", () => {
    it("is not first in line the next day", async () => {
      const { userId, items } = await seedBacklog({
        taste: ["First", "Second", "Third"],
      });
      await shownOn(userId, DAY_1);
      await changeItem(items.get("First")!, { status: "PLAYING" });
      expect(await shownOn(userId, DAY_1)).toEqual(["TASTE:Second"]);
      await changeItem(items.get("First")!, { status: "WANT" });

      expect(await shownOn(userId, DAY_2)).toEqual(["TASTE:Third"]);
      expect(await shownOn(userId, DAY_3)).toEqual(["TASTE:First"]);
    });
  });
});
