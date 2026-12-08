// @vitest-environment jsdom
/**
 * @spec: 033-year-in-review
 * @regression
 *
 * Functional spec 2.12 and 2.10 (the one exception): the person picks, changes
 * and removes their game of the year through the page's own card and picker,
 * backed by the real workers, while the recap is open and after it has closed.
 * Only games from the month-by-month section are offered, and a pick after the
 * close never alters the frozen content.
 */

import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { clearGameOfTheYearWorker } from "@/features/set-game-of-the-year/api/clear-game-of-the-year.worker";
import { setGameOfTheYearWorker } from "@/features/set-game-of-the-year/api/set-game-of-the-year.worker";

import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import {
  createOwner,
  DECEMBER_10_2026,
  JANUARY_10_2027,
  openRecap,
  seedYear2026,
  UTC,
  type ReadyPage,
} from "./support.ts";
import {
  clearGameOfTheYearFn,
  recapReader,
  renderRecap,
  setGameOfTheYearFn,
} from "./surfaces.tsx";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("spec-033-game-of-the-year");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

const elements = {
  getPickButton: () => screen.getByRole("button", { name: "Pick" }),
  getChangeButton: () => screen.getByRole("button", { name: "Change" }),
  getRemoveButton: () => screen.getByRole("button", { name: "Remove" }),
  getPickPrompt: () => screen.getByText("Pick your game of the year"),
  queryPickPrompt: () => screen.queryByText("Pick your game of the year"),
  findPicker: () =>
    screen.findByRole("dialog", { name: "Your game of the year" }),
};

const actions = {
  async choose(title: string) {
    const picker = within(await elements.findPicker());
    await userEvent.click(picker.getByRole("button", { name: title }));
  },
};

describe("game of the year (2.12)", () => {
  let owner: Awaited<ReturnType<typeof createOwner>>;
  let now: Date;

  async function reopenAndRender(): Promise<ReadyPage> {
    cleanup();
    const page = await openRecap({ owner, now });
    renderRecap(page);
    return page;
  }

  beforeEach(async () => {
    owner = await createOwner(db);
    await seedYear2026(db, owner.id);
    now = DECEMBER_10_2026;
    setGameOfTheYearFn.mockImplementation(({ data }: { data: unknown }) =>
      setGameOfTheYearWorker(owner.id, data, { timeZone: UTC, now })
    );
    clearGameOfTheYearFn.mockImplementation(({ data }: { data: unknown }) =>
      clearGameOfTheYearWorker(owner.id, data, { timeZone: UTC, now })
    );
  });

  describe("given the open 2026 recap has games in its month-by-month section and no pick", () => {
    beforeEach(async () => {
      await reopenAndRender();
    });

    it("starts Highlights with 'Pick your game of the year' and a Pick button", () => {
      expect(elements.getPickPrompt()).toBeVisible();
      expect(elements.getPickButton()).toBeVisible();
      expect(
        recapReader.highlightsText().indexOf("Pick your game")
      ).toBeLessThan(
        recapReader.highlightsText().indexOf("Your year began with")
      );
    });

    it("lists only games that appear month by month, in the order of their first activity", async () => {
      await userEvent.click(elements.getPickButton());

      const picker = within(await elements.findPicker());
      expect(
        picker.getAllByRole("listitem").map((item) => item.textContent)
      ).toEqual([
        "Alpha Quest",
        "Bravo Bay",
        "Charlie Chase",
        "Delta Dusk",
        "Echo Estate",
      ]);
    });

    describe("when they choose Alpha Quest", () => {
      beforeEach(async () => {
        await userEvent.click(elements.getPickButton());
        await actions.choose("Alpha Quest");
        await waitFor(async () =>
          expect((await openRecap({ owner, now })).gotyKey).not.toBeNull()
        );
        await reopenAndRender();
      });

      it("reads 'Your game of the year: Alpha Quest' with Change and Remove", () => {
        expect(recapReader.pickedGameOfTheYear()).toBe("Alpha Quest");
        expect(elements.getChangeButton()).toBeVisible();
        expect(elements.getRemoveButton()).toBeVisible();
        expect(elements.queryPickPrompt()).toBeNull();
      });

      it("keeps the pick on reload, private to the owner's own recap", async () => {
        const page = await openRecap({ owner, now });

        expect(page.gotyKey).toMatch(/^lib:/);
        expect(page.content.games[page.gotyKey!]?.title).toBe("Alpha Quest");
      });

      describe("and then change it to Bravo Bay", () => {
        beforeEach(async () => {
          await userEvent.click(elements.getChangeButton());
          await actions.choose("Bravo Bay");
          await waitFor(async () => {
            const page = await openRecap({ owner, now });
            expect(page.content.games[page.gotyKey!]?.title).toBe("Bravo Bay");
          });
          await reopenAndRender();
        });

        it("reads 'Your game of the year: Bravo Bay'", () => {
          expect(recapReader.pickedGameOfTheYear()).toBe("Bravo Bay");
        });
      });

      describe("and then remove it", () => {
        beforeEach(async () => {
          await userEvent.click(elements.getRemoveButton());
          await waitFor(async () =>
            expect((await openRecap({ owner, now })).gotyKey).toBeNull()
          );
          await reopenAndRender();
        });

        it("returns to 'Pick your game of the year'", () => {
          expect(elements.getPickPrompt()).toBeVisible();
          expect(elements.getPickButton()).toBeVisible();
        });
      });
    });
  });

  describe("given it is January 10, 2027 and the 2026 recap is closed with no pick", () => {
    let closedContent: ReadyPage["content"];

    beforeEach(async () => {
      now = JANUARY_10_2027;
      closedContent = (await reopenAndRender()).content;
    });

    it("lets them pick Alpha Quest in the closed recap, and shows it from then on", async () => {
      await userEvent.click(elements.getPickButton());
      await actions.choose("Alpha Quest");
      await waitFor(async () =>
        expect((await openRecap({ owner, now })).gotyKey).not.toBeNull()
      );

      const later = await reopenAndRender();

      expect(recapReader.pickedGameOfTheYear()).toBe("Alpha Quest");
      expect(later.state).toBe("CLOSED");
    });

    it("leaves the rest of the closed recap exactly as it was", async () => {
      await userEvent.click(elements.getPickButton());
      await actions.choose("Charlie Chase");
      await waitFor(async () =>
        expect((await openRecap({ owner, now })).gotyKey).not.toBeNull()
      );

      const later = await openRecap({ owner, now });

      expect(later.content).toEqual(closedContent);
    });
  });
});
