import { describe, expect, it } from "vitest";

import { rankMostEvenings } from "./rank-most-evenings";

describe("rankMostEvenings", () => {
  it("picks the game with the most minutes", () => {
    expect(
      rankMostEvenings([
        { gameKey: "a", minutes: 60, firstActivityDay: "2026-01-01" },
        { gameKey: "b", minutes: 90, firstActivityDay: "2026-06-01" },
      ])
    ).toEqual({ gameKey: "b", minutes: 90, firstActivityDay: "2026-06-01" });
  });

  it("gives a tie to the earlier first activity whatever the input order", () => {
    const earlier = {
      gameKey: "a",
      minutes: 90,
      firstActivityDay: "2026-02-10",
    };
    const later = { gameKey: "b", minutes: 90, firstActivityDay: "2026-05-02" };

    expect(rankMostEvenings([later, earlier])).toBe(earlier);
    expect(rankMostEvenings([earlier, later])).toBe(earlier);
  });

  it("keeps the first of equal minutes and equal first-activity days", () => {
    const first = { gameKey: "a", minutes: 30, firstActivityDay: "2026-02-10" };
    const second = {
      gameKey: "b",
      minutes: 30,
      firstActivityDay: "2026-02-10",
    };

    expect(rankMostEvenings([first, second])).toBe(first);
  });

  it("returns nothing when no game has time", () => {
    expect(rankMostEvenings([])).toBeUndefined();
    expect(
      rankMostEvenings([
        { gameKey: "a", minutes: 0, firstActivityDay: "2026-02-10" },
      ])
    ).toBeUndefined();
  });
});
