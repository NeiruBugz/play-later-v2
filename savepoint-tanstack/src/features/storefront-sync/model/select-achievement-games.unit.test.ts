import { describe, expect, it } from "vitest";

import {
  MAX_ACHIEVEMENT_GAMES_PER_SYNC,
  selectAchievementGames,
} from "./select-achievement-games";

const NOW = new Date("2026-08-01T00:00:00.000Z");
const base = {
  deltas: [],
  lastPlayed: [],
  isFirstRecordedSync: false,
  skipGameIds: new Set<string>(),
  now: NOW,
};

describe("selectAchievementGames", () => {
  it("orders delta games by highest delta first", () => {
    const ids = selectAchievementGames({
      ...base,
      deltas: [
        { storefrontGameId: "a", minutes: 5 },
        { storefrontGameId: "b", minutes: 50 },
      ],
    });
    expect(ids).toEqual(["b", "a"]);
  });

  it("ignores last-played games after the first sync", () => {
    const ids = selectAchievementGames({
      ...base,
      lastPlayed: [
        { storefrontGameId: "a", playedAt: new Date("2026-06-01T00:00:00Z") },
      ],
    });
    expect(ids).toEqual([]);
  });

  it("adds this year's last-played games on the first sync, newest first", () => {
    const ids = selectAchievementGames({
      ...base,
      isFirstRecordedSync: true,
      lastPlayed: [
        { storefrontGameId: "old", playedAt: new Date("2026-02-01T00:00:00Z") },
        { storefrontGameId: "new", playedAt: new Date("2026-07-01T00:00:00Z") },
        {
          storefrontGameId: "last-year",
          playedAt: new Date("2025-12-31T12:00:00Z"),
        },
      ],
    });
    expect(ids).toEqual(["new", "old"]);
  });

  it("drops games with a fresh no-stats probe", () => {
    const ids = selectAchievementGames({
      ...base,
      deltas: [
        { storefrontGameId: "a", minutes: 5 },
        { storefrontGameId: "b", minutes: 50 },
      ],
      skipGameIds: new Set(["b"]),
    });
    expect(ids).toEqual(["a"]);
  });

  it("caps the list keeping the highest deltas", () => {
    const deltas = Array.from(
      { length: MAX_ACHIEVEMENT_GAMES_PER_SYNC + 10 },
      (_, index) => ({ storefrontGameId: `g${index}`, minutes: index + 1 })
    );
    const ids = selectAchievementGames({ ...base, deltas });
    expect(ids).toHaveLength(MAX_ACHIEVEMENT_GAMES_PER_SYNC);
    expect(ids[0]).toBe(`g${MAX_ACHIEVEMENT_GAMES_PER_SYNC + 9}`);
    expect(ids).not.toContain("g0");
  });
});
