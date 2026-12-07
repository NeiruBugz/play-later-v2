// @vitest-environment jsdom
/**
 * @spec: 033-year-in-review
 * @regression
 *
 * Functional spec 2.4, 2.5, 2.7, 2.8: years with little or odd material go
 * through the same real worker and page. Nothing is ever shown as zero, an
 * empty year says so in its own voice, and the closing section and highlights
 * follow their tie and fallback rules.
 */

import { screen } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createGame,
  createLibraryItem,
  createNote,
} from "../../factories/db.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import {
  at,
  createOwner,
  DECEMBER_10_2026,
  JANUARY_10_2027,
  openRecap,
  seedSession,
} from "./support.ts";
import { recapReader, renderRecap } from "./surfaces.tsx";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("spec-033-sparse-years");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

async function openAndRender(
  owner: Awaited<ReturnType<typeof createOwner>>,
  now: Date
) {
  const page = await openRecap({ owner, now });
  renderRecap(page);
  return page;
}

describe("given an open recap with no activity, nothing Playing and Up Next empty (2.4)", () => {
  it("shows only the opening and the fills-in-as-you-play message", async () => {
    const owner = await createOwner(db);

    await openAndRender(owner, DECEMBER_10_2026);

    expect(screen.getByText("2026")).toBeVisible();
    expect(
      screen.getByText(
        "Nothing here yet for 2026. Your year in review fills in as you play."
      )
    ).toBeVisible();
    expect(recapReader.figures()).toEqual({});
    expect(recapReader.monthNames()).toEqual([]);
    for (const heading of ["Highlights", "What's counted"]) {
      expect(screen.queryByRole("heading", { name: heading })).toBeNull();
    }
    expect(screen.queryByRole("heading", { name: /^Continue/ })).toBeNull();
    expect(screen.queryByText("Pick your game of the year")).toBeNull();
  });
});

describe("given a closed recap year that had no activity (2.4)", () => {
  it("shows the opening and 'Nothing was recorded for 2026.' with no numbers, months, highlights or note", async () => {
    const owner = await createOwner(db);

    await openAndRender(owner, JANUARY_10_2027);

    expect(screen.getByText("Nothing was recorded for 2026.")).toBeVisible();
    expect(recapReader.figures()).toEqual({});
    expect(recapReader.monthNames()).toEqual([]);
    for (const heading of ["Highlights", "What's counted"]) {
      expect(screen.queryByRole("heading", { name: heading })).toBeNull();
    }
    expect(screen.queryByText("Pick your game of the year")).toBeNull();
  });
});

describe("given the only activity was one game marked Done straight from Want (2.4, 2.5)", () => {
  it("shows the year in numbers with '1 done' and no empty-year message", async () => {
    const owner = await createOwner(db);
    const game = await createGame(db.prisma, { title: "Straight To Done" });
    await createLibraryItem(db.prisma, {
      userId: owner.id,
      gameId: game.id,
      status: "DONE",
      doneOutcome: "LET_GO",
      statusChangedAt: at("2026-08-14T18:00:00.000"),
    });

    await openAndRender(owner, DECEMBER_10_2026);

    expect(recapReader.figures()).toEqual({ done: "1" });
    expect(screen.queryByText(/^Nothing here yet/)).toBeNull();
    expect(recapReader.month("August").lineOf("Straight To Done")).toBe(
      "Done — Let go"
    );
  });
});

describe("given time logged and the person's evening length (2.5)", () => {
  async function figuresAfterLogging(
    eveningMinutes: number,
    sessions: number[]
  ) {
    const owner = await createOwner(db, { eveningMinutes });
    for (const [index, minutes] of sessions.entries()) {
      await seedSession(db, {
        userId: owner.id,
        title: `Session Game ${index}`,
        minutes,
        writtenAt: `2026-06-0${index + 1}T20:00:00.000`,
      });
    }
    await openAndRender(owner, DECEMBER_10_2026);
    return recapReader.figures();
  }

  it("reads 3 sessions of 1 h, 2 h and 30 min as 3.5 h and about 2 evenings", async () => {
    expect(await figuresAfterLogging(105, [60, 120, 30])).toMatchObject({
      "About 2 evenings": "3.5 h",
    });
  });

  it("reads 9 hours with a 3-hour evening as 9 h and about 3 evenings", async () => {
    expect(await figuresAfterLogging(180, [540])).toMatchObject({
      "About 3 evenings": "9 h",
    });
  });

  it("reads 30 minutes with the default evening as 0.5 h and less than an evening", async () => {
    expect(await figuresAfterLogging(105, [30])).toMatchObject({
      "Less than an evening": "0.5 h",
    });
  });
});

describe("given March and April each had 10 hours played and no month had more (2.5)", () => {
  it("names March as the busiest month", async () => {
    const owner = await createOwner(db);
    await seedSession(db, {
      userId: owner.id,
      title: "April Game",
      minutes: 600,
      writtenAt: "2026-04-10T20:00:00.000",
    });
    await seedSession(db, {
      userId: owner.id,
      title: "March Game",
      minutes: 600,
      writtenAt: "2026-03-10T20:00:00.000",
    });

    await openAndRender(owner, DECEMBER_10_2026);

    expect(recapReader.figures()["Busiest month"]).toBe("March");
  });
});

describe("given no game was marked Done during the year (2.5)", () => {
  it("shows no games done figure", async () => {
    const owner = await createOwner(db);
    await seedSession(db, {
      userId: owner.id,
      title: "Only Played",
      minutes: 60,
      writtenAt: "2026-06-01T20:00:00.000",
    });

    await openAndRender(owner, DECEMBER_10_2026);

    expect(Object.keys(recapReader.figures())).not.toContain("done");
  });
});

describe("given Game A and Game B share the most time played (2.7)", () => {
  it("gives Most evenings to the one whose first activity came earlier", async () => {
    const owner = await createOwner(db);
    await seedSession(db, {
      userId: owner.id,
      title: "Game B",
      minutes: 300,
      writtenAt: "2026-05-10T20:00:00.000",
    });
    await seedSession(db, {
      userId: owner.id,
      title: "Game A",
      minutes: 300,
      writtenAt: "2026-02-10T20:00:00.000",
    });

    await openAndRender(owner, DECEMBER_10_2026);

    expect(recapReader.highlightsText()).toContain(
      "Most eveningsGame A — About 3 evenings"
    );
  });
});

describe("given the person wrote 5 'what stayed with you' notes in the year (2.7)", () => {
  it("shows the 3 newest, newest first", async () => {
    const owner = await createOwner(db);
    const game = await createGame(db.prisma, { title: "Memorable" });
    const item = await createLibraryItem(db.prisma, {
      userId: owner.id,
      gameId: game.id,
      status: "DONE",
      doneOutcome: "FINISHED",
      statusChangedAt: at("2026-09-01T18:00:00.000"),
    });
    for (const month of ["01", "02", "03", "04", "05"]) {
      await createNote(db.prisma, {
        userId: owner.id,
        gameId: game.id,
        libraryItemId: item.id,
        prompt: "STAYED",
        content: `Stayed note ${month}`,
        createdAt: at(`2026-${month}-15T20:00:00.000`),
      });
    }

    await openAndRender(owner, DECEMBER_10_2026);

    const shown = recapReader.highlightsText();
    expect(shown).toContain("Stayed note 05");
    expect(shown).toContain("Stayed note 04");
    expect(shown).toContain("Stayed note 03");
    expect(shown).not.toContain("Stayed note 02");
    expect(shown).not.toContain("Stayed note 01");
    expect(shown.indexOf("Stayed note 05")).toBeLessThan(
      shown.indexOf("Stayed note 03")
    );
  });
});

describe("Continue into next year? when nothing is Playing (2.8)", () => {
  it("names the first Up Next game and shows only the second one below it", async () => {
    const owner = await createOwner(db);
    await seedSession(db, {
      userId: owner.id,
      title: "Played Once",
      minutes: 60,
      writtenAt: "2026-06-01T20:00:00.000",
    });
    for (const [index, title] of ["Game Q", "Game R"].entries()) {
      const game = await createGame(db.prisma, { title });
      await createLibraryItem(db.prisma, {
        userId: owner.id,
        gameId: game.id,
        status: "WANT",
        upNextPosition: index + 1,
      });
    }

    await openAndRender(owner, DECEMBER_10_2026);

    expect(recapReader.listItemsIn("Continue Game Q in 2027?")).toEqual([
      "Game R Up Next",
    ]);
  });
});

describe("Continue into next year? when nothing is Playing and Up Next is empty (2.8)", () => {
  it("leaves the closing section out", async () => {
    const owner = await createOwner(db);
    await seedSession(db, {
      userId: owner.id,
      title: "Played Once",
      minutes: 60,
      writtenAt: "2026-06-01T20:00:00.000",
    });

    await openAndRender(owner, DECEMBER_10_2026);

    expect(screen.queryByRole("heading", { name: /^Continue/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: /^Carried into/ })).toBeNull();
  });
});
