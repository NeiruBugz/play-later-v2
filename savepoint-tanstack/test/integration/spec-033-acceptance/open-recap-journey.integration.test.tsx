// @vitest-environment jsdom
/**
 * @spec: 033-year-in-review
 * @regression
 *
 * Functional spec 2.1, 2.4 to 2.8 and 2.11: a person's year as the app recorded
 * it, opened in December through the real page-data worker and rendered as the
 * route renders it. Every figure, month row, highlight and closing line is read
 * the way the person reads it on screen.
 */

import { screen } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { logTimeWorker } from "@/features/compose-journal-entry/api/log-time-fn.worker";

import {
  createGame,
  createLibraryItem,
  createNote,
  createPlay,
} from "../../factories/db.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import {
  createOwner,
  DECEMBER_10_2026,
  openRecap,
  seedYear2026,
  type ReadyPage,
  type SeededYear,
} from "./support.ts";
import { recapReader, renderRecap } from "./surfaces.tsx";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("spec-033-open-recap");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

describe("given a person's 2026 as the app recorded it", () => {
  let owner: Awaited<ReturnType<typeof createOwner>>;
  let seeded: SeededYear;
  let page: ReadyPage;

  beforeEach(async () => {
    owner = await createOwner(db);
    seeded = await seedYear2026(db, owner.id);
    page = await openRecap({ owner, now: DECEMBER_10_2026 });
    renderRecap(page);
  });

  describe("when they open the 2026 recap on December 10 (2.1 open recap)", () => {
    it("is an open recap", () => {
      expect(page.state).toBe("OPEN");
      expect(page.content.isOpen).toBe(true);
    });

    it("shows the sections in order, one after the other, from the opening to the note on what's counted (2.4)", () => {
      expect(recapReader.sectionHeadings()).toEqual([
        "2026 Your year in review",
        "The year in numbers",
        "The year, month by month",
        "Highlights",
        "Continue Alpha Quest in 2027?",
        "What's counted",
      ]);
    });

    it("has no year switcher while only one year is listed", () => {
      expect(page.listedYears).toEqual([2026]);
      expect(screen.queryByRole("navigation", { name: "Year" })).toBeNull();
    });
  });

  describe("the year in numbers (2.5)", () => {
    it("reads the time played from session time only, in hours and evenings", () => {
      expect(recapReader.figures()["About 8 evenings"]).toBe("14.5 h");
    });

    it("counts games played, started, done and notes, and names the busiest month", () => {
      expect(recapReader.figures()).toMatchObject({
        "games played": "3",
        started: "2",
        done: "2",
        notes: "7",
        "Busiest month": "March",
      });
    });

    it("never counts finished or let-go games, other players or games added", () => {
      const labels = Object.keys(recapReader.figures()).join(" ").toLowerCase();

      for (const forbidden of [
        "finished",
        "let go",
        "median",
        "rank",
        "players",
        "added",
      ]) {
        expect(labels).not.toContain(forbidden);
      }
      expect(recapReader.pageText()).not.toContain("2 finished");
      expect(recapReader.pageText()).not.toContain("1 let go");
    });

    it("shows no Steam figure, label or note for a person who never connected Steam (2.9)", () => {
      expect(page.content.steamConnected).toBe(false);
      expect(page.content.numbers.achievements).toBeUndefined();
      for (const steamWording of [
        "Played on Steam",
        "h on Steam",
        "achievements on Steam",
        "Steam hours are counted",
        "Sync Steam",
        "Achievements aren't shown",
      ]) {
        expect(recapReader.pageText()).not.toContain(steamWording);
      }
    });
  });

  describe("the year, month by month (2.6)", () => {
    it("shows one block per month with activity, January first, and leaves out the quiet ones", () => {
      expect(recapReader.monthNames()).toEqual([
        "January",
        "February",
        "March",
        "April",
        "May",
        "December",
      ]);
    });

    it("lists a game that was already Playing on January 1 as still playing from 2025", () => {
      expect(recapReader.month("January").lineOf("Bravo Bay")).toBe(
        "Still playing from 2025"
      );
    });

    it("then shows that game's February session with its time", () => {
      expect(recapReader.month("February").lineOf("Bravo Bay")).toBe(
        "1 session · 1.5 h"
      );
    });

    it("shows Started with the month's session on the game's first month", () => {
      expect(recapReader.month("January").lineOf("Alpha Quest")).toBe(
        "Started · 1 session · 1 h"
      );
      expect(recapReader.month("March").lineOf("Charlie Chase")).toBe(
        "Started · 1 session · 10 h"
      );
    });

    it("shows a game in every month it had activity, with its ending in its Done month only", () => {
      expect(recapReader.month("April").lineOf("Charlie Chase")).toBe(
        "Done — Finished"
      );
      expect(recapReader.month("March").text).not.toContain("Done");
      expect(recapReader.month("May").lineOf("Delta Dusk")).toBe(
        "Done — Let go"
      );
      expect(recapReader.month("December").lineOf("Alpha Quest")).toBe(
        "1 session · 2 h"
      );
    });

    it("shows a note written for a game under its month, newest first, each with its date", () => {
      const may = recapReader.month("May").text;

      expect(may).toContain("8 May");
      expect(may).toContain("20 May");
      expect(may.indexOf("Second thoughts on Echo.")).toBeLessThan(
        may.indexOf("First thoughts on Echo.")
      );
    });

    it("opens a library game's page from its title", () => {
      expect(
        recapReader.month("April").linkFor("Charlie Chase")
      ).toHaveAttribute("href", `/games/${seeded.charlie.slug}`);
    });
  });

  describe("highlights (2.7)", () => {
    it("starts the year with the earliest activity, ignoring a play carried over from 2025", () => {
      expect(screen.getByText("Your year began with")).toBeInTheDocument();
      expect(page.content.games[page.content.highlights.first!]?.title).toBe(
        "Alpha Quest"
      );
    });

    it("says Most recently, not And ended with, while the recap is open", () => {
      expect(
        screen.getByText("Most recently:", { exact: false })
      ).toBeVisible();
      expect(screen.queryByText("And ended with", { exact: false })).toBeNull();
      expect(page.content.games[page.content.highlights.last!]?.title).toBe(
        "Alpha Quest"
      );
    });

    it("gives the most evenings to the game with the most time", () => {
      expect(recapReader.highlightsText()).toContain(
        "Most eveningsCharlie Chase — About 6 evenings"
      );
    });

    it("shows what stayed with the person, with the note", () => {
      const stayed = screen.getByRole("heading", {
        name: "What stayed with you",
      });

      expect(stayed).toBeVisible();
      expect(
        screen.getAllByText("The ending stayed with me.")
      ).not.toHaveLength(0);
    });
  });

  describe("Continue into next year? (2.8)", () => {
    it("asks about the game Home would ask about, then lists the other Playing games and Up Next in order, without repeating it", () => {
      expect(recapReader.listItemsIn("Continue Alpha Quest in 2027?")).toEqual([
        "Bravo Bay Playing",
        "Foxtrot Falls Up Next",
        "Golf Grove Up Next",
      ]);
    });
  });

  describe("the note on what's counted (2.11)", () => {
    it("explains the figures and, for 2026 only, that parts of the year may be missing", () => {
      const note = recapReader.sectionText("What's counted");

      expect(note).toContain(
        "Continue? began recording play dates and endings automatically in November 2026, so parts of your 2026 may be missing."
      );
      expect(note).not.toContain("Sync Steam");
    });
  });
});

describe("given the recap is open and the person logs 2 hours for a game (2.1)", () => {
  let owner: Awaited<ReturnType<typeof createOwner>>;
  let before: ReadyPage;
  let after: ReadyPage;

  beforeEach(async () => {
    owner = await createOwner(db);
    const seeded = await seedYear2026(db, owner.id);
    before = await openRecap({ owner, now: DECEMBER_10_2026 });

    const { noteId } = await logTimeWorker(owner.id, {
      gameId: seeded.echo.id,
      playedMinutes: 120,
    });
    await db.prisma.journalEntry.update({
      where: { id: noteId },
      data: { createdAt: new Date("2026-12-09T20:00:00.000Z") },
    });
    after = await openRecap({ owner, now: DECEMBER_10_2026 });
    renderRecap(after);
  });

  it("includes the 2 hours in the year's time played when they reopen it", () => {
    expect(before.content.numbers.minutesPlayed).toBe(870);
    expect(after.content.numbers.minutesPlayed).toBe(990);
    expect(recapReader.figures()["About 9 evenings"]).toBe("16.5 h");
  });

  it("counts the game as played in the year now that it has a session", () => {
    expect(recapReader.figures()["games played"]).toBe("4");
  });
});

describe("given a session written at 23:30 on December 31, 2026 in the person's time zone (2.1)", () => {
  const LOS_ANGELES = "America/Los_Angeles";
  const SESSION_AT = new Date("2027-01-01T07:30:00.000Z");
  let ownerId: string;
  let owner: Awaited<ReturnType<typeof createOwner>>;

  beforeEach(async () => {
    owner = await createOwner(db, { timeZone: LOS_ANGELES });
    ownerId = owner.id;
    const game = await createGame(db.prisma, { title: "Late Night Lore" });
    const item = await createLibraryItem(db.prisma, {
      userId: ownerId,
      gameId: game.id,
      status: "PLAYING",
      withOpenPlay: false,
    });
    await createPlay(db.prisma, {
      libraryItemId: item.id,
      startedAt: new Date("2026-12-20T18:00:00.000Z"),
    });
    await createNote(db.prisma, {
      userId: ownerId,
      gameId: game.id,
      libraryItemId: item.id,
      playedMinutes: 90,
      createdAt: SESSION_AT,
    });
  });

  it("counts the session in 2026 while the recap is still open there", async () => {
    const page = await openRecap({
      owner,
      now: new Date("2027-01-01T07:45:00.000Z"),
      timeZone: LOS_ANGELES,
    });

    expect(page.state).toBe("OPEN");
    expect(page.content.numbers.minutesPlayed).toBe(90);
  });

  it("keeps the session in the 2026 recap once the year has closed", async () => {
    const page = await openRecap({
      owner,
      now: new Date("2027-01-10T12:00:00.000Z"),
      timeZone: LOS_ANGELES,
    });

    expect(page.state).toBe("CLOSED");
    expect(page.content.numbers.minutesPlayed).toBe(90);
  });
});
