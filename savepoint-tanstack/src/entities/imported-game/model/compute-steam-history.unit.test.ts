import { describe, expect, it } from "vitest";

import {
  computeSteamHistory,
  STEAM_LAST_PLAYED_FLOOR,
  type SteamBaselineRow,
} from "./compute-steam-history";
import type { SteamImportedGameInput } from "./types";

function incomingGame(
  overrides: Partial<SteamImportedGameInput> & { storefrontGameId: string }
): SteamImportedGameInput {
  return {
    name: `Game ${overrides.storefrontGameId}`,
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

function baselineRow(
  overrides: Partial<SteamBaselineRow> & { storefrontGameId: string }
): SteamBaselineRow {
  return { playtime: 0, lastPlayedAt: null, ...overrides };
}

const JUN_10 = new Date("2026-06-10T12:00:00.000Z");
const JUL_01 = new Date("2026-07-01T12:00:00.000Z");
const BEFORE_FLOOR = new Date("2025-12-30T23:59:59.000Z");

describe("computeSteamHistory", () => {
  describe("given no earlier recorded sync for the Steam account", () => {
    const hasPriorRecordedSync = false;

    it("records no playtime delta, even for a game already in the baseline", () => {
      const result = computeSteamHistory(
        [baselineRow({ storefrontGameId: "10", playtime: 100 })],
        [incomingGame({ storefrontGameId: "10", playtime: 6000 })],
        hasPriorRecordedSync
      );

      expect(result.playtimeDeltas).toEqual([]);
    });

    it("records no playtime delta for a game missing from the baseline", () => {
      const result = computeSteamHistory(
        [],
        [incomingGame({ storefrontGameId: "10", playtime: 300 })],
        hasPriorRecordedSync
      );

      expect(result.playtimeDeltas).toEqual([]);
    });

    it("records every last-played date at or after the floor, changed or not", () => {
      const result = computeSteamHistory(
        [baselineRow({ storefrontGameId: "10", lastPlayedAt: JUN_10 })],
        [
          incomingGame({ storefrontGameId: "10", lastPlayedAt: JUN_10 }),
          incomingGame({ storefrontGameId: "20", lastPlayedAt: JUL_01 }),
          incomingGame({
            storefrontGameId: "30",
            lastPlayedAt: STEAM_LAST_PLAYED_FLOOR,
          }),
        ],
        hasPriorRecordedSync
      );

      expect(result.lastPlayed).toEqual([
        { storefrontGameId: "10", playedAt: JUN_10 },
        { storefrontGameId: "20", playedAt: JUL_01 },
        { storefrontGameId: "30", playedAt: STEAM_LAST_PLAYED_FLOOR },
      ]);
    });

    it("skips last-played dates before the floor and games never played", () => {
      const result = computeSteamHistory(
        [],
        [
          incomingGame({ storefrontGameId: "10", lastPlayedAt: BEFORE_FLOOR }),
          incomingGame({ storefrontGameId: "20", lastPlayedAt: null }),
        ],
        hasPriorRecordedSync
      );

      expect(result.lastPlayed).toEqual([]);
    });
  });

  describe("given an earlier recorded sync for the Steam account", () => {
    const hasPriorRecordedSync = true;

    describe.each([
      {
        case: "a game in the baseline that gained playtime",
        baselinePlaytime: 6000,
        incomingPlaytime: 6720,
        expectedMinutes: 720,
      },
      {
        case: "a game in the baseline with unchanged playtime",
        baselinePlaytime: 6000,
        incomingPlaytime: 6000,
        expectedMinutes: null,
      },
      {
        case: "a game in the baseline whose playtime decreased",
        baselinePlaytime: 6000,
        incomingPlaytime: 5400,
        expectedMinutes: null,
      },
      {
        case: "a game in the baseline with null playtime (counted as zero)",
        baselinePlaytime: null,
        incomingPlaytime: 90,
        expectedMinutes: 90,
      },
    ])("$case", ({ baselinePlaytime, incomingPlaytime, expectedMinutes }) => {
      it(`records ${expectedMinutes === null ? "no delta" : `a ${expectedMinutes} minute delta`}`, () => {
        const result = computeSteamHistory(
          [baselineRow({ storefrontGameId: "10", playtime: baselinePlaytime })],
          [
            incomingGame({
              storefrontGameId: "10",
              playtime: incomingPlaytime,
            }),
          ],
          hasPriorRecordedSync
        );

        expect(result.playtimeDeltas).toEqual(
          expectedMinutes === null
            ? []
            : [{ storefrontGameId: "10", minutes: expectedMinutes }]
        );
      });
    });

    it("records the full playtime for a game missing from the baseline", () => {
      const result = computeSteamHistory(
        [baselineRow({ storefrontGameId: "10", playtime: 50 })],
        [incomingGame({ storefrontGameId: "20", playtime: 300 })],
        hasPriorRecordedSync
      );

      expect(result.playtimeDeltas).toEqual([
        { storefrontGameId: "20", minutes: 300 },
      ]);
    });

    it("records no delta for a new game with zero playtime", () => {
      const result = computeSteamHistory(
        [],
        [incomingGame({ storefrontGameId: "20", playtime: 0 })],
        hasPriorRecordedSync
      );

      expect(result.playtimeDeltas).toEqual([]);
    });

    it("never emits a zero or negative delta", () => {
      const result = computeSteamHistory(
        [
          baselineRow({ storefrontGameId: "10", playtime: 100 }),
          baselineRow({ storefrontGameId: "20", playtime: 100 }),
        ],
        [
          incomingGame({ storefrontGameId: "10", playtime: 40 }),
          incomingGame({ storefrontGameId: "20", playtime: 100 }),
          incomingGame({ storefrontGameId: "30", playtime: 0 }),
        ],
        hasPriorRecordedSync
      );

      expect(result.playtimeDeltas.every((delta) => delta.minutes > 0)).toBe(
        true
      );
    });

    it("records a last-played date that changed since the baseline", () => {
      const result = computeSteamHistory(
        [baselineRow({ storefrontGameId: "10", lastPlayedAt: JUN_10 })],
        [incomingGame({ storefrontGameId: "10", lastPlayedAt: JUL_01 })],
        hasPriorRecordedSync
      );

      expect(result.lastPlayed).toEqual([
        { storefrontGameId: "10", playedAt: JUL_01 },
      ]);
    });

    it("records a last-played date for a baseline game that had none", () => {
      const result = computeSteamHistory(
        [baselineRow({ storefrontGameId: "10", lastPlayedAt: null })],
        [incomingGame({ storefrontGameId: "10", lastPlayedAt: JUL_01 })],
        hasPriorRecordedSync
      );

      expect(result.lastPlayed).toEqual([
        { storefrontGameId: "10", playedAt: JUL_01 },
      ]);
    });

    it("skips a last-played date that did not change", () => {
      const result = computeSteamHistory(
        [baselineRow({ storefrontGameId: "10", lastPlayedAt: JUN_10 })],
        [incomingGame({ storefrontGameId: "10", lastPlayedAt: JUN_10 })],
        hasPriorRecordedSync
      );

      expect(result.lastPlayed).toEqual([]);
    });

    it("records the last-played date of a game missing from the baseline", () => {
      const result = computeSteamHistory(
        [],
        [incomingGame({ storefrontGameId: "20", lastPlayedAt: JUL_01 })],
        hasPriorRecordedSync
      );

      expect(result.lastPlayed).toEqual([
        { storefrontGameId: "20", playedAt: JUL_01 },
      ]);
    });

    it("skips a changed last-played date before the floor", () => {
      const result = computeSteamHistory(
        [baselineRow({ storefrontGameId: "10", lastPlayedAt: null })],
        [incomingGame({ storefrontGameId: "10", lastPlayedAt: BEFORE_FLOOR })],
        hasPriorRecordedSync
      );

      expect(result.lastPlayed).toEqual([]);
    });

    it("counts a duplicated appid in the payload once, the last entry winning", () => {
      const result = computeSteamHistory(
        [],
        [
          incomingGame({ storefrontGameId: "20", playtime: 10 }),
          incomingGame({ storefrontGameId: "20", playtime: 30 }),
        ],
        hasPriorRecordedSync
      );

      expect(result.playtimeDeltas).toEqual([
        { storefrontGameId: "20", minutes: 30 },
      ]);
    });
  });

  describe("given the account changed since the last recorded sync", () => {
    it("is a first sync: the caller passes no prior sync, so a populated baseline yields no delta", () => {
      const hasPriorRecordedSyncForNewAccount = false;

      const result = computeSteamHistory(
        [baselineRow({ storefrontGameId: "10", playtime: 100 })],
        [incomingGame({ storefrontGameId: "10", playtime: 9000 })],
        hasPriorRecordedSyncForNewAccount
      );

      expect(result.playtimeDeltas).toEqual([]);
    });
  });
});
