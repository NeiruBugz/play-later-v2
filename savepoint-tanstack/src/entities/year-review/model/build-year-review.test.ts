import { describe, expect, it } from "vitest";

import { buildYearReview } from "./build-year-review";
import { buildNumberLabels } from "./number-labels";
import type {
  DoneFact,
  NoteFact,
  PlayFact,
  YearFacts,
} from "./year-facts.type";
import { yearReviewContentSchema } from "./year-review-content";

const DEFAULT_EVENING_MINUTES = 105;

const OPEN_AS_OF = new Date("2026-12-10T12:00:00Z");

function facts(partial: Partial<YearFacts> = {}): YearFacts {
  return { plays: [], doneItems: [], notes: [], games: {}, ...partial };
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

function play(libraryItemId: string, overrides: Partial<PlayFact> = {}) {
  return {
    libraryItemId,
    gameId: `game-of-${libraryItemId}`,
    startedInYear: true,
    startedLocalMonth: 3,
    carriedOver: false,
    ...overrides,
  } satisfies PlayFact;
}

function done(libraryItemId: string, overrides: Partial<DoneFact> = {}) {
  return {
    libraryItemId,
    gameId: `game-of-${libraryItemId}`,
    localMonth: 4,
    ending: null,
    ...overrides,
  } satisfies DoneFact;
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

    it("carries no finished or let-go count anywhere in the content", () => {
      expect(JSON.stringify(content)).not.toMatch(/finished|let.?go/i);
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
        games: {},
        months: [],
        highlights: { stayedNotes: [] },
        carried: { playing: [], upNext: [] },
        gotyCandidates: [],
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
