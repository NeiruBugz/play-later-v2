// @vitest-environment jsdom
/**
 * @spec: 033-year-in-review
 * @regression
 *
 * Functional spec 2.1, 2.10 and 2.8 (closed): at the end of December 31 the
 * recap closes and is kept exactly as it was. Whatever the person does to
 * their games, notes and library afterwards, the closed recap still reads the
 * way it read at the end of the year, whether it was closed by the person
 * opening it or by the year-end sweep.
 */

import { screen } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { updateJournalEntry } from "@/entities/journal-entry/api/update-journal-entry.server";
import { deleteLibraryItem } from "@/entities/library-item/api/delete-library-item.server";
import { setLibraryItemStatus } from "@/entities/library-item/api/set-library-item-status.server";
import { logTimeWorker } from "@/features/compose-journal-entry/api/log-time-fn.worker";
import { runYearReviewCloseMessage } from "@/features/year-review-close/api/year-review-close.worker";
import type { SyncQueue } from "@/shared/api/queue";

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
  seedYear2026,
  type ReadyPage,
  type SeededYear,
} from "./support.ts";
import { recapReader, renderRecap } from "./surfaces.tsx";

const FEBRUARY_2_2027 = at("2027-02-02T12:00:00.000");
const SWEEP_AT = at("2027-01-02T14:00:00.000");

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("spec-033-closed-recap");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

function storedRecap(userId: string) {
  return db.prisma.yearReview.findUniqueOrThrow({
    where: { userId_year: { userId, year: 2026 } },
  });
}

async function readRenderedRecap(
  owner: Awaited<ReturnType<typeof createOwner>>,
  now: Date
) {
  const page = await openRecap({ owner, now });
  const { unmount } = renderRecap(page);
  const text = recapReader.pageText();
  unmount();
  return { page, text };
}

async function editEverythingIn2027(
  owner: Awaited<ReturnType<typeof createOwner>>,
  seeded: SeededYear
) {
  await setLibraryItemStatus(owner.id, seeded.items.charlie.id, "PLAYING");
  await updateJournalEntry(owner.id, seeded.stayedNote.id, {
    content: "I changed my mind about the ending.",
  });
  await deleteLibraryItem(owner.id, seeded.items.echo.id);
  await logTimeWorker(owner.id, {
    gameId: seeded.golf.id,
    playedMinutes: 300,
  });
}

describe("given the 2026 recap was closed when the person first opened it on January 10, 2027", () => {
  let owner: Awaited<ReturnType<typeof createOwner>>;
  let seeded: SeededYear;
  let firstRead: { page: ReadyPage; text: string };

  beforeEach(async () => {
    owner = await createOwner(db);
    seeded = await seedYear2026(db, owner.id);
    firstRead = await readRenderedRecap(owner, JANUARY_10_2027);
  });

  describe("when they read it", () => {
    beforeEach(() => {
      renderRecap(firstRead.page);
    });

    it("is closed and kept, stored as read on first open", async () => {
      expect(firstRead.page.state).toBe("CLOSED");
      expect(await storedRecap(owner.id)).toMatchObject({
        status: "CLOSED",
        closeSource: "READ",
        closedAt: JANUARY_10_2027,
      });
    });

    it("ends with the last game of the year, with no 'Most recently'", () => {
      expect(recapReader.highlightsText()).toContain("And ended with");
      expect(recapReader.highlightsText()).not.toContain("Most recently");
    });

    it("carries into 2027 without asking a question, listing what was Playing then Up Next", () => {
      expect(screen.queryByRole("heading", { name: /^Continue/ })).toBeNull();
      expect(recapReader.listItemsIn("Carried into 2027")).toEqual([
        "Alpha Quest Playing",
        "Bravo Bay Playing",
        "Foxtrot Falls Up Next",
        "Golf Grove Up Next",
      ]);
    });
  });

  describe("when, in February 2027, they move a done game back to Playing, edit a 2026 note, remove a game from the library and log new time", () => {
    let secondRead: { page: ReadyPage; text: string };
    let storedBefore: unknown;

    beforeEach(async () => {
      storedBefore = (await storedRecap(owner.id)).content;
      await editEverythingIn2027(owner, seeded);
      secondRead = await readRenderedRecap(owner, FEBRUARY_2_2027);
    });

    it("shows the recap exactly as it read the first time", () => {
      expect(secondRead.text).toBe(firstRead.text);
      expect(secondRead.page.content).toEqual(firstRead.page.content);
    });

    it("still counts the moved game as done in 2026, under April with its ending", () => {
      renderRecap(secondRead.page);

      expect(recapReader.figures().done).toBe("2");
      expect(recapReader.month("April").lineOf("Charlie Chase")).toBe(
        "Done — Finished"
      );
    });

    it("still shows the 2026 note as it was at the end of the year", () => {
      renderRecap(secondRead.page);

      expect(recapReader.pageText()).toContain("The ending stayed with me.");
      expect(recapReader.pageText()).not.toContain("changed my mind");
    });

    it("still shows the removed game and its notes, and none of the new time", () => {
      renderRecap(secondRead.page);

      expect(recapReader.month("May").rowTitles).toContain("Echo Estate");
      expect(recapReader.month("May").text).toContain(
        "First thoughts on Echo."
      );
      expect(recapReader.figures()["About 8 evenings"]).toBe("14.5 h");
    });

    it("keeps the stored recap untouched, with the time it was closed", async () => {
      const stored = await storedRecap(owner.id);

      expect(stored.content).toEqual(storedBefore);
      expect(stored.closedAt).toEqual(JANUARY_10_2027);
    });
  });
});

describe("given the person never opened their recap and the year-end sweep ran on January 2, 2027", () => {
  let owner: Awaited<ReturnType<typeof createOwner>>;
  let seeded: SeededYear;

  beforeEach(async () => {
    owner = await createOwner(db);
    seeded = await seedYear2026(db, owner.id);
    await sweepAt(SWEEP_AT);
  });

  async function sweepAt(now: Date) {
    const pending: unknown[] = [];
    const queue: SyncQueue = {
      async send(_name, body) {
        pending.push(body);
      },
      async sendBatch(_name, bodies) {
        pending.push(...bodies);
      },
    };
    pending.push({ v: 1, kind: "sweep" });
    while (pending.length > 0) {
      const message = pending.shift() as Parameters<
        typeof runYearReviewCloseMessage
      >[0]["message"];
      await runYearReviewCloseMessage({ message, receiveCount: 1, queue, now });
    }
  }

  it("closes the recap in the background, as the sweep", async () => {
    expect(await storedRecap(owner.id)).toMatchObject({
      status: "CLOSED",
      closeSource: "SCHEDULED",
      firstOpenedAt: null,
    });
  });

  it("serves the December content when they open it after editing their library", async () => {
    const stored = (await storedRecap(owner.id)).content;
    await editEverythingIn2027(owner, seeded);

    const { page } = await readRenderedRecap(owner, FEBRUARY_2_2027);

    expect(page.content).toEqual(stored);
    expect(page.content.numbers).toMatchObject({ done: 2, minutesPlayed: 870 });
    expect((await storedRecap(owner.id)).closeSource).toBe("SCHEDULED");
  });
});

describe("given the recap is read the second before 2027 and the moment 2027 begins", () => {
  const LAST_SECOND_OF_2026 = at("2026-12-31T23:59:59.000");
  const FIRST_SECOND_OF_2027 = at("2027-01-01T00:00:00.000");

  it("is open and writes no closed row until the year has ended", async () => {
    const owner = await createOwner(db);
    await seedYear2026(db, owner.id);

    const lastSecond = await openRecap({ owner, now: LAST_SECOND_OF_2026 });

    expect(lastSecond.state).toBe("OPEN");
    expect(lastSecond.content.isOpen).toBe(true);
    expect(
      await db.prisma.yearReview.count({
        where: { userId: owner.id, status: "CLOSED" },
      })
    ).toBe(0);
  });

  it("closes with the same content the open recap showed at the end of December 31", async () => {
    const owner = await createOwner(db);
    await seedYear2026(db, owner.id);
    const lastSecond = await openRecap({ owner, now: LAST_SECOND_OF_2026 });

    const firstSecond = await openRecap({ owner, now: FIRST_SECOND_OF_2027 });

    expect(firstSecond.state).toBe("CLOSED");
    expect({ ...firstSecond.content, isOpen: true }).toEqual(
      lastSecond.content
    );
  });
});

describe("given the recap is still open on December 10, 2026", () => {
  it("changes as the person plays: it is not frozen until the year ends", async () => {
    const owner = await createOwner(db);
    const seeded = await seedYear2026(db, owner.id);
    const before = await openRecap({ owner, now: DECEMBER_10_2026 });

    await setLibraryItemStatus(owner.id, seeded.items.charlie.id, "PLAYING");
    const after = await openRecap({ owner, now: DECEMBER_10_2026 });

    expect(before.content.numbers.done).toBe(2);
    expect(after.content.numbers.done).toBe(1);
  });
});
