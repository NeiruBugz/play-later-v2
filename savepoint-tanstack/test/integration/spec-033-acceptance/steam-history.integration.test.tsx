// @vitest-environment jsdom
/**
 * @spec: 033-year-in-review
 * @regression
 *
 * Functional spec 2.9 and 2.10 (Steam): Steam reaches the recap only through
 * syncs. Two real syncs (November 1 and December 10, 2026) are recorded through
 * recordSteamSync, then read back as the person reads them: played on Steam,
 * Steam hours from the increase between syncs, achievements by unlock date,
 * off-library games, a private game-details setting, a disconnect, and a
 * closed recap that ignores everything first synced after the year ended.
 */

import { cleanup, screen } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  insertSteamAchievementUnlocks,
  markAchievementsUnreadable,
} from "@/entities/imported-game/api/record-steam-achievements.server";
import { recordSteamSync } from "@/entities/imported-game/api/record-steam-sync.server";
import type { SteamImportedGameInput } from "@/entities/imported-game/model/types";

import {
  createGame,
  createImportedGame,
  createImportJob,
  createLibraryItem,
} from "../../factories/db.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import { at, createOwner, openRecap, type ReadyPage } from "./support.ts";
import { recapReader, renderRecap } from "./surfaces.tsx";

const STEAM_ACCOUNT = "76561198000000033";
const HOURS = 60;
const NOVEMBER_1 = at("2026-11-01T10:00:00.000");
const DECEMBER_10 = at("2026-12-10T10:00:00.000");
const DECEMBER_15 = at("2026-12-15T12:00:00.000");
const FEBRUARY_4_2027 = at("2027-02-04T10:00:00.000");
const FEBRUARY_5_2027 = at("2027-02-05T12:00:00.000");
const DECEMBER_15_2027 = at("2027-12-15T12:00:00.000");

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("spec-033-steam-history");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

function steamGame(
  storefrontGameId: string,
  overrides: Partial<SteamImportedGameInput> = {}
): SteamImportedGameInput {
  return {
    storefrontGameId,
    name: `Steam game ${storefrontGameId}`,
    playtime: 0,
    playtimeWindows: 0,
    playtimeMac: 0,
    playtimeLinux: 0,
    lastPlayedAt: null,
    imgIconUrl: null,
    imgLogoUrl: null,
    ...overrides,
  };
}

type Owner = Awaited<ReturnType<typeof createOwner>>;

async function idsOf(userId: string) {
  const [deltas, played, unlocks] = await Promise.all([
    db.prisma.steamPlaytimeDelta.findMany({ where: { userId } }),
    db.prisma.steamLastPlayed.findMany({ where: { userId } }),
    db.prisma.steamAchievementUnlock.findMany({ where: { userId } }),
  ]);
  return {
    deltas: new Set(deltas.map(({ id }) => id)),
    played: new Set(played.map(({ id }) => id)),
    unlocks: new Set(unlocks.map(({ id }) => id)),
  };
}

type SyncOnDate = {
  on: Date;
  games: SteamImportedGameInput[];
  unlocks?: { appId: string; apiName: string; unlockedAt: string }[];
  gameDetailsPublic?: boolean;
};

/**
 * One real Steam sync: the history rows it writes are dated to the sync's own
 * day, because the database stamps them with the wall clock.
 */
async function runSteamSync(owner: Owner, sync: SyncOnDate) {
  const known = await idsOf(owner.id);
  const job = await createImportJob(db.prisma, {
    userId: owner.id,
    status: "GATHERING",
    storefrontAccountId: STEAM_ACCOUNT,
    createdAt: sync.on,
  });
  await recordSteamSync(
    {
      id: job.id,
      userId: job.userId,
      storefrontAccountId: STEAM_ACCOUNT,
    },
    sync.games
  );
  for (const unlock of sync.unlocks ?? []) {
    await insertSteamAchievementUnlocks(owner.id, unlock.appId, [
      { apiName: unlock.apiName, unlockedAt: new Date(unlock.unlockedAt) },
    ]);
  }
  if (sync.gameDetailsPublic === false) {
    await markAchievementsUnreadable(job.id);
  }
  await db.prisma.importJob.update({
    where: { id: job.id },
    data: { status: "FINISHED", finishedAt: sync.on },
  });

  const after = await idsOf(owner.id);
  await db.prisma.steamPlaytimeDelta.updateMany({
    where: {
      id: { in: [...after.deltas].filter((id) => !known.deltas.has(id)) },
    },
    data: { recordedAt: sync.on },
  });
  await db.prisma.steamLastPlayed.updateMany({
    where: {
      id: { in: [...after.played].filter((id) => !known.played.has(id)) },
    },
    data: { createdAt: sync.on },
  });
  await db.prisma.steamAchievementUnlock.updateMany({
    where: {
      id: { in: [...after.unlocks].filter((id) => !known.unlocks.has(id)) },
    },
    data: { createdAt: sync.on },
  });
}

async function connectedOwnerWithLibraryGame() {
  const owner = await createOwner(db, { steamId64: STEAM_ACCOUNT });
  const libraryGame = await createGame(db.prisma, {
    title: "Steam Library Game",
  });
  await createLibraryItem(db.prisma, {
    userId: owner.id,
    gameId: libraryGame.id,
    status: "WANT",
  });
  await createImportedGame(db.prisma, {
    userId: owner.id,
    storefrontGameId: "10",
    name: "Steam Library Game (Steam name)",
    gameId: libraryGame.id,
  });
  return { owner, libraryGame };
}

const FIRST_SYNC: SyncOnDate = {
  on: NOVEMBER_1,
  games: [
    steamGame("10", {
      name: "Steam Library Game (Steam name)",
      playtime: 100 * HOURS,
      lastPlayedAt: at("2026-10-12T09:30:00.000"),
    }),
    steamGame("40", {
      name: "Offline Odyssey",
      playtime: 3 * HOURS,
      lastPlayedAt: at("2026-09-05T09:30:00.000"),
    }),
  ],
  unlocks: ["A1", "A2", "A3", "A4", "A5"].map((apiName) => ({
    appId: "10",
    apiName,
    unlockedAt: "2026-06-10T19:00:00.000Z",
  })),
};

const SECOND_SYNC: SyncOnDate = {
  on: DECEMBER_10,
  games: [
    steamGame("10", {
      name: "Steam Library Game (Steam name)",
      playtime: 112 * HOURS,
      lastPlayedAt: at("2026-12-08T21:00:00.000"),
    }),
    steamGame("40", {
      name: "Offline Odyssey",
      playtime: 3 * HOURS,
      lastPlayedAt: at("2026-09-05T09:30:00.000"),
    }),
    steamGame("50", {
      name: "Fresh Purchase",
      playtime: 5 * HOURS,
      lastPlayedAt: at("2026-12-09T21:00:00.000"),
    }),
  ],
};

describe("given Steam syncs on November 1 and December 10, 2026", () => {
  let owner: Owner;
  let libraryGame: Awaited<ReturnType<typeof createGame>>;
  let page: ReadyPage;

  beforeEach(async () => {
    ({ owner, libraryGame } = await connectedOwnerWithLibraryGame());
    await runSteamSync(owner, FIRST_SYNC);
    await runSteamSync(owner, SECOND_SYNC);
    page = await openRecap({ owner, now: DECEMBER_15 });
    renderRecap(page);
  });

  describe("when they open the open 2026 recap", () => {
    it("shows a library game last played in October under October as played on Steam", () => {
      expect(recapReader.month("October").lineOf("Steam Library Game")).toBe(
        "Played on Steam"
      );
    });

    it("counts only the 12 h increase between the two syncs, toward December", () => {
      expect(recapReader.month("December").lineOf("Steam Library Game")).toBe(
        "12 h on Steam · Played on Steam"
      );
    });

    it("counts a game missing at the first sync from zero: 5 h in December", () => {
      expect(recapReader.month("December").lineOf("Fresh Purchase")).toBe(
        "5 h on Steam · Played on Steam"
      );
    });

    it("counts nothing at the first sync: time played is the 17 h of increases, not the 100 h already there", () => {
      expect(recapReader.figures()["About 10 evenings"]).toBe("17 h");
    });

    it("counts Steam games in games played, library or not", () => {
      expect(recapReader.figures()["games played"]).toBe("3");
    });

    it("shows a Steam game outside the library under its month labelled on Steam, with no link", () => {
      const september = recapReader.month("September");

      expect(september.lineOf("Offline Odyssey")).toBe("Played on Steam");
      expect(september.linkFor("Offline Odyssey")).toBeNull();
      expect(september.text).toContain("on Steam");
    });

    it("links a library game's Steam rows to its game page", () => {
      expect(
        recapReader.month("October").linkFor("Steam Library Game")
      ).toHaveAttribute("href", `/games/${libraryGame.slug}`);
    });

    it("shows 5 achievements under the month they were unlocked and in the numbers", () => {
      expect(recapReader.month("June").lineOf("Steam Library Game")).toBe(
        "5 achievements"
      );
      expect(recapReader.figures()["achievements on Steam"]).toBe("5");
    });

    it("offers a Steam game outside the library as a game of the year", () => {
      const offered = page.content.gotyCandidates.map(
        (key) => page.content.games[key]?.title
      );

      expect(offered).toContain("Offline Odyssey");
    });

    it("explains the Steam counting in the note on what's counted", () => {
      expect(
        screen.getByText(
          "Steam hours are counted from your first sync after the year in review arrived, at the date of each sync."
        )
      ).toBeVisible();
      expect(
        screen.getByText("Sync Steam before the year ends to include December.")
      ).toBeVisible();
    });
  });

  describe("when they disconnect Steam while the recap is still open", () => {
    beforeEach(async () => {
      cleanup();
      await db.prisma.user.update({
        where: { id: owner.id },
        data: { steamId64: null },
      });
      page = await openRecap({ owner, now: DECEMBER_15 });
      renderRecap(page);
    });

    it("drops every Steam figure, label and note from the open recap", () => {
      expect(page.content.steamConnected).toBe(false);
      expect(recapReader.pageText()).not.toContain("Played on Steam");
      expect(recapReader.pageText()).not.toContain("h on Steam");
      expect(recapReader.pageText()).not.toContain("Sync Steam");
      expect(Object.keys(recapReader.figures())).toEqual([]);
    });
  });
});

describe("given the 2026 recap is closed with Steam figures in it", () => {
  let owner: Owner;
  let closed: ReadyPage;

  beforeEach(async () => {
    ({ owner } = await connectedOwnerWithLibraryGame());
    await runSteamSync(owner, FIRST_SYNC);
    await runSteamSync(owner, SECOND_SYNC);
    await runSteamSync(owner, {
      on: FEBRUARY_4_2027,
      games: [
        steamGame("10", {
          name: "Steam Library Game (Steam name)",
          playtime: 120 * HOURS,
          lastPlayedAt: at("2027-02-03T21:00:00.000"),
        }),
        steamGame("40", { name: "Offline Odyssey", playtime: 3 * HOURS }),
        steamGame("50", { name: "Fresh Purchase", playtime: 5 * HOURS }),
      ],
      unlocks: [
        {
          appId: "10",
          apiName: "LATE_ONE",
          unlockedAt: "2026-12-30T19:00:00.000Z",
        },
      ],
    });
    closed = await openRecap({ owner, now: FEBRUARY_5_2027 });
  });

  describe("when they read it after a sync in February 2027", () => {
    beforeEach(() => {
      renderRecap(closed);
    });

    it("is closed", () => {
      expect(closed.state).toBe("CLOSED");
    });

    it("keeps the December play date although the game was played again on February 3, 2027", () => {
      expect(recapReader.month("December").lineOf("Steam Library Game")).toBe(
        "12 h on Steam · Played on Steam"
      );
    });

    it("leaves out the hours and the achievement first synced after the year ended", () => {
      expect(recapReader.figures()["About 10 evenings"]).toBe("17 h");
      expect(recapReader.figures()["achievements on Steam"]).toBe("5");
      expect(recapReader.month("December").text).not.toContain("achievement");
    });
  });

  describe("when they disconnect Steam in 2027 and open the 2026 recap", () => {
    beforeEach(async () => {
      await db.prisma.user.update({
        where: { id: owner.id },
        data: { steamId64: null },
      });
      closed = await openRecap({ owner, now: FEBRUARY_5_2027 });
      renderRecap(closed);
    });

    it("still shows the Steam figures it was closed with", () => {
      expect(recapReader.figures()["About 10 evenings"]).toBe("17 h");
      expect(recapReader.month("October").lineOf("Steam Library Game")).toBe(
        "Played on Steam"
      );
    });
  });

  describe("when the 2027 recap is opened in December 2027", () => {
    beforeEach(async () => {
      renderRecap(
        await openRecap({ owner, year: "2027", now: DECEMBER_15_2027 })
      );
    });

    it("counts the 8 h increase synced in February toward February 2027, not 2026", () => {
      expect(recapReader.month("February").lineOf("Steam Library Game")).toBe(
        "8 h on Steam · Played on Steam"
      );
      expect(recapReader.figures()["About 5 evenings"]).toBe("8 h");
    });
  });
});

describe("given the person's Steam game details were private at their latest 2026 sync", () => {
  beforeEach(async () => {
    const { owner } = await connectedOwnerWithLibraryGame();
    await runSteamSync(owner, FIRST_SYNC);
    await runSteamSync(owner, { ...SECOND_SYNC, gameDetailsPublic: false });
    renderRecap(await openRecap({ owner, now: DECEMBER_15 }));
  });

  it("shows no achievements figure and says why in the note on what's counted", () => {
    expect(Object.keys(recapReader.figures())).not.toContain(
      "achievements on Steam"
    );
    expect(recapReader.pageText()).not.toContain("5 achievements");
    expect(
      screen.getByText(
        "Achievements aren't shown because your Steam game details are private."
      )
    ).toBeVisible();
  });

  it("keeps the rest of the Steam figures", () => {
    expect(recapReader.figures()["About 10 evenings"]).toBe("17 h");
  });
});
