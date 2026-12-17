// @vitest-environment jsdom
/**
 * @spec: 032-suggestions-from-owned-backlog
 * @regression
 *
 * Functional spec 2.1, 2.3, 2.4 and 2.6 as the person sees them: the whole
 * Home page rendered from the real dashboard worker, its suggestions section
 * fed by the real suggestions workers, and every tap (Put in Up Next, Start
 * playing, Not now, Undo) running the real workers against the real database.
 * Only the network hop and the router are stood in for (see ./surfaces.tsx).
 */

import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import {
  actions,
  addDays,
  clock,
  createLibraryGame,
  createPerson,
  createPublicPerson,
  followeeMovesGame,
  horror,
  rateGames,
  releasingOn,
  TODAY,
  wipeAllTables,
  type LibraryGameSpec,
} from "./support.ts";
import { renderHomeFor } from "./surfaces.tsx";

let db: IsolatedDatabase;
let viewerId: string;

beforeAll(async () => {
  db = await setupIsolatedDatabase("s032-home-journey");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  clock.freeze();
  clock.at(TODAY);
  await wipeAllTables(db);
  viewerId = (await createPerson(db.prisma)).id;
});

afterEach(() => {
  cleanup();
  clock.release();
});

const SECTION = "Something else?";

const elements = {
  findSection: () => screen.findByRole("region", { name: SECTION }),
  querySection: () => screen.queryByRole("region", { name: SECTION }),
  getRegion: (name: string) => screen.getByRole("region", { name }),
  findCard: async (title: string) =>
    within(await elements.findSection()).findByRole("listitem", {
      name: (_name, element) => element.textContent?.startsWith(title) ?? false,
    }),
  cardTitles: async () =>
    within(await elements.findSection())
      .getAllByRole("listitem")
      .map((card) => within(card).getAllByRole("link")[0]?.textContent),
  cardTextOf: async (title: string) =>
    (await elements.findCard(title)).textContent,
  upNextTitles: () =>
    within(elements.getRegion("Up Next"))
      .getAllByRole("listitem")
      .map((entry) =>
        within(entry)
          .getByRole("link")
          .textContent?.replace(/Up Next #\d+$/, "")
      ),
  findToast: (text: string) => screen.findByText(text),
  findUndo: () => screen.findByRole("button", { name: "Undo" }),
  getButton: (name: string) => screen.getByRole("button", { name }),
  queryAnyQuestion: () =>
    screen.queryByRole("dialog") ?? screen.queryByRole("alertdialog"),
};

const actionsOnPage = {
  tap: (name: string) => userEvent.click(elements.getButton(name)),
  tapUndo: async () => userEvent.click(await elements.findUndo()),
};

const actionsOnWorld = {
  backlogGame: (title: string, extra: Partial<LibraryGameSpec> = {}) =>
    createLibraryGame(db.prisma, viewerId, { title, ...extra }),
  rateHorrorHighly: () => rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]),
  putOtherGamesInUpNext: async (count: number) => {
    for (let index = 1; index <= count; index += 1) {
      const { item } = await actionsOnWorld.backlogGame(`Queued ${index}`);
      await actions.putInUpNext(viewerId, item.id);
    }
  },
  startOtherGames: async (count: number) => {
    for (let index = 1; index <= count; index += 1) {
      const { item } = await actionsOnWorld.backlogGame(`Playing ${index}`);
      await actions.startPlaying(viewerId, item.id);
    }
  },
  comingSoonGame: () =>
    actionsOnWorld.backlogGame("Silksong Sequel", {
      release: releasingOn(addDays(TODAY, 30)),
    }),
};

function expectInPageOrder(...nodes: HTMLElement[]) {
  const inPageOrder = [...nodes].sort((a, b) =>
    a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
  );
  expect(inPageOrder).toEqual(nodes);
}

describe("where the section sits on Home", () => {
  beforeEach(async () => {
    await actionsOnWorld.rateHorrorHighly();
    await actionsOnWorld.backlogGame("Signalis", { ...horror });
    await actionsOnWorld.comingSoonGame();
  });

  describe("given suggestions and at least two Playing games", () => {
    it("is headed Something else?, below Also playing and above Coming soon", async () => {
      await actionsOnWorld.startOtherGames(2);
      await renderHomeFor(viewerId);

      await elements.findSection();

      expect(screen.getByRole("heading", { name: SECTION })).toBeVisible();
      expectInPageOrder(
        elements.getRegion("Also playing"),
        elements.getRegion(SECTION),
        elements.getRegion("Coming soon")
      );
    });
  });

  describe("given suggestions and no Playing games", () => {
    it("is below Nothing playing right now and above Coming soon", async () => {
      await renderHomeFor(viewerId);

      await elements.findSection();

      expectInPageOrder(
        screen.getByText("Nothing playing right now"),
        elements.getRegion(SECTION),
        elements.getRegion("Coming soon")
      );
    });
  });
});

describe("what every suggestion shows", () => {
  describe("given a taste, a followed-person and a short-game suggestion", () => {
    beforeEach(async () => {
      await actionsOnWorld.rateHorrorHighly();
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
      const { game } = await actionsOnWorld.backlogGame("Hades", {
        hoursToCredits: 5,
      });
      const alex = await createPublicPerson(db.prisma, "Alex");
      await actions.follow(viewerId, alex.id);
      await followeeMovesGame(
        db.prisma,
        alex,
        game.id,
        addDays(TODAY, -4),
        "PLAYING"
      );
      await actionsOnWorld.backlogGame("Short Walk", { hoursToCredits: 3 });
      clock.at(TODAY);
      await renderHomeFor(viewerId);
    });

    it("lists them taste, followed person, short game, at most three", async () => {
      expect(await elements.cardTitles()).toEqual([
        "Signalis",
        "Hades",
        "Short Walk",
      ]);
    });

    it("gives each its own plain reason", async () => {
      expect(await elements.cardTextOf("Signalis")).toContain(
        "You rate Horror games highly"
      );
      expect(await elements.cardTextOf("Hades")).toContain(
        "Alex is playing this"
      );
      expect(await elements.cardTextOf("Short Walk")).toContain(
        "A short one: about 2 evenings"
      );
    });

    it("tells the length of a game unless the reason already says it, and never says unknown", async () => {
      expect(await elements.cardTextOf("Hades")).toContain("About 3 evenings");
      expect(await elements.cardTextOf("Short Walk")).not.toContain(
        "About 2 evenings"
      );
      expect(await elements.cardTextOf("Signalis")).not.toMatch(
        /evening|unknown/i
      );
    });

    it("opens the game's page from its cover or title", async () => {
      const card = await elements.findCard("Signalis");

      expect(
        within(card).getByRole("link", { name: "Signalis" })
      ).toHaveAttribute("href", "/games/signalis");
    });

    it("says nothing about scores, buying or hurry", async () => {
      const section = await elements.findSection();

      expect(section.textContent).not.toMatch(
        /%|match|you should|buy|deal|hurry|backlog has/i
      );
    });
  });
});

describe("when there is nothing to put in the section", () => {
  describe.each([
    ["a new person who has rated no games and follows no one", async () => {}],
    [
      "a short game in the backlog but no taste or followed-person suggestion",
      async () => {
        await actionsOnWorld.backlogGame("Short Walk", { hoursToCredits: 3 });
      },
    ],
  ])("given %s", (_label, arrange) => {
    it("shows no heading, no empty message and no prompt to rate more", async () => {
      await arrange();
      await renderHomeFor(viewerId);
      await screen.findByText("Nothing playing right now");
      await waitFor(() => expect(elements.querySection()).toBeNull());

      expect(screen.queryByText(SECTION)).toBeNull();
      expect(screen.queryByText(/suggest|rate more|rate some/i)).toBeNull();
    });
  });
});

describe("Put in Up Next", () => {
  describe("given Up Next holds 3 games and two taste suggestions", () => {
    beforeEach(async () => {
      await actionsOnWorld.rateHorrorHighly();
      await actionsOnWorld.putOtherGamesInUpNext(3);
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
      await actionsOnWorld.backlogGame("Amnesia", { ...horror });
      await renderHomeFor(viewerId);
      await elements.findSection();
    });

    describe("when the person taps Put in Up Next on the first", () => {
      beforeEach(async () => {
        await actionsOnPage.tap("Put in Up Next: Signalis");
      });

      it("puts the game fourth on the Up Next shelf", async () => {
        await waitFor(() =>
          expect(elements.upNextTitles()).toEqual([
            "Queued 1",
            "Queued 2",
            "Queued 3",
            "Signalis",
          ])
        );
      });

      it("takes the game out of the section, the other game taking its place", async () => {
        await waitFor(async () =>
          expect(await elements.cardTitles()).toEqual(["Amnesia"])
        );
      });
    });
  });

  describe("given Up Next already holds 5 games", () => {
    beforeEach(async () => {
      await actionsOnWorld.rateHorrorHighly();
      await actionsOnWorld.putOtherGamesInUpNext(5);
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
      await renderHomeFor(viewerId);
      await elements.findSection();
    });

    describe("when the person taps Put in Up Next", () => {
      it("explains Up Next is full, and the suggestion stays", async () => {
        await actionsOnPage.tap("Put in Up Next: Signalis");

        expect(
          await elements.findToast(
            "Up Next holds 5 games. Remove one to add this."
          )
        ).toBeVisible();
        expect(await elements.cardTitles()).toEqual(["Signalis"]);
        expect(elements.upNextTitles()).not.toContain("Signalis");
      });
    });
  });
});

describe("Start playing", () => {
  describe("given two taste suggestions", () => {
    beforeEach(async () => {
      await actionsOnWorld.rateHorrorHighly();
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
      await actionsOnWorld.backlogGame("Amnesia", { ...horror });
      await renderHomeFor(viewerId);
      await elements.findSection();
    });

    describe("when the person taps Start playing on the first", () => {
      beforeEach(async () => {
        await actionsOnPage.tap("Start playing Signalis");
      });

      it("makes the game Playing, takes it out of the section and offers Undo", async () => {
        expect(
          await elements.findToast("Signalis is now Playing")
        ).toBeVisible();
        expect(await elements.findUndo()).toBeVisible();
        expect(
          await screen.findByRole("heading", { name: "Continue Signalis?" })
        ).toBeVisible();
        await waitFor(async () =>
          expect(await elements.cardTitles()).toEqual(["Amnesia"])
        );
      });

      describe("and then taps Undo", () => {
        beforeEach(async () => {
          await elements.findToast("Signalis is now Playing");
          await waitFor(async () =>
            expect(await elements.cardTitles()).toEqual(["Amnesia"])
          );
          await actionsOnPage.tapUndo();
        });

        it("makes the game Want again and back in its old place, the replacement gone", async () => {
          await waitFor(async () =>
            expect(await elements.cardTitles()).toEqual(["Signalis"])
          );
          expect(
            screen.queryByRole("heading", { name: "Continue Signalis?" })
          ).toBeNull();
        });
      });
    });
  });

  describe("given 3 games are already Playing", () => {
    describe("when the person taps Start playing on a suggestion", () => {
      it("starts it with no extra question", async () => {
        await actionsOnWorld.rateHorrorHighly();
        await actionsOnWorld.startOtherGames(3);
        await actionsOnWorld.backlogGame("Signalis", { ...horror });
        await renderHomeFor(viewerId);
        await elements.findSection();

        await actionsOnPage.tap("Start playing Signalis");

        expect(
          await elements.findToast("Signalis is now Playing")
        ).toBeVisible();
        expect(elements.queryAnyQuestion()).toBeNull();
        expect(screen.queryByText(/put one aside|too many/i)).toBeNull();
      });
    });
  });
});

describe("Not now", () => {
  describe("given two taste suggestions", () => {
    beforeEach(async () => {
      await actionsOnWorld.rateHorrorHighly();
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
      await actionsOnWorld.backlogGame("Amnesia", { ...horror });
      await renderHomeFor(viewerId);
      await elements.findSection();
    });

    describe("when the person taps Not now on the first", () => {
      beforeEach(async () => {
        await actionsOnPage.tap("Not now: Signalis");
      });

      it("sends it away at once, the other taking its place, and says Hidden for 2 weeks", async () => {
        expect(await elements.findToast("Hidden for 2 weeks")).toBeVisible();
        await waitFor(async () =>
          expect(await elements.cardTitles()).toEqual(["Amnesia"])
        );
      });

      describe("and then taps Undo", () => {
        it("puts the game back in its old place, the replacement gone", async () => {
          await elements.findToast("Hidden for 2 weeks");
          await actionsOnPage.tapUndo();

          await waitFor(async () =>
            expect(await elements.cardTitles()).toEqual(["Signalis"])
          );
        });
      });
    });
  });

  describe("given the only taste suggestion", () => {
    beforeEach(async () => {
      await actionsOnWorld.rateHorrorHighly();
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
      await actionsOnWorld.backlogGame("Short Walk", { hoursToCredits: 3 });
      await renderHomeFor(viewerId);
      await elements.findSection();
    });

    describe("when the person taps Not now on it", () => {
      it("removes the section while Hidden for 2 weeks stays on screen, and Undo brings the section back", async () => {
        await actionsOnPage.tap("Not now: Signalis");

        await waitFor(() => expect(elements.querySection()).toBeNull());
        expect(await elements.findToast("Hidden for 2 weeks")).toBeVisible();

        await actionsOnPage.tapUndo();

        await waitFor(async () =>
          expect(await elements.cardTitles()).toEqual([
            "Signalis",
            "Short Walk",
          ])
        );
      });
    });
  });
});
