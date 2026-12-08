import { describe, expect, it } from "vitest";

import { buildCarried } from "./build-carried";
import type { ContinueFact, ContinueFacts } from "./year-facts.type";

function continueFact(gameId: string): ContinueFact {
  return { libraryItemId: `item-of-${gameId}`, gameId };
}

function continueFacts(playing: string[], upNext: string[]): ContinueFacts {
  return {
    playing: playing.map(continueFact),
    upNext: upNext.map(continueFact),
  };
}

describe("buildCarried", () => {
  describe("given Game P Playing and Game Q then Game R in Up Next", () => {
    const carried = buildCarried(continueFacts(["p"], ["q", "r"]));

    it("leads with Game P", () => {
      expect(carried.lead).toBe("lib:p");
    });

    it("records that the lead came from Playing", () => {
      expect(carried.leadFrom).toBe("playing");
    });

    it("does not repeat the lead, and shows Up Next after it", () => {
      expect(carried.playing).toEqual([]);
      expect(carried.upNext).toEqual(["lib:q", "lib:r"]);
    });
  });

  describe("given several Playing games", () => {
    it("leads with the first and keeps the rest in order", () => {
      expect(buildCarried(continueFacts(["p1", "p2", "p3"], ["q"]))).toEqual({
        lead: "lib:p1",
        leadFrom: "playing",
        playing: ["lib:p2", "lib:p3"],
        upNext: ["lib:q"],
      });
    });
  });

  describe("given nothing Playing and Game Q then Game R in Up Next", () => {
    it("leads with Game Q and shows only Game R below it", () => {
      expect(buildCarried(continueFacts([], ["q", "r"]))).toEqual({
        lead: "lib:q",
        leadFrom: "upNext",
        playing: [],
        upNext: ["lib:r"],
      });
    });
  });

  describe("given only one Up Next game and nothing Playing", () => {
    it("leads with it and has nothing below", () => {
      expect(buildCarried(continueFacts([], ["q"]))).toEqual({
        lead: "lib:q",
        leadFrom: "upNext",
        playing: [],
        upNext: [],
      });
    });
  });

  describe("given nothing Playing and Up Next empty", () => {
    it("is the empty block with no lead", () => {
      const carried = buildCarried(continueFacts([], []));

      expect(carried).toEqual({ playing: [], upNext: [] });
      expect("lead" in carried).toBe(false);
      expect("leadFrom" in carried).toBe(false);
    });
  });

  describe("given a game in both Playing and Up Next", () => {
    it("shows it once, as Playing", () => {
      expect(buildCarried(continueFacts(["p1", "p2"], ["p2", "q"]))).toEqual({
        lead: "lib:p1",
        leadFrom: "playing",
        playing: ["lib:p2"],
        upNext: ["lib:q"],
      });
    });

    it("does not repeat the lead in Up Next", () => {
      expect(buildCarried(continueFacts(["p"], ["p", "q"]))).toEqual({
        lead: "lib:p",
        leadFrom: "playing",
        playing: [],
        upNext: ["lib:q"],
      });
    });
  });

  describe("given two library items of one game", () => {
    it("shows the game once", () => {
      const carried = buildCarried({
        playing: [
          { libraryItemId: "item-1", gameId: "p" },
          { libraryItemId: "item-2", gameId: "p" },
        ],
        upNext: [],
      });

      expect(carried).toEqual({
        lead: "lib:p",
        leadFrom: "playing",
        playing: [],
        upNext: [],
      });
    });
  });
});
