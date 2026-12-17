import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { findFollowedCandidate } from "@/entities/suggestion/api/find-followed-candidate.server";
import { resolveHomeSuggestions } from "@/entities/suggestion/api/resolve-home-suggestions.server";

import { createGame, createLibraryItem } from "../../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import { seedLibraryGame, seedPerson, seedTasteUser } from "./seed.ts";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("suggestion-followed");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

const TODAY = "2026-12-15";
const DAY_MS = 24 * 60 * 60 * 1000;
const TODAY_START_MS = Date.parse(`${TODAY}T00:00:00Z`);
const WINDOW_START_MS = TODAY_START_MS - 90 * DAY_MS;

const daysBeforeToday = (days: number) =>
  new Date(TODAY_START_MS - days * DAY_MS + 12 * 60 * 60 * 1000);

type Followee = { id: string; username: string | null };

async function seedFollowee(
  followerId: string,
  options: {
    name?: string | null;
    username?: string | null;
    isPublicProfile?: boolean;
    follows?: boolean;
  } = {}
): Promise<Followee> {
  const { isPublicProfile = true, follows = true } = options;
  const person = await seedPerson(db.prisma);
  const username =
    typeof options.username === "string"
      ? `${options.username}-${person.id}`
      : "username" in options
        ? null
        : person.username;
  await db.prisma.user.update({
    where: { id: person.id },
    data: {
      isPublicProfile,
      ...("name" in options ? { name: options.name } : {}),
      ...("username" in options
        ? { username, usernameNormalized: username?.toLowerCase() ?? null }
        : {}),
    },
  });
  if (follows) {
    await db.prisma.follow.create({
      data: { followerId, followingId: person.id },
    });
  }
  return { id: person.id, username };
}

async function seedBacklogGame(userId: string) {
  const game = await createGame(db.prisma, {
    title: "Shared Game",
    releaseDate: new Date("2020-01-01T00:00:00Z"),
    releaseDatePrecision: "DAY",
  });
  const item = await createLibraryItem(db.prisma, {
    userId,
    gameId: game.id,
    status: "WANT",
  });
  return { game, item };
}

function followeePlays(
  followee: Followee,
  gameId: string,
  options: {
    status?: "PLAYING" | "DONE" | "WANT";
    changedAt?: Date | null;
    createdAt?: Date;
    rating?: number;
  } = {}
) {
  const { status = "PLAYING", changedAt = null, rating, createdAt } = options;
  return createLibraryItem(db.prisma, {
    userId: followee.id,
    gameId,
    status,
    statusChangedAt: changedAt,
    ...(rating !== undefined ? { rating } : {}),
    ...(createdAt ? { createdAt } : {}),
  });
}

async function setup() {
  const viewer = await seedPerson(db.prisma);
  const { game, item } = await seedBacklogGame(viewer.id);
  return { viewerId: viewer.id, game, item };
}

function findFollowed(userId: string, excludedLibraryItemIds: number[] = []) {
  return db.prisma.$transaction((tx) =>
    findFollowedCandidate(tx, { userId, today: TODAY, excludedLibraryItemIds })
  );
}

describe("findFollowedCandidate wording", () => {
  describe("given a followee who started the game 10 days ago", () => {
    it("reports the person and PLAYING", async () => {
      const { viewerId, game, item } = await setup();
      const alex = await seedFollowee(viewerId, { name: "Alex" });
      await followeePlays(alex, game.id, {
        status: "PLAYING",
        changedAt: daysBeforeToday(10),
      });

      const suggestion = await findFollowed(viewerId);

      expect(suggestion?.libraryItemId).toBe(item.id);
      expect(suggestion?.kind).toBe("FOLLOWED");
      expect(suggestion?.reason).toEqual({
        kind: "FOLLOWED",
        personName: "Alex",
        personStatus: "PLAYING",
      });
    });
  });

  describe("given a followee who finished the game 20 days ago", () => {
    it("reports the person and DONE", async () => {
      const { viewerId, game } = await setup();
      const alex = await seedFollowee(viewerId, { name: "Alex" });
      await followeePlays(alex, game.id, {
        status: "DONE",
        changedAt: daysBeforeToday(20),
      });

      const suggestion = await findFollowed(viewerId);

      expect(suggestion?.reason).toEqual({
        kind: "FOLLOWED",
        personName: "Alex",
        personStatus: "DONE",
      });
    });
  });
});

describe("findFollowedCandidate window", () => {
  it.each([
    {
      name: "120 days ago",
      changedAtMs: TODAY_START_MS - 120 * DAY_MS,
      shown: false,
    },
    {
      name: "one second before the 90-day cutoff",
      changedAtMs: WINDOW_START_MS - 1000,
      shown: false,
    },
    {
      name: "exactly at the 90-day cutoff",
      changedAtMs: WINDOW_START_MS,
      shown: true,
    },
    {
      name: "89 days ago",
      changedAtMs: TODAY_START_MS - 89 * DAY_MS,
      shown: true,
    },
  ])(
    "given a status change $name, shown is $shown",
    async ({ changedAtMs, shown }) => {
      const { viewerId, game } = await setup();
      const alex = await seedFollowee(viewerId, { name: "Alex" });
      await followeePlays(alex, game.id, {
        status: "DONE",
        changedAt: new Date(changedAtMs),
      });

      expect((await findFollowed(viewerId)) !== null).toBe(shown);
    }
  );

  describe("given a followee item with no status change time", () => {
    it.each([
      { name: "added 10 days ago", addedDaysAgo: 10, shown: true },
      { name: "added 120 days ago", addedDaysAgo: 120, shown: false },
    ])("falls back to when it was $name", async ({ addedDaysAgo, shown }) => {
      const { viewerId, game } = await setup();
      const alex = await seedFollowee(viewerId, { name: "Alex" });
      await followeePlays(alex, game.id, {
        status: "PLAYING",
        changedAt: null,
        createdAt: daysBeforeToday(addedDaysAgo),
      });

      expect((await findFollowed(viewerId)) !== null).toBe(shown);
    });
  });
});

describe("findFollowedCandidate who counts", () => {
  it("excludes a followee with a private profile", async () => {
    const { viewerId, game } = await setup();
    const hidden = await seedFollowee(viewerId, {
      name: "Hidden",
      isPublicProfile: false,
    });
    await followeePlays(hidden, game.id, { changedAt: daysBeforeToday(5) });

    expect(await findFollowed(viewerId)).toBeNull();
  });

  it("excludes a public person the user does not follow", async () => {
    const { viewerId, game } = await setup();
    const stranger = await seedFollowee(viewerId, {
      name: "Stranger",
      follows: false,
    });
    await followeePlays(stranger, game.id, { changedAt: daysBeforeToday(5) });

    expect(await findFollowed(viewerId)).toBeNull();
  });

  it("excludes a followee who only wants the game", async () => {
    const { viewerId, game } = await setup();
    const alex = await seedFollowee(viewerId, { name: "Alex" });
    await followeePlays(alex, game.id, {
      status: "WANT",
      changedAt: daysBeforeToday(5),
    });

    expect(await findFollowed(viewerId)).toBeNull();
  });

  it("ignores people that only other users follow", async () => {
    const { viewerId, game } = await setup();
    const otherViewer = await seedPerson(db.prisma);
    const alex = await seedFollowee(otherViewer.id, { name: "Alex" });
    await followeePlays(alex, game.id, { changedAt: daysBeforeToday(5) });

    expect(await findFollowed(viewerId)).toBeNull();
  });

  it("honours the exclusion list", async () => {
    const { viewerId, game, item } = await setup();
    const alex = await seedFollowee(viewerId, { name: "Alex" });
    await followeePlays(alex, game.id, { changedAt: daysBeforeToday(5) });

    expect(await findFollowed(viewerId, [item.id])).toBeNull();
  });

  describe("given several followees on the same game", () => {
    it("names the one whose status changed last", async () => {
      const { viewerId, game } = await setup();
      const older = await seedFollowee(viewerId, { name: "Older" });
      const newest = await seedFollowee(viewerId, { name: "Newest" });
      const oldest = await seedFollowee(viewerId, { name: "Oldest" });
      await followeePlays(older, game.id, {
        status: "DONE",
        changedAt: daysBeforeToday(30),
      });
      await followeePlays(newest, game.id, {
        status: "PLAYING",
        changedAt: daysBeforeToday(3),
      });
      await followeePlays(oldest, game.id, {
        status: "DONE",
        changedAt: daysBeforeToday(60),
      });

      const suggestion = await findFollowed(viewerId);

      expect(suggestion?.reason).toEqual({
        kind: "FOLLOWED",
        personName: "Newest",
        personStatus: "PLAYING",
      });
    });

    it("breaks a tie on the same instant the same way every time", async () => {
      const { viewerId, game } = await setup();
      const first = await seedFollowee(viewerId, { name: "First" });
      const second = await seedFollowee(viewerId, { name: "Second" });
      const sameInstant = daysBeforeToday(7);
      await followeePlays(first, game.id, { changedAt: sameInstant });
      await followeePlays(second, game.id, { changedAt: sameInstant });

      const names = [];
      for (let attempt = 0; attempt < 3; attempt++) {
        const suggestion = await findFollowed(viewerId);
        names.push(
          suggestion?.reason.kind === "FOLLOWED"
            ? suggestion.reason.personName
            : null
        );
      }

      expect(names).toEqual(["Second", "Second", "Second"]);
    });

    it("skips a newer followee who has no usable name", async () => {
      const { viewerId, game } = await setup();
      const nameless = await seedFollowee(viewerId, {
        name: null,
        username: null,
      });
      const alex = await seedFollowee(viewerId, { name: "Alex" });
      await followeePlays(nameless, game.id, { changedAt: daysBeforeToday(1) });
      await followeePlays(alex, game.id, { changedAt: daysBeforeToday(20) });

      const suggestion = await findFollowed(viewerId);

      expect(suggestion?.reason).toMatchObject({ personName: "Alex" });
    });
  });
});

describe("findFollowedCandidate person name", () => {
  it.each([
    {
      why: "is the profile name, trimmed",
      person: { name: "  Alex  ", username: "alexplays" },
      expected: "Alex",
    },
    {
      why: "falls back to the username when the name is blank",
      person: { name: "   ", username: "alexplays" },
      expected: "username",
    },
    {
      why: "falls back to the username when the name is empty",
      person: { name: "", username: "alexplays" },
      expected: "username",
    },
    {
      why: "falls back to the username when there is no name",
      person: { name: null, username: "alexplays" },
      expected: "username",
    },
    {
      why: "never shows an email-shaped name",
      person: { name: "alex@example.com", username: "alexplays" },
      expected: "username",
    },
  ])("$why", async ({ person, expected }) => {
    const { viewerId, game } = await setup();
    const alex = await seedFollowee(viewerId, person);
    await followeePlays(alex, game.id, { changedAt: daysBeforeToday(5) });

    const suggestion = await findFollowed(viewerId);

    expect(suggestion?.reason).toMatchObject({
      personName: expected === "username" ? alex.username : expected,
    });
  });

  it.each([
    { name: null, username: null },
    { name: "", username: null },
    { name: "alex@example.com", username: null },
  ])("gives no suggestion when nothing usable is left: %j", async (person) => {
    const { viewerId, game } = await setup();
    const alex = await seedFollowee(viewerId, person);
    await followeePlays(alex, game.id, { changedAt: daysBeforeToday(5) });

    expect(await findFollowed(viewerId)).toBeNull();
  });
});

describe("findFollowedCandidate privacy of the response", () => {
  it("carries only the game and the person's name and status", async () => {
    const { viewerId, game } = await setup();
    const alex = await seedFollowee(viewerId, { name: "Alex" });
    await followeePlays(alex, game.id, {
      status: "DONE",
      changedAt: daysBeforeToday(5),
      rating: 10,
    });
    await db.prisma.libraryItem.updateMany({
      where: { userId: alex.id },
      data: { doneOutcome: "FINISHED" },
    });

    const suggestion = await findFollowed(viewerId);

    expect(Object.keys(suggestion!).sort()).toEqual(
      ["game", "kind", "libraryItemId", "reason"].sort()
    );
    expect(Object.keys(suggestion!.game).sort()).toEqual(
      ["coverImage", "slug", "timeToCreditsSeconds", "title"].sort()
    );
    expect(Object.keys(suggestion!.reason).sort()).toEqual(
      ["kind", "personName", "personStatus"].sort()
    );
    expect(JSON.stringify(suggestion)).not.toMatch(
      /rating|doneOutcome|isOwned|@/
    );
  });
});

describe("resolveHomeSuggestions with followed people", () => {
  describe("given a game that qualifies for both taste and followed", () => {
    it("appears once, as taste", async () => {
      const { userId, genre } = await seedTasteUser(db.prisma);
      const { game } = await seedLibraryGame(db.prisma, {
        userId,
        genreIds: [genre.id],
        title: "Both Kinds",
      });
      const alex = await seedFollowee(userId, { name: "Alex" });
      await followeePlays(alex, game.id, { changedAt: daysBeforeToday(5) });

      const suggestions = await resolveHomeSuggestions(userId, TODAY);

      expect(suggestions.map(({ kind, game }) => [kind, game.title])).toEqual([
        ["TASTE", "Both Kinds"],
      ]);
    });

    it("leaves a different followed game to the followed kind", async () => {
      const { userId, genre } = await seedTasteUser(db.prisma);
      const both = await seedLibraryGame(db.prisma, {
        userId,
        genreIds: [genre.id],
        title: "Both Kinds",
        libraryItem: { createdAt: new Date("2026-01-01T00:00:00Z") },
      });
      const followedOnly = await seedLibraryGame(db.prisma, {
        userId,
        title: "Followed Only",
        libraryItem: { createdAt: new Date("2026-01-02T00:00:00Z") },
      });
      const alex = await seedFollowee(userId, { name: "Alex" });
      await followeePlays(alex, both.game.id, {
        changedAt: daysBeforeToday(5),
      });
      await followeePlays(alex, followedOnly.game.id, {
        status: "DONE",
        changedAt: daysBeforeToday(8),
      });

      const suggestions = await resolveHomeSuggestions(userId, TODAY);

      expect(suggestions.map(({ kind, game }) => [kind, game.title])).toEqual([
        ["TASTE", "Both Kinds"],
        ["FOLLOWED", "Followed Only"],
      ]);
    });
  });

  describe("given only a followed game", () => {
    it("shows the section with the followed suggestion", async () => {
      const { viewerId, game } = await setup();
      const alex = await seedFollowee(viewerId, { name: "Alex" });
      await followeePlays(alex, game.id, {
        status: "DONE",
        changedAt: daysBeforeToday(20),
      });

      const suggestions = await resolveHomeSuggestions(viewerId, TODAY);

      expect(suggestions.map(({ reason }) => reason)).toEqual([
        { kind: "FOLLOWED", personName: "Alex", personStatus: "DONE" },
      ]);
    });

    it("stays the same on a second visit the same day", async () => {
      const { viewerId, game } = await setup();
      const alex = await seedFollowee(viewerId, { name: "Alex" });
      await followeePlays(alex, game.id, { changedAt: daysBeforeToday(5) });
      const first = await resolveHomeSuggestions(viewerId, TODAY);

      const second = await resolveHomeSuggestions(viewerId, TODAY);

      expect(second).toEqual(first);
    });
  });

  describe("given the followee changes after the section was shown", () => {
    it("removes the suggestion when the followee goes private mid-day", async () => {
      const { viewerId, game } = await setup();
      const alex = await seedFollowee(viewerId, { name: "Alex" });
      await followeePlays(alex, game.id, { changedAt: daysBeforeToday(5) });
      expect(await resolveHomeSuggestions(viewerId, TODAY)).toHaveLength(1);

      await db.prisma.user.update({
        where: { id: alex.id },
        data: { isPublicProfile: false },
      });

      expect(await resolveHomeSuggestions(viewerId, TODAY)).toEqual([]);
    });

    it("removes the suggestion when the user unfollows", async () => {
      const { viewerId, game } = await setup();
      const alex = await seedFollowee(viewerId, { name: "Alex" });
      await followeePlays(alex, game.id, { changedAt: daysBeforeToday(5) });
      expect(await resolveHomeSuggestions(viewerId, TODAY)).toHaveLength(1);

      await db.prisma.follow.deleteMany({
        where: { followerId: viewerId, followingId: alex.id },
      });

      expect(await resolveHomeSuggestions(viewerId, TODAY)).toEqual([]);
    });

    it("removes the suggestion when the followee moves the game back to Want", async () => {
      const { viewerId, game } = await setup();
      const alex = await seedFollowee(viewerId, { name: "Alex" });
      const alexItem = await followeePlays(alex, game.id, {
        changedAt: daysBeforeToday(5),
      });
      expect(await resolveHomeSuggestions(viewerId, TODAY)).toHaveLength(1);

      await db.prisma.libraryItem.update({
        where: { id: alexItem.id },
        data: { status: "WANT" },
      });

      expect(await resolveHomeSuggestions(viewerId, TODAY)).toEqual([]);
    });

    it("keeps the suggestion with the new name when the followee renames", async () => {
      const { viewerId, game } = await setup();
      const alex = await seedFollowee(viewerId, { name: "Alex" });
      await followeePlays(alex, game.id, { changedAt: daysBeforeToday(5) });
      await resolveHomeSuggestions(viewerId, TODAY);

      await db.prisma.user.update({
        where: { id: alex.id },
        data: { name: "Alexandra" },
      });

      const [suggestion] = await resolveHomeSuggestions(viewerId, TODAY);
      expect(suggestion?.reason).toMatchObject({ personName: "Alexandra" });
    });
  });
});
