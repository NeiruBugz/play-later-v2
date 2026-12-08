import { describe, expect, it } from "vitest";

import type { ActivityEvent } from "./activity-events";
import { buildGotyCandidates } from "./build-goty-candidates";
import type { YearReviewContentV1 } from "./year-review-content";

type Months = YearReviewContentV1["months"];

function started(gameKey: string, localDay: string): ActivityEvent {
  return {
    kind: "started",
    gameKey,
    localDay,
    localMonth: Number(localDay.slice(5, 7)),
  };
}

function monthOf(month: number, gameKeys: string[]): Months[number] {
  return {
    month,
    rows: gameKeys.map((gameKey) => ({ gameKey, parts: [], notes: [] })),
  };
}

describe("buildGotyCandidates", () => {
  describe("given games with activity on different days", () => {
    it("lists them in the order of their first activity", () => {
      const events = [
        started("lib:a", "2026-02-01"),
        started("lib:b", "2026-03-01"),
        started("steam:7", "2026-04-01"),
      ];
      const months = [
        monthOf(2, ["lib:a"]),
        monthOf(3, ["lib:b"]),
        monthOf(4, ["steam:7"]),
      ];

      expect(buildGotyCandidates(months, events)).toEqual([
        "lib:a",
        "lib:b",
        "steam:7",
      ]);
    });
  });

  describe("given a game with activity in several months", () => {
    it("lists it once, at its first activity", () => {
      const events = [
        started("lib:a", "2026-02-01"),
        started("lib:b", "2026-03-01"),
        started("lib:a", "2026-05-01"),
      ];
      const months = [
        monthOf(2, ["lib:a"]),
        monthOf(3, ["lib:b"]),
        monthOf(5, ["lib:a"]),
      ];

      expect(buildGotyCandidates(months, events)).toEqual(["lib:a", "lib:b"]);
    });
  });

  describe("given a game that was only carried over", () => {
    it("lists it after the games with activity", () => {
      const events = [started("lib:a", "2026-06-01")];
      const months = [monthOf(1, ["lib:carried"]), monthOf(6, ["lib:a"])];

      expect(buildGotyCandidates(months, events)).toEqual([
        "lib:a",
        "lib:carried",
      ]);
    });
  });

  describe("given an event for a game with no month row", () => {
    it("leaves it out: only month-by-month games are candidates", () => {
      const events = [
        started("lib:ghost", "2026-01-01"),
        started("lib:a", "2026-02-01"),
      ];
      const months = [monthOf(2, ["lib:a"])];

      expect(buildGotyCandidates(months, events)).toEqual(["lib:a"]);
    });
  });

  describe("given no activity", () => {
    it("has no candidates", () => {
      expect(buildGotyCandidates([], [])).toEqual([]);
    });
  });
});
