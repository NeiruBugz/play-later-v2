import { resolveHomeSuggestions as resolveCore } from "@continue/core/suggestions";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { resolveHomeSuggestions } from "@/entities/suggestion/api/resolve-home-suggestions.server";

import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import {
  seedLibraryGame,
  seedPerson,
  seedTasteUser,
  snoozeUntil,
  type SeedGameOptions,
} from "./seed.ts";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("suggestion-eligibility");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

const TODAY = "2026-12-15";
const utc = (day: string) => new Date(`${day}T00:00:00Z`);

type Variation = {
  name: string;
  today?: string;
  game?: Partial<Omit<SeedGameOptions, "userId">>;
  snoozeUntilDay?: string;
};

async function suggestedTitlesFor(variation: Variation) {
  const { userId, genre } = await seedTasteUser(db.prisma);
  const { item } = await seedLibraryGame(db.prisma, {
    userId,
    genreIds: [genre.id],
    title: "Candidate",
    ...variation.game,
  });
  if (variation.snoozeUntilDay) {
    await snoozeUntil(db.prisma, item.id, variation.snoozeUntilDay);
  }
  const suggestions = await resolveHomeSuggestions(
    userId,
    variation.today ?? TODAY
  );
  return suggestions.map(({ game }) => game.title);
}

describe("backlog eligibility", () => {
  it("keeps the same owned pick and reason with a fresh turn history", async () => {
    const { userId, genre } = await seedTasteUser(db.prisma);
    const options = { userId, genreIds: [genre.id] };
    await seedLibraryGame(db.prisma, {
      ...options,
      libraryItem: { isOwned: false },
    });
    await seedLibraryGame(db.prisma, {
      ...options,
      libraryItem: { status: "PLAYING" },
    });
    const hidden = await seedLibraryGame(db.prisma, options);
    await snoozeUntil(db.prisma, hidden.item.id, "2026-12-16");
    const owned = await seedLibraryGame(db.prisma, options);

    const expectedAdapterPicks = await resolveHomeSuggestions(userId, TODAY);
    // Restore first-visit state while preserving the exact library IDs.
    await db.prisma.suggestionPick.deleteMany({
      where: { libraryItem: { userId } },
    });
    await db.prisma.suggestionDay.delete({ where: { userId } });

    const picks = await resolveCore(db.prisma, userId, TODAY);
    expect(picks.length).toBeLessThanOrEqual(3);
    expect(picks).toEqual(expectedAdapterPicks);
    expect(
      picks.map(({ libraryItemId, reason }) => ({ libraryItemId, reason }))
    ).toEqual([
      {
        libraryItemId: owned.item.id,
        reason: { kind: "TASTE", categoryName: genre.name },
      },
    ]);
  });

  describe("given a Want, owned game released in the past", () => {
    it("is suggested", async () => {
      expect(await suggestedTitlesFor({ name: "control" })).toEqual([
        "Candidate",
      ]);
    });
  });

  describe.each<Variation>([
    { name: "is Playing", game: { libraryItem: { status: "PLAYING" } } },
    { name: "is Done", game: { libraryItem: { status: "DONE" } } },
    { name: "is not owned", game: { libraryItem: { isOwned: false } } },
    { name: "is in Up Next", game: { libraryItem: { upNextPosition: 1 } } },
    {
      name: "has no release date",
      game: { releaseDate: null, releaseDatePrecision: null },
    },
    {
      name: "has no release date but a precision",
      game: { releaseDate: null, releaseDatePrecision: "YEAR" },
    },
    {
      name: "has a TBA release",
      game: { releaseDate: null, releaseDatePrecision: "TBA" },
    },
    {
      name: "releases today",
      game: { releaseDate: utc(TODAY), releaseDatePrecision: "DAY" },
    },
    {
      name: "releases tomorrow",
      game: { releaseDate: utc("2026-12-16"), releaseDatePrecision: "DAY" },
    },
    {
      name: "has a release month that is still running",
      game: { releaseDate: utc("2026-12-01"), releaseDatePrecision: "MONTH" },
    },
    {
      name: "has a release month ending today",
      today: "2026-12-31",
      game: { releaseDate: utc("2026-12-01"), releaseDatePrecision: "MONTH" },
    },
    {
      name: "has a release quarter that is still running",
      today: "2026-12-31",
      game: { releaseDate: utc("2026-10-01"), releaseDatePrecision: "QUARTER" },
    },
    {
      name: "has a release year that is still running",
      today: "2026-12-31",
      game: { releaseDate: utc("2026-01-01"), releaseDatePrecision: "YEAR" },
    },
    {
      name: "never had its categories fetched",
      game: { categoriesFetched: false },
    },
    { name: "is snoozed past today", snoozeUntilDay: "2026-12-16" },
  ])("given a candidate that $name", (variation) => {
    it("is not suggested", async () => {
      expect(await suggestedTitlesFor(variation)).toEqual([]);
    });
  });

  describe.each<Variation>([
    {
      name: "released yesterday",
      game: { releaseDate: utc("2026-12-14"), releaseDatePrecision: "DAY" },
    },
    {
      name: "has a release month that ended yesterday",
      today: "2027-01-01",
      game: { releaseDate: utc("2026-12-01"), releaseDatePrecision: "MONTH" },
    },
    {
      name: "has a release quarter that ended yesterday",
      today: "2027-01-01",
      game: { releaseDate: utc("2026-10-01"), releaseDatePrecision: "QUARTER" },
    },
    {
      name: "has a release year that ended yesterday",
      today: "2027-01-01",
      game: { releaseDate: utc("2026-01-01"), releaseDatePrecision: "YEAR" },
    },
    { name: "is snoozed until today", snoozeUntilDay: TODAY },
  ])("given a candidate that $name", (variation) => {
    it("is suggested", async () => {
      expect(await suggestedTitlesFor(variation)).toEqual(["Candidate"]);
    });
  });

  describe("given another person's Want game in a genre the viewer rates highly", () => {
    it("is not suggested to the viewer", async () => {
      const { userId } = await seedTasteUser(db.prisma);
      const stranger = await seedPerson(db.prisma);
      const { genre } = await seedTasteUser(db.prisma, "Platform");
      await seedLibraryGame(db.prisma, {
        userId: stranger.id,
        genreIds: [genre.id],
        title: "Not yours",
      });

      expect(await resolveHomeSuggestions(userId, TODAY)).toEqual([]);
    });
  });
});
