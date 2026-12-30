import { buildYearReview as buildCoreYearReview } from "@continue/core/analytics";
import { describe, expect, it } from "vitest";

import { buildYearReview } from "./build-year-review";
import { localYearOf } from "./local-day";
import { buildNumberLabels } from "./number-labels";
import type {
  DoneFact,
  GameFact,
  NoteFact,
  PlayFact,
  SteamAchievementsFact,
  SteamFacts,
  SteamMinutesFact,
  SteamPlayedFact,
  YearFacts,
} from "./year-facts.type";
import {
  yearReviewContentSchema,
  type YearReviewContentV1,
} from "./year-review-content";

const DEFAULT_EVENING_MINUTES = 105;

const OPEN_AS_OF = new Date("2026-12-10T12:00:00Z");

function facts(partial: Partial<YearFacts> = {}): YearFacts {
  return {
    plays: [],
    doneItems: [],
    notes: [],
    continue: { playing: [], upNext: [] },
    steam: steamFacts(),
    games: {},
    ...partial,
  };
}

function steamFacts(partial: Partial<SteamFacts> = {}): SteamFacts {
  return {
    connected: false,
    played: [],
    minutes: [],
    achievements: [],
    achievementsPrivate: false,
    offLibraryTitles: {},
    ...partial,
  };
}

function steamPlayed(
  appId: string,
  month: number,
  overrides: Partial<SteamPlayedFact> = {}
): SteamPlayedFact {
  return {
    appId,
    gameId: null,
    localMonth: month,
    localDay: monthDay(month)!,
    ...overrides,
  };
}

function steamMinutes(
  appId: string,
  month: number,
  minutes: number,
  overrides: Partial<SteamMinutesFact> = {}
): SteamMinutesFact {
  return {
    appId,
    gameId: null,
    localMonth: month,
    localDay: monthDay(month)!,
    minutes,
    ...overrides,
  };
}

function steamAchievements(
  appId: string,
  month: number,
  count: number,
  overrides: Partial<SteamAchievementsFact> = {}
): SteamAchievementsFact {
  return {
    appId,
    gameId: null,
    localMonth: month,
    localDay: monthDay(month)!,
    count,
    ...overrides,
  };
}

function session(
  id: string,
  playedMinutes: number,
  localMonth = 2,
  gameId: string | null = "game-1"
): NoteFact {
  return note(id, { playedMinutes, localMonth, gameId });
}

function note(id: string, overrides: Partial<NoteFact> = {}): NoteFact {
  const localMonth = overrides.localMonth ?? 2;
  return {
    id,
    gameId: "game-1",
    localMonth,
    localDay: `2026-${String(localMonth).padStart(2, "0")}-10`,
    playedMinutes: null,
    prompt: null,
    text: "A note",
    ...overrides,
  };
}

function monthDay(month: number | null, day = 10) {
  return month === null
    ? null
    : `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function play(libraryItemId: string, overrides: Partial<PlayFact> = {}) {
  const startedLocalMonth =
    "startedLocalMonth" in overrides ? overrides.startedLocalMonth! : 3;
  return {
    libraryItemId,
    gameId: `game-of-${libraryItemId}`,
    startedInYear: true,
    startedLocalMonth,
    startedLocalDay: monthDay(startedLocalMonth),
    carriedOver: false,
    ...overrides,
  } satisfies PlayFact;
}

function carriedPlay(libraryItemId: string, gameId: string) {
  return play(libraryItemId, {
    gameId,
    startedInYear: false,
    startedLocalMonth: null,
    carriedOver: true,
  });
}

function done(libraryItemId: string, overrides: Partial<DoneFact> = {}) {
  const localMonth = overrides.localMonth ?? 4;
  return {
    libraryItemId,
    gameId: `game-of-${libraryItemId}`,
    localMonth,
    localDay: monthDay(localMonth)!,
    ending: null,
    ...overrides,
  } satisfies DoneFact;
}

function gameFact(title: string, overrides: Partial<GameFact> = {}): GameFact {
  return {
    title,
    slug: title.toLowerCase().replace(/\s+/g, "-"),
    coverImageId: null,
    tint: null,
    ...overrides,
  };
}

function monthOf(content: YearReviewContentV1, month: number) {
  return content.months.find((block) => block.month === month);
}

function rowOf(content: YearReviewContentV1, month: number, gameKey: string) {
  return monthOf(content, month)?.rows.find((row) => row.gameKey === gameKey);
}

function build(
  yearFacts: YearFacts,
  options: { eveningMinutes?: number; asOf?: Date } = {}
) {
  return buildYearReview(yearFacts, {
    year: 2026,
    timeZone: "UTC",
    eveningMinutes: options.eveningMinutes ?? DEFAULT_EVENING_MINUTES,
    asOf: options.asOf ?? OPEN_AS_OF,
  });
}

describe("buildYearReview", () => {
  describe("given sessions in the year, the time played reads", () => {
    it.each([
      {
        logged: [60, 120, 30],
        eveningMinutes: 105,
        reads: { value: "3.5 h", label: "About 2 evenings" },
      },
      {
        logged: [540],
        eveningMinutes: 180,
        reads: { value: "9 h", label: "About 3 evenings" },
      },
      {
        logged: [30],
        eveningMinutes: 105,
        reads: { value: "0.5 h", label: "Less than an evening" },
      },
    ])(
      "$reads.value over $reads.label for $logged minutes at an evening of $eveningMinutes",
      ({ logged, eveningMinutes, reads }) => {
        const content = build(
          facts({
            notes: logged.map((minutes, index) =>
              session(`s${index}`, minutes)
            ),
          }),
          { eveningMinutes }
        );

        expect(buildNumberLabels(content).timePlayed).toEqual(reads);
      }
    );

    it("keeps raw minutes, not formatted text, in the content", () => {
      const content = build(
        facts({ notes: [session("a", 60), session("b", 30)] })
      );

      expect(content.numbers.minutesPlayed).toBe(90);
    });
  });

  describe("given 4 games marked Done with mixed endings", () => {
    const content = build(
      facts({
        doneItems: [
          done("a", { ending: "FINISHED" }),
          done("b", { ending: "FINISHED" }),
          done("c", { ending: "LET_GO" }),
          done("d", { ending: null }),
        ],
      })
    );

    it('reads "4" over "done"', () => {
      expect(buildNumberLabels(content).done).toEqual({
        value: "4",
        label: "done",
      });
    });

    it("carries no finished or let-go count anywhere in the numbers or labels", () => {
      expect(
        JSON.stringify({
          numbers: content.numbers,
          labels: buildNumberLabels(content),
        })
      ).not.toMatch(/finished|let.?go/i);
    });
  });

  describe("given a game that was Done more than once in the year", () => {
    it("counts a repeated library item once", () => {
      const content = build(
        facts({
          doneItems: [
            done("a", { ending: "LET_GO", localMonth: 3 }),
            done("a", { ending: "FINISHED", localMonth: 6 }),
          ],
        })
      );

      expect(content.numbers.done).toBe(1);
    });
  });

  describe("given no game was marked Done", () => {
    const content = build(facts({ notes: [session("a", 60)] }));

    it("has no done figure", () => {
      expect(content.numbers).not.toHaveProperty("done");
    });

    it("has no done label", () => {
      expect(buildNumberLabels(content)).not.toHaveProperty("done");
    });
  });

  describe("given March and April tie for the most time played", () => {
    const march = session("march", 600, 3);
    const april = session("april", 600, 4);

    it("picks March when March comes first", () => {
      expect(build(facts({ notes: [march, april] })).numbers.busiestMonth).toBe(
        3
      );
    });

    it("picks March when April comes first", () => {
      expect(build(facts({ notes: [april, march] })).numbers.busiestMonth).toBe(
        3
      );
    });

    it('reads "Busiest month" and "March"', () => {
      expect(
        buildNumberLabels(build(facts({ notes: [april, march] }))).busiestMonth
      ).toEqual({ label: "Busiest month", value: "March" });
    });

    it("picks a later month with more time", () => {
      expect(
        build(facts({ notes: [march, april, session("more", 1, 4)] })).numbers
          .busiestMonth
      ).toBe(4);
    });
  });

  describe("given a year with no time played", () => {
    it("has no busiest month", () => {
      const content = build(facts({ notes: [note("a")] }));

      expect(content.numbers).not.toHaveProperty("busiestMonth");
      expect(content.numbers).not.toHaveProperty("minutesPlayed");
    });

    it("has no figures at all for empty facts", () => {
      expect(build(facts()).numbers).toEqual({});
    });
  });

  describe("given plays, sessions and notes", () => {
    const content = build(
      facts({
        plays: [
          play("a", { gameId: "g-a" }),
          play("b", { gameId: "g-b", startedInYear: false, carriedOver: true }),
        ],
        notes: [
          session("s1", 60, 2, "g-a"),
          session("s2", 30, 2, "g-c"),
          note("n1", { gameId: "g-a" }),
          note("n2", { gameId: null }),
        ],
      })
    );

    it("counts games played across plays and sessions, carried-over included", () => {
      expect(content.numbers.gamesPlayed).toBe(3);
    });

    it("counts only plays that began in the year as started", () => {
      expect(content.numbers.started).toBe(1);
    });

    it("counts notes with and without time", () => {
      expect(content.numbers.notes).toBe(4);
    });

    it("reads the labels", () => {
      expect(buildNumberLabels(content)).toMatchObject({
        gamesPlayed: { value: "3", label: "games played" },
        started: { value: "1", label: "started" },
        notes: { value: "4", label: "notes" },
      });
    });
  });

  describe("given a single game, play and note", () => {
    it("reads the singular labels", () => {
      const content = build(
        facts({
          plays: [play("a")],
          notes: [note("n1", { gameId: "game-of-a" })],
        })
      );

      expect(buildNumberLabels(content)).toMatchObject({
        gamesPlayed: { value: "1", label: "game played" },
        notes: { value: "1", label: "note" },
      });
    });
  });

  describe("given two plays of one library item started in the year", () => {
    it("counts the item once as started and once as played", () => {
      const content = build(
        facts({
          plays: [
            play("a", { gameId: "g-a", startedLocalMonth: 2 }),
            play("a", { gameId: "g-a", startedLocalMonth: 6 }),
          ],
        })
      );

      expect(content.numbers).toMatchObject({ started: 1, gamesPlayed: 1 });
    });
  });

  describe("given the only activity was marking one game Done straight from Want", () => {
    it("shows only the done figure", () => {
      const content = build(facts({ doneItems: [done("a")] }));

      expect(content.numbers).toEqual({ done: 1 });
      expect(buildNumberLabels(content)).toEqual({
        done: { value: "1", label: "done" },
      });
    });
  });

  describe("given any facts", () => {
    const content = build(
      facts({
        plays: [play("a")],
        doneItems: [done("a", { ending: "FINISHED" })],
        notes: [session("s1", 90)],
      })
    );

    it("never counts games added to the library", () => {
      expect(JSON.stringify(content)).not.toMatch(/added/i);
      expect(Object.keys(content.numbers).sort()).toEqual([
        "busiestMonth",
        "done",
        "gamesPlayed",
        "minutesPlayed",
        "notes",
        "started",
      ]);
    });

    it("produces content the schema accepts", () => {
      expect(yearReviewContentSchema.parse(content)).toEqual(content);
    });

    it("freezes the inputs the labels depend on", () => {
      expect(content).toMatchObject({
        v: 1,
        year: 2026,
        timeZone: "UTC",
        eveningMinutes: DEFAULT_EVENING_MINUTES,
      });
    });

    it("leaves the later-slice blocks empty", () => {
      expect(content).toMatchObject({
        steamConnected: false,
        achievementsPrivate: false,
      });
    });
  });

  describe("given the recap is built on an open or a closed date", () => {
    it("is open in December of the year", () => {
      expect(build(facts()).isOpen).toBe(true);
    });

    it("is closed at the local end of the year", () => {
      const content = buildYearReview(facts(), {
        year: 2026,
        timeZone: "Pacific/Kiritimati",
        eveningMinutes: DEFAULT_EVENING_MINUTES,
        asOf: new Date("2026-12-31T10:00:00Z"),
      });

      expect(content.isOpen).toBe(false);
    });
  });
});

describe("buildYearReview: the year month by month", () => {
  const gamesAB = {
    "g-a": gameFact("Game A"),
    "g-b": gameFact("Game B"),
  };

  describe("given a game started in March and marked Done (Finished) in April", () => {
    const content = build(
      facts({
        plays: [play("a", { gameId: "g-a", startedLocalMonth: 3 })],
        doneItems: [
          done("a", { gameId: "g-a", localMonth: 4, ending: "FINISHED" }),
        ],
        games: gamesAB,
      })
    );

    it("lists March then April", () => {
      expect(content.months.map(({ month }) => month)).toEqual([3, 4]);
    });

    it('shows only "Started" under March', () => {
      expect(rowOf(content, 3, "lib:g-a")?.parts).toEqual([
        { type: "started" },
      ]);
    });

    it('shows only "Done — Finished" under April', () => {
      expect(rowOf(content, 4, "lib:g-a")?.parts).toEqual([
        { type: "done", ending: "FINISHED" },
      ]);
    });
  });

  describe("given a game that was Done more than once for one library item", () => {
    it("shows the latest ending under its latest Done month only", () => {
      const content = build(
        facts({
          doneItems: [
            done("a", { gameId: "g-a", localMonth: 3, ending: "LET_GO" }),
            done("a", { gameId: "g-a", localMonth: 6, ending: "FINISHED" }),
          ],
          games: gamesAB,
        })
      );

      expect(content.months.map(({ month }) => month)).toEqual([6]);
      expect(rowOf(content, 6, "lib:g-a")?.parts).toEqual([
        { type: "done", ending: "FINISHED" },
      ]);
    });
  });

  describe("given a game with no ending marked Done", () => {
    it("shows a done part without an ending", () => {
      const content = build(
        facts({
          doneItems: [done("a", { gameId: "g-a", ending: null })],
          games: gamesAB,
        })
      );

      expect(rowOf(content, 4, "lib:g-a")?.parts).toEqual([
        { type: "done", ending: null },
      ]);
    });
  });

  describe("given a game Playing since 2025 with one session in February", () => {
    const content = build(
      facts({
        plays: [carriedPlay("b", "g-b")],
        notes: [session("s1", 60, 2, "g-b")],
        games: gamesAB,
      })
    );

    it('shows "Still playing from 2025" under January', () => {
      expect(rowOf(content, 1, "lib:g-b")?.parts).toEqual([
        { type: "carriedFrom", year: 2025 },
      ]);
    });

    it('shows "1 session · 1 h" under February', () => {
      expect(rowOf(content, 2, "lib:g-b")?.parts).toEqual([
        { type: "sessions", count: 1, minutes: 60 },
      ]);
    });

    it("has no other month", () => {
      expect(content.months.map(({ month }) => month)).toEqual([1, 2]);
    });
  });

  describe("given a carried-over game that also had January activity", () => {
    it("adds the carry-over to the January line", () => {
      const content = build(
        facts({
          plays: [carriedPlay("b", "g-b")],
          notes: [session("s1", 45, 1, "g-b")],
          games: gamesAB,
        })
      );

      expect(rowOf(content, 1, "lib:g-b")?.parts).toEqual([
        { type: "carriedFrom", year: 2025 },
        { type: "sessions", count: 1, minutes: 45 },
      ]);
    });
  });

  describe("given activity in no July", () => {
    it("leaves July out", () => {
      const content = build(
        facts({
          plays: [play("a", { gameId: "g-a", startedLocalMonth: 6 })],
          notes: [session("s1", 30, 8, "g-a")],
          games: gamesAB,
        })
      );

      expect(content.months.map(({ month }) => month)).toEqual([6, 8]);
    });
  });

  describe("given sessions and notes in one month", () => {
    const content = build(
      facts({
        notes: [
          session("s1", 30, 5, "g-a"),
          session("s2", 45, 5, "g-a"),
          note("n1", { gameId: "g-a", localMonth: 5 }),
          note("n2", { gameId: null, localMonth: 5 }),
        ],
        games: gamesAB,
      })
    );

    it("counts only the notes with time as sessions and sums their time", () => {
      expect(rowOf(content, 5, "lib:g-a")?.parts).toEqual([
        { type: "sessions", count: 2, minutes: 75 },
      ]);
    });

    it("leaves a note without a game out of the rows", () => {
      expect(monthOf(content, 5)?.rows).toHaveLength(1);
    });
  });

  describe("given a game whose only activity in a month was a note without time", () => {
    it("shows the game with no parts and its note", () => {
      const content = build(
        facts({
          notes: [note("n1", { gameId: "g-a", localMonth: 9 })],
          games: gamesAB,
        })
      );

      expect(rowOf(content, 9, "lib:g-a")).toEqual({
        gameKey: "lib:g-a",
        parts: [],
        notes: [{ id: "n1", localDay: "2026-09-10", text: "A note" }],
      });
    });
  });

  describe("given two notes for a game in May", () => {
    const content = build(
      facts({
        notes: [
          note("older", {
            gameId: "g-a",
            localMonth: 5,
            localDay: "2026-05-03",
            text: "First thoughts\nsecond line",
          }),
          note("newer", {
            gameId: "g-a",
            localMonth: 5,
            localDay: "2026-05-20",
            text: "Later thoughts",
          }),
        ],
        games: gamesAB,
      })
    );

    it("lists both notes under that game, newest first, with their full text and day", () => {
      expect(rowOf(content, 5, "lib:g-a")?.notes).toEqual([
        { id: "newer", localDay: "2026-05-20", text: "Later thoughts" },
        {
          id: "older",
          localDay: "2026-05-03",
          text: "First thoughts\nsecond line",
        },
      ]);
    });
  });

  describe("given two notes written on the same day", () => {
    it("lists the one written later first", () => {
      const content = build(
        facts({
          notes: [
            note("morning", { gameId: "g-a", localMonth: 5 }),
            note("evening", { gameId: "g-a", localMonth: 5 }),
          ],
          games: gamesAB,
        })
      );

      expect(rowOf(content, 5, "lib:g-a")?.notes.map(({ id }) => id)).toEqual([
        "evening",
        "morning",
      ]);
    });
  });

  describe("given two plays of one game started in the same month", () => {
    it("shows Started once", () => {
      const content = build(
        facts({
          plays: [
            play("a", { gameId: "g-a", startedLocalMonth: 3 }),
            play("a", { gameId: "g-a", startedLocalMonth: 3 }),
          ],
          games: gamesAB,
        })
      );

      expect(rowOf(content, 3, "lib:g-a")?.parts).toEqual([
        { type: "started" },
      ]);
    });
  });

  describe("given games with activity in the same month", () => {
    it("orders the rows by their first activity that month", () => {
      const content = build(
        facts({
          notes: [
            note("late", {
              gameId: "g-b",
              localMonth: 5,
              localDay: "2026-05-20",
            }),
            note("early", {
              gameId: "g-a",
              localMonth: 5,
              localDay: "2026-05-02",
            }),
          ],
          games: gamesAB,
        })
      );

      expect(monthOf(content, 5)?.rows.map(({ gameKey }) => gameKey)).toEqual([
        "lib:g-a",
        "lib:g-b",
      ]);
    });
  });

  describe("given games in the facts", () => {
    const content = build(
      facts({
        notes: [note("n1", { gameId: "g-a" }), note("n2", { gameId: "g-b" })],
        games: {
          "g-a": gameFact("Game A", {
            coverImageId:
              "https://images.igdb.com/igdb/image/upload/t_cover_big/co1.jpg",
            tint: { hue: 210, chroma: 0.04 },
          }),
          "g-b": gameFact("Game B", { coverImageId: null, tint: null }),
        },
      })
    );

    it("copies title, slug and tint, and passes the cover through unchanged", () => {
      expect(content.games["lib:g-a"]).toEqual({
        kind: "library",
        title: "Game A",
        slug: "game-a",
        coverImageId:
          "https://images.igdb.com/igdb/image/upload/t_cover_big/co1.jpg",
        tint: { hue: 210, chroma: 0.04 },
      });
    });

    it("leaves the cover out for a game without one", () => {
      expect(content.games["lib:g-b"]).not.toHaveProperty("coverImageId");
      expect(content.games["lib:g-b"]).toMatchObject({ tint: null });
    });

    it("produces content the schema accepts", () => {
      expect(yearReviewContentSchema.parse(content)).toEqual(content);
    });
  });
});

describe("buildYearReview: highlights", () => {
  const games = {
    "g-a": gameFact("Game A", { tint: { hue: 30, chroma: 0.05 } }),
    "g-b": gameFact("Game B", { tint: { hue: 200, chroma: 0.02 } }),
    "g-c": gameFact("Game C"),
  };

  describe("given the earliest activity was a session for Game A on January 4", () => {
    it("names Game A first", () => {
      const content = build(
        facts({
          notes: [
            session("s1", 60, 1, "g-a"),
            note("n1", { gameId: "g-b", localMonth: 3 }),
          ],
          games,
        })
      );

      expect(content.highlights.first).toBe("lib:g-a");
    });
  });

  describe("given Game B was Playing from 2025 and Game A had the earliest activity", () => {
    it("still names Game A first, not the carry-over", () => {
      const content = build(
        facts({
          plays: [carriedPlay("b", "g-b")],
          notes: [session("s1", 60, 1, "g-a")],
          games,
        })
      );

      expect(content.highlights.first).toBe("lib:g-a");
    });
  });

  describe("given only a carried-over game", () => {
    it("has no first or last game", () => {
      const content = build(facts({ plays: [carriedPlay("b", "g-b")], games }));

      expect(content.highlights.first).toBeUndefined();
      expect(content.highlights.last).toBeUndefined();
    });
  });

  describe("given activity of different kinds across games", () => {
    const content = build(
      facts({
        plays: [
          play("c", { gameId: "g-c", startedLocalMonth: 2 }),
          play("a", { gameId: "g-a", startedLocalMonth: 11 }),
        ],
        doneItems: [done("b", { gameId: "g-b", localMonth: 12 })],
        notes: [
          note("n1", { gameId: "g-a", localMonth: 6 }),
          note("n2", { gameId: null, localMonth: 1 }),
          note("n3", { gameId: null, localMonth: 12, localDay: "2026-12-31" }),
        ],
        games,
      })
    );

    it("takes the first from the earliest dated event, whichever kind", () => {
      expect(content.highlights.first).toBe("lib:g-c");
    });

    it("takes the last from the latest dated event, whichever kind", () => {
      expect(content.highlights.last).toBe("lib:g-b");
    });
  });

  describe("given a game started, noted and marked Done on one day", () => {
    it("ends with the game marked Done that day", () => {
      const sameDay = "2026-05-05";
      const content = build(
        facts({
          plays: [
            play("a", {
              gameId: "g-a",
              startedLocalMonth: 5,
              startedLocalDay: sameDay,
            }),
          ],
          doneItems: [
            done("b", { gameId: "g-b", localMonth: 5, localDay: sameDay }),
          ],
          notes: [
            note("n1", { gameId: "g-c", localMonth: 5, localDay: sameDay }),
          ],
          games,
        })
      );

      expect(content.highlights.first).toBe("lib:g-a");
      expect(content.highlights.last).toBe("lib:g-b");
    });
  });

  describe("given Game A and Game B share the most time played", () => {
    const sessionA = session("a", 90, 2, "g-a");
    const sessionB = session("b", 90, 5, "g-b");

    it("shows Game A, whose first activity came in February", () => {
      const content = build(facts({ notes: [sessionB, sessionA], games }));

      expect(content.highlights.mostEvenings).toEqual({
        gameKey: "lib:g-a",
        minutes: 90,
      });
    });

    it("shows the game with more time when one is ahead", () => {
      const content = build(
        facts({
          notes: [sessionA, sessionB, session("more", 1, 6, "g-b")],
          games,
        })
      );

      expect(content.highlights.mostEvenings).toEqual({
        gameKey: "lib:g-b",
        minutes: 91,
      });
    });

    it("takes the opening tint from the Most evenings game", () => {
      const content = build(facts({ notes: [sessionB, sessionA], games }));
      const gameKey = content.highlights.mostEvenings!.gameKey;

      expect(content.games[gameKey].tint).toEqual({ hue: 30, chroma: 0.05 });
    });
  });

  describe("given no time played", () => {
    it("has no Most evenings", () => {
      const content = build(
        facts({ notes: [note("n1", { gameId: "g-a" })], games })
      );

      expect(content.highlights).not.toHaveProperty("mostEvenings");
    });
  });

  describe("given 5 what-stayed-with-you notes", () => {
    const stayed = (id: string, day: string, text: string) =>
      note(id, {
        gameId: "g-a",
        localMonth: Number(day.slice(5, 7)),
        localDay: day,
        prompt: "STAYED",
        text,
      });
    const content = build(
      facts({
        notes: [
          stayed("s1", "2026-01-05", "one"),
          stayed("s4", "2026-08-05", "four"),
          stayed("s2", "2026-03-05", "two"),
          stayed("s5", "2026-11-05", "five"),
          stayed("s3", "2026-06-05", "three"),
          note("why", {
            gameId: "g-b",
            localMonth: 12,
            localDay: "2026-12-05",
            prompt: "WHY",
            text: "why",
          }),
        ],
        games,
      })
    );

    it("shows the 3 newest, newest first, with their game, day and text", () => {
      expect(content.highlights.stayedNotes).toEqual([
        { gameKey: "lib:g-a", localDay: "2026-11-05", text: "five" },
        { gameKey: "lib:g-a", localDay: "2026-08-05", text: "four" },
        { gameKey: "lib:g-a", localDay: "2026-06-05", text: "three" },
      ]);
    });
  });

  describe("given fewer than 3 what-stayed-with-you notes", () => {
    it("shows all of them, and none when there are none", () => {
      const withOne = build(
        facts({
          notes: [note("s1", { gameId: "g-a", prompt: "STAYED" })],
          games,
        })
      );

      expect(withOne.highlights.stayedNotes).toHaveLength(1);
      expect(build(facts()).highlights.stayedNotes).toEqual([]);
    });
  });
});

describe("buildYearReview: carried into next year", () => {
  function continueFact(gameId: string) {
    return { libraryItemId: `item-of-${gameId}`, gameId };
  }

  describe("given Game P Playing and Game Q then Game R in Up Next", () => {
    const content = build(
      facts({
        continue: {
          playing: [continueFact("p")],
          upNext: [continueFact("q"), continueFact("r")],
        },
      })
    );

    it("leads with Game P and shows Game Q and Game R below it", () => {
      expect(content.carried).toEqual({
        lead: "lib:p",
        leadFrom: "playing",
        playing: [],
        upNext: ["lib:q", "lib:r"],
      });
    });

    it("produces content the schema accepts", () => {
      expect(yearReviewContentSchema.parse(content)).toEqual(content);
    });
  });

  describe("given nothing Playing and Game Q then Game R in Up Next", () => {
    it("leads with Game Q and shows only Game R below it", () => {
      const content = build(
        facts({
          continue: {
            playing: [],
            upNext: [continueFact("q"), continueFact("r")],
          },
        })
      );

      expect(content.carried).toEqual({
        lead: "lib:q",
        leadFrom: "upNext",
        playing: [],
        upNext: ["lib:r"],
      });
    });
  });

  describe("given nothing Playing and Up Next empty", () => {
    it("leaves the section out", () => {
      expect(build(facts()).carried).toEqual({ playing: [], upNext: [] });
    });
  });
});

describe("buildYearReview: Steam", () => {
  const connected = (partial: Partial<SteamFacts>) =>
    steamFacts({ connected: true, ...partial });

  describe("given a library game last played on Steam in October and nothing else", () => {
    const content = build(
      facts({
        steam: connected({
          played: [steamPlayed("730", 10, { gameId: "g-1" })],
        }),
        games: { "g-1": gameFact("Library Shooter") },
      })
    );

    it('shows "Played on Steam" under October on the library row', () => {
      expect(rowOf(content, 10, "lib:g-1")?.parts).toEqual([
        { type: "steamPlayed" },
      ]);
    });

    it("counts it in games played", () => {
      expect(content.numbers.gamesPlayed).toBe(1);
    });

    it("adds no time played", () => {
      expect(content.numbers.minutesPlayed).toBeUndefined();
    });
  });

  describe("given a Steam game outside the library played in September", () => {
    const content = build(
      facts({
        steam: connected({
          played: [steamPlayed("999", 9)],
          offLibraryTitles: { "999": "Off Library Game" },
        }),
      })
    );

    it("lists it under September with its own key", () => {
      expect(rowOf(content, 9, "steam:999")?.parts).toEqual([
        { type: "steamPlayed" },
      ]);
    });

    it("describes it as a Steam game with a title, no link and no cover", () => {
      expect(content.games["steam:999"]).toEqual({
        kind: "steam",
        title: "Off Library Game",
        tint: null,
      });
    });

    it("counts it in games played", () => {
      expect(content.numbers.gamesPlayed).toBe(1);
    });
  });

  describe("given Steam hours counted in December", () => {
    const content = build(
      facts({
        steam: connected({
          minutes: [steamMinutes("730", 12, 720, { gameId: "g-1" })],
        }),
        games: { "g-1": gameFact("Library Shooter") },
      })
    );

    it('shows "X h on Steam" with the raw minutes under December', () => {
      expect(rowOf(content, 12, "lib:g-1")?.parts).toEqual([
        { type: "steamMinutes", minutes: 720 },
      ]);
    });

    it("counts the hours toward time played and the game as played", () => {
      expect(content.numbers).toMatchObject({
        minutesPlayed: 720,
        gamesPlayed: 1,
      });
    });
  });

  describe("given two syncs in one month", () => {
    it("adds their hours into one part", () => {
      const content = build(
        facts({
          steam: connected({
            minutes: [
              steamMinutes("730", 5, 60, { localDay: "2026-05-02" }),
              steamMinutes("730", 5, 90, { localDay: "2026-05-20" }),
            ],
            offLibraryTitles: { "730": "Shooter" },
          }),
        })
      );

      expect(rowOf(content, 5, "steam:730")?.parts).toEqual([
        { type: "steamMinutes", minutes: 150 },
      ]);
    });
  });

  describe("given a library game with a session, Steam hours and Steam play in one month", () => {
    const content = build(
      facts({
        plays: [play("item-1", { gameId: "g-1", startedLocalMonth: 3 })],
        notes: [session("n1", 60, 3, "g-1")],
        steam: connected({
          played: [steamPlayed("730", 3, { gameId: "g-1" })],
          minutes: [steamMinutes("730", 3, 120, { gameId: "g-1" })],
        }),
        games: { "g-1": gameFact("Library Shooter") },
      })
    );

    it("merges into one row with the parts in spec order", () => {
      expect(rowOf(content, 3, "lib:g-1")?.parts).toEqual([
        { type: "started" },
        { type: "sessions", count: 1, minutes: 60 },
        { type: "steamMinutes", minutes: 120 },
        { type: "steamPlayed" },
      ]);
      expect(
        monthOf(content, 3)?.rows.filter((row) => row.gameKey.includes("730"))
      ).toEqual([]);
    });

    it("adds session time and Steam hours together", () => {
      expect(content.numbers.minutesPlayed).toBe(180);
    });

    it("counts the game once in games played", () => {
      expect(content.numbers.gamesPlayed).toBe(1);
    });
  });

  describe("given Steam hours in a month with more time than any session month", () => {
    it("makes that month the busiest", () => {
      const content = build(
        facts({
          notes: [session("n1", 60, 3, "g-1")],
          steam: connected({
            minutes: [steamMinutes("730", 4, 90)],
            offLibraryTitles: { "730": "Shooter" },
          }),
          games: { "g-1": gameFact("A") },
        })
      );

      expect(content.numbers.busiestMonth).toBe(4);
    });

    it("gives a tie to the earlier month", () => {
      const content = build(
        facts({
          notes: [session("n1", 90, 6, "g-1")],
          steam: connected({
            minutes: [steamMinutes("730", 2, 90)],
            offLibraryTitles: { "730": "Shooter" },
          }),
          games: { "g-1": gameFact("A") },
        })
      );

      expect(content.numbers.busiestMonth).toBe(2);
    });
  });

  describe("given an off-library Steam game with more time than any logged game", () => {
    it("is the Most evenings game", () => {
      const content = build(
        facts({
          notes: [session("n1", 60, 3, "g-1")],
          steam: connected({
            minutes: [steamMinutes("730", 4, 600)],
            offLibraryTitles: { "730": "Shooter" },
          }),
          games: { "g-1": gameFact("A") },
        })
      );

      expect(content.highlights.mostEvenings).toEqual({
        gameKey: "steam:730",
        minutes: 600,
      });
    });

    it("adds Steam hours to the same game's logged time", () => {
      const content = build(
        facts({
          notes: [session("n1", 60, 3, "g-1"), session("n2", 100, 3, "g-2")],
          steam: connected({
            minutes: [steamMinutes("730", 4, 60, { gameId: "g-1" })],
          }),
          games: { "g-1": gameFact("A"), "g-2": gameFact("B") },
        })
      );

      expect(content.highlights.mostEvenings).toEqual({
        gameKey: "lib:g-1",
        minutes: 120,
      });
    });
  });

  describe("given Steam play is the earliest and the latest activity", () => {
    it("names those games as first and last", () => {
      const content = build(
        facts({
          notes: [session("n1", 60, 6, "g-1")],
          steam: connected({
            played: [
              steamPlayed("1", 1, { localDay: "2026-01-02" }),
              steamPlayed("2", 11, { localDay: "2026-11-18" }),
            ],
            offLibraryTitles: { "1": "First", "2": "Last" },
          }),
          games: { "g-1": gameFact("A") },
        })
      );

      expect(content.highlights).toMatchObject({
        first: "steam:1",
        last: "steam:2",
      });
    });
  });

  describe("given Steam is connected", () => {
    it("says so in the content, even in a year with no Steam activity", () => {
      const content = build(facts({ steam: connected({}) }));

      expect(content.steamConnected).toBe(true);
    });
  });

  describe("given Steam is not connected", () => {
    const content = build(
      facts({
        notes: [session("n1", 60, 3, "g-1")],
        games: { "g-1": gameFact("A") },
      })
    );

    it("says so in the content", () => {
      expect(content.steamConnected).toBe(false);
    });

    it("carries no Steam part and no Steam game", () => {
      expect(JSON.stringify(content)).not.toMatch(
        /steamMinutes|steamPlayed|"type":"achievements"|"achievements":|"kind":"steam"/
      );
    });
  });

  it("produces content that satisfies the schema", () => {
    const content = build(
      facts({
        steam: connected({
          played: [steamPlayed("999", 9)],
          minutes: [steamMinutes("999", 9, 30)],
          offLibraryTitles: { "999": "Off Library Game" },
        }),
      })
    );

    expect(yearReviewContentSchema.parse(content)).toEqual(content);
  });
});

describe("buildYearReview: Steam achievements", () => {
  const connected = (partial: Partial<SteamFacts>) =>
    steamFacts({ connected: true, ...partial });

  describe("given 5 achievements unlocked in a library game on June 10", () => {
    const content = build(
      facts({
        steam: connected({
          achievements: [
            steamAchievements("730", 6, 5, {
              gameId: "g-1",
              localDay: "2026-06-10",
            }),
          ],
        }),
        games: { "g-1": gameFact("Library Shooter") },
      })
    );

    it('shows "5 achievements" under June on the library row', () => {
      expect(rowOf(content, 6, "lib:g-1")?.parts).toEqual([
        { type: "achievements", count: 5 },
      ]);
    });

    it("counts them in the numbers", () => {
      expect(content.numbers.achievements).toBe(5);
    });

    it("reads the label as the spec's figure", () => {
      const labels = buildNumberLabels(content);

      expect(labels.achievements).toEqual({
        value: "5",
        label: "achievements on Steam",
      });
    });

    it("does not count the game as played or add time", () => {
      expect(content.numbers.gamesPlayed).toBeUndefined();
      expect(content.numbers.minutesPlayed).toBeUndefined();
    });

    it("is not private", () => {
      expect(content.achievementsPrivate).toBe(false);
    });
  });

  describe("given achievements on several days and games", () => {
    it("adds the days of one month on one row and every game to the figure", () => {
      const content = build(
        facts({
          steam: connected({
            achievements: [
              steamAchievements("730", 6, 2, { localDay: "2026-06-02" }),
              steamAchievements("730", 6, 3, { localDay: "2026-06-20" }),
              steamAchievements("440", 7, 4),
            ],
            offLibraryTitles: { "730": "Shooter", "440": "Hats" },
          }),
        })
      );

      expect(rowOf(content, 6, "steam:730")?.parts).toEqual([
        { type: "achievements", count: 5 },
      ]);
      expect(content.numbers.achievements).toBe(9);
    });
  });

  describe("given one achievement", () => {
    it('reads "1" over "achievement on Steam"', () => {
      const content = build(
        facts({
          steam: connected({
            achievements: [steamAchievements("730", 6, 1)],
            offLibraryTitles: { "730": "Shooter" },
          }),
        })
      );

      expect(buildNumberLabels(content).achievements).toEqual({
        value: "1",
        label: "achievement on Steam",
      });
    });
  });

  describe("given a game with Steam hours, play and achievements in one month", () => {
    it("lists the parts in spec order, achievements before done", () => {
      const content = build(
        facts({
          doneItems: [done("li-1", { gameId: "g-1", localMonth: 3 })],
          plays: [play("li-1", { gameId: "g-1", startedLocalMonth: 3 })],
          notes: [session("n1", 60, 3, "g-1")],
          steam: connected({
            played: [steamPlayed("730", 3, { gameId: "g-1" })],
            minutes: [steamMinutes("730", 3, 120, { gameId: "g-1" })],
            achievements: [steamAchievements("730", 3, 2, { gameId: "g-1" })],
          }),
          games: { "g-1": gameFact("A") },
        })
      );

      expect(rowOf(content, 3, "lib:g-1")?.parts).toEqual([
        { type: "started" },
        { type: "sessions", count: 1, minutes: 60 },
        { type: "steamMinutes", minutes: 120 },
        { type: "steamPlayed" },
        { type: "achievements", count: 2 },
        { type: "done", ending: null },
      ]);
    });
  });

  describe("given an off-library game with only achievements", () => {
    const content = build(
      facts({
        steam: connected({
          achievements: [steamAchievements("999", 9, 2)],
          offLibraryTitles: { "999": "Off Library Game" },
        }),
      })
    );

    it('lists it under September as an "on Steam" game with its Steam name', () => {
      expect(content.games["steam:999"]).toEqual({
        kind: "steam",
        title: "Off Library Game",
        tint: null,
      });
      expect(rowOf(content, 9, "steam:999")?.parts).toEqual([
        { type: "achievements", count: 2 },
      ]);
    });

    it("counts the figure but not games played", () => {
      expect(content.numbers.achievements).toBe(2);
      expect(content.numbers.gamesPlayed).toBeUndefined();
    });

    it("produces content the schema accepts", () => {
      expect(yearReviewContentSchema.parse(content)).toEqual(content);
    });
  });

  describe("given an achievement is the earliest and the latest activity", () => {
    it("names those games as first and last (an achievement is activity)", () => {
      const content = build(
        facts({
          notes: [session("n1", 60, 6, "g-1")],
          steam: connected({
            achievements: [
              steamAchievements("1", 1, 1, { localDay: "2026-01-02" }),
              steamAchievements("2", 11, 1, { localDay: "2026-11-18" }),
            ],
            offLibraryTitles: { "1": "First", "2": "Last" },
          }),
          games: { "g-1": gameFact("A") },
        })
      );

      expect(content.highlights).toMatchObject({
        first: "steam:1",
        last: "steam:2",
      });
    });
  });

  describe("given achievements were private at the latest sync of the year", () => {
    const content = build(
      facts({
        steam: connected({ achievementsPrivate: true }),
      })
    );

    it("flags it and carries no achievements figure", () => {
      expect(content.achievementsPrivate).toBe(true);
      expect(content.numbers.achievements).toBeUndefined();
      expect(buildNumberLabels(content).achievements).toBeUndefined();
    });
  });
});

describe("buildYearReview: game of the year candidates", () => {
  describe("given library and off-library Steam games with activity", () => {
    const content = build(
      facts({
        plays: [
          play("b", { gameId: "g-b", startedLocalMonth: 5 }),
          carriedPlay("c", "g-c"),
        ],
        notes: [note("n1", { gameId: "g-a", localMonth: 2 })],
        steam: steamFacts({
          connected: true,
          played: [steamPlayed("9", 3)],
          offLibraryTitles: { "9": "Steam Only" },
        }),
        games: {
          "g-a": gameFact("Game A"),
          "g-b": gameFact("Game B"),
          "g-c": gameFact("Game C"),
        },
      })
    );

    it("lists every month-by-month game in the order of first activity, carried-over last", () => {
      expect(content.gotyCandidates).toEqual([
        "lib:g-a",
        "steam:9",
        "lib:g-b",
        "lib:g-c",
      ]);
    });

    it("lists only games that have a month row", () => {
      const monthKeys = content.months.flatMap(({ rows }) =>
        rows.map(({ gameKey }) => gameKey)
      );
      expect([...content.gotyCandidates].sort()).toEqual(
        [...new Set(monthKeys)].sort()
      );
    });
  });

  describe("given no activity", () => {
    it("has no candidates", () => {
      expect(build(facts()).gotyCandidates).toEqual([]);
    });
  });
});

it("assigns the same instant to the local year", () => {
  const instant = new Date("2027-01-01T00:15:00Z");
  expect(localYearOf(instant, "America/New_York")).toBe(2026);
  expect(localYearOf(instant, "UTC")).toBe(2027);
});

it("builds the same recap through the package and the app", () => {
  const options = {
    year: 2026,
    timeZone: "UTC",
    eveningMinutes: 105,
    asOf: OPEN_AS_OF,
  };
  const fixture = () =>
    facts({ notes: [note("session", { gameId: null, playedMinutes: 30 })] });
  expect(buildCoreYearReview(fixture(), options)).toEqual(
    buildYearReview(fixture(), options)
  );
});
