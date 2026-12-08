import { describe, expect, it } from "vitest";

import { yearReviewContentSchema } from "./year-review-content";

const minimalContent = {
  v: 1,
  year: 2026,
  timeZone: "UTC",
  eveningMinutes: 105,
  isOpen: true,
  steamConnected: false,
  achievementsPrivate: false,
  games: {},
  numbers: {},
  months: [],
  highlights: { stayedNotes: [] },
  carried: { playing: [], upNext: [] },
  gotyCandidates: [],
};

describe("yearReviewContentSchema", () => {
  it("accepts a V1 content with every block empty", () => {
    expect(yearReviewContentSchema.parse(minimalContent)).toEqual(
      minimalContent
    );
  });

  it("accepts months with every tagged part, notes and games", () => {
    const content = {
      ...minimalContent,
      games: {
        "lib:g1": {
          kind: "library",
          title: "Game One",
          slug: "game-one",
          coverImageId: "co1",
          tint: { hue: 210, chroma: 0.03 },
        },
        "steam:620": { kind: "steam", title: "Portal 2", tint: null },
      },
      numbers: { gamesPlayed: 2, minutesPlayed: 90, busiestMonth: 3 },
      months: [
        {
          month: 3,
          rows: [
            {
              gameKey: "lib:g1",
              parts: [
                { type: "carriedFrom", year: 2025 },
                { type: "started" },
                { type: "sessions", count: 2, minutes: 90 },
                { type: "steamMinutes", minutes: 30 },
                { type: "steamPlayed" },
                { type: "achievements", count: 5 },
                { type: "done", ending: "LET_GO" },
                { type: "done", ending: null },
              ],
              notes: [{ id: "n1", localDay: "2026-03-04", text: "Full text" }],
            },
          ],
        },
      ],
      highlights: {
        first: "lib:g1",
        last: "steam:620",
        mostEvenings: { gameKey: "lib:g1", minutes: 90 },
        stayedNotes: [
          { gameKey: "lib:g1", localDay: "2026-03-04", text: "Stayed" },
        ],
      },
      carried: { lead: "lib:g1", playing: ["lib:g2"], upNext: ["lib:g3"] },
      gotyCandidates: ["lib:g1"],
    };

    expect(yearReviewContentSchema.parse(content)).toEqual(content);
  });

  it("accepts a carried block with the list its lead came from", () => {
    const content = {
      ...minimalContent,
      carried: {
        lead: "lib:g1",
        leadFrom: "upNext",
        playing: [],
        upNext: ["lib:g2"],
      },
    };

    expect(yearReviewContentSchema.parse(content)).toEqual(content);
  });

  it("accepts a frozen carried block written before leadFrom existed", () => {
    const frozen = {
      ...minimalContent,
      carried: { lead: "lib:g1", playing: ["lib:g2"], upNext: [] },
    };

    const parsed = yearReviewContentSchema.parse(frozen);

    expect(parsed).toEqual(frozen);
    expect(parsed.carried).not.toHaveProperty("leadFrom");
  });

  it("rejects a leadFrom naming an unknown list", () => {
    expect(() =>
      yearReviewContentSchema.parse({
        ...minimalContent,
        carried: {
          lead: "lib:g1",
          leadFrom: "wishlist",
          playing: [],
          upNext: [],
        },
      })
    ).toThrow();
  });

  it("rejects an unknown version", () => {
    expect(() =>
      yearReviewContentSchema.parse({ ...minimalContent, v: 2 })
    ).toThrow();
  });

  it("rejects an invalid localDay", () => {
    expect(() =>
      yearReviewContentSchema.parse({
        ...minimalContent,
        months: [
          {
            month: 1,
            rows: [
              {
                gameKey: "lib:g1",
                parts: [],
                notes: [{ id: "n1", localDay: "3 Jan", text: "x" }],
              },
            ],
          },
        ],
      })
    ).toThrow();
  });

  it("rejects a month outside 1 to 12", () => {
    expect(() =>
      yearReviewContentSchema.parse({
        ...minimalContent,
        months: [{ month: 13, rows: [] }],
      })
    ).toThrow();
  });
});
