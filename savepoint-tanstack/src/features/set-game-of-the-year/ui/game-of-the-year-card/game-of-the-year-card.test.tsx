/* eslint-disable testing-library/no-node-access -- the tint is exposed only as data attributes and custom properties on a role-less wrapper */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GameOfTheYearCard } from "./game-of-the-year-card";
import type { GameOfTheYearCardProps } from "./game-of-the-year-card.type";

const mocks = vi.hoisted(() => ({
  isDesktop: true,
  setGameOfTheYearFn: vi.fn(),
  clearGameOfTheYearFn: vi.fn(),
  invalidate: vi.fn(),
}));

vi.mock("@/shared/lib/use-media-query", () => ({
  useIsDesktop: () => mocks.isDesktop,
  useMediaQuery: () => mocks.isDesktop,
}));
vi.mock("../../api/set-game-of-the-year", () => ({
  setGameOfTheYearFn: mocks.setGameOfTheYearFn,
}));
vi.mock("../../api/clear-game-of-the-year", () => ({
  clearGameOfTheYearFn: mocks.clearGameOfTheYearFn,
}));
vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ invalidate: mocks.invalidate }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const content: GameOfTheYearCardProps["content"] = {
  year: 2026,
  games: {
    "lib:1": {
      kind: "library",
      title: "Game A",
      slug: "game-a",
      coverImageId: "co1",
      tint: { hue: 250, chroma: 0.04 },
    },
    "lib:2": {
      kind: "library",
      title: "Game B",
      slug: "game-b",
      coverImageId: "co2",
      tint: { hue: 140, chroma: 0.04 },
    },
    "steam:3": { kind: "steam", title: "Game S", tint: null },
    "lib:9": {
      kind: "library",
      title: "Game Only In Highlights",
      slug: "game-only-in-highlights",
      tint: { hue: 20, chroma: 0.04 },
    },
  },
  gotyCandidates: ["lib:2", "lib:1", "steam:3"],
};

const elements = {
  getPickButton: () => screen.getByRole("button", { name: "Pick" }),
  getChangeButton: () => screen.getByRole("button", { name: "Change" }),
  getRemoveButton: () => screen.getByRole("button", { name: "Remove" }),
  queryPickButton: () => screen.queryByRole("button", { name: "Pick" }),
  getPickPrompt: () => screen.getByText("Pick your game of the year"),
  getPickedLine: () =>
    screen.getByText("Your game of the year:").closest("p") as HTMLElement,
  findPicker: () =>
    screen.findByRole("dialog", { name: "Your game of the year" }),
  queryPicker: () =>
    screen.queryByRole("dialog", { name: "Your game of the year" }),
  getPickerRows: async () =>
    within(await elements.findPicker()).getAllByRole("listitem"),
  getUnpressedOptions: async () =>
    within(await elements.findPicker()).getAllByRole("button", {
      pressed: false,
    }),
  getOption: async (title: string) =>
    within(await elements.findPicker()).getByRole("button", {
      name: new RegExp(`^${title}`),
    }),
};

const actions = {
  openPicker: async (trigger: () => HTMLElement) => {
    await userEvent.click(trigger());
    await elements.findPicker();
  },
  choose: async (title: string) => {
    await userEvent.click(await elements.getOption(title));
  },
};

function renderCard(gotyKey: string | null, cardContent = content) {
  const view = render(
    <GameOfTheYearCard handle="alice" content={cardContent} gotyKey={gotyKey} />
  );
  const showPick = (key: string | null) =>
    view.rerender(
      <GameOfTheYearCard handle="alice" content={cardContent} gotyKey={key} />
    );
  let storedKey = gotyKey;
  mocks.setGameOfTheYearFn.mockImplementation(
    async ({ data }: { data: { gameKey: string } }) => {
      storedKey = data.gameKey;
      return { gotyKey: storedKey };
    }
  );
  mocks.clearGameOfTheYearFn.mockImplementation(async () => {
    storedKey = null;
    return { gotyKey: null };
  });
  mocks.invalidate.mockImplementation(async () => showPick(storedKey));
  return view;
}

describe("GameOfTheYearCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isDesktop = true;
  });

  describe("given candidates and no pick", () => {
    beforeEach(() => {
      renderCard(null);
    });

    it("invites the person to pick", () => {
      expect(elements.getPickPrompt()).toBeVisible();
      expect(elements.getPickButton()).toBeVisible();
      expect(screen.queryByRole("button", { name: "Change" })).toBeNull();
    });

    it("lists only the candidates, in the order given", async () => {
      await actions.openPicker(elements.getPickButton);
      const rows = await elements.getPickerRows();
      expect(
        rows.map((row) => row.textContent?.replace("on Steam", ""))
      ).toEqual(["Game B", "Game A", "Game S"]);
      expect(
        within(await elements.findPicker()).queryByText(
          "Game Only In Highlights"
        )
      ).toBeNull();
    });

    it("tags a game outside the library as on Steam", async () => {
      await actions.openPicker(elements.getPickButton);
      const steamOption = await elements.getOption("Game S");
      expect(within(steamOption).getByText("on Steam")).toBeVisible();
      const libraryOption = await elements.getOption("Game A");
      expect(within(libraryOption).queryByText("on Steam")).toBeNull();
    });

    it("marks no option as the current pick", async () => {
      await actions.openPicker(elements.getPickButton);
      expect(await elements.getUnpressedOptions()).toHaveLength(3);
    });

    it("saves the game tapped and shows it as the pick with Change and Remove", async () => {
      await actions.openPicker(elements.getPickButton);
      await actions.choose("Game A");

      await waitFor(() =>
        expect(elements.getPickedLine()).toHaveTextContent(
          "Your game of the year: Game A"
        )
      );
      expect(mocks.setGameOfTheYearFn).toHaveBeenCalledWith({
        data: { handle: "alice", year: 2026, gameKey: "lib:1" },
      });
      expect(mocks.invalidate).toHaveBeenCalled();
      expect(elements.getChangeButton()).toBeVisible();
      expect(elements.getRemoveButton()).toBeVisible();
      expect(elements.queryPickButton()).toBeNull();
      await waitFor(() => expect(elements.queryPicker()).toBeNull());
    });
  });

  describe("given a pick", () => {
    beforeEach(() => {
      renderCard("lib:1");
    });

    it("shows the game on its own tint", () => {
      expect(elements.getPickedLine()).toHaveTextContent(
        "Your game of the year: Game A"
      );
      expect(
        elements.getPickedLine().closest("[data-variant='panel']")
      ).toHaveStyle("--tint-h: 250");
    });

    it("marks the current pick as pressed in the list", async () => {
      await actions.openPicker(elements.getChangeButton);
      expect(await elements.getOption("Game A")).toHaveAttribute(
        "aria-pressed",
        "true"
      );
      expect(await elements.getOption("Game B")).toHaveAttribute(
        "aria-pressed",
        "false"
      );
    });

    it("changes the pick to another game", async () => {
      await actions.openPicker(elements.getChangeButton);
      await actions.choose("Game B");

      await waitFor(() =>
        expect(elements.getPickedLine()).toHaveTextContent(
          "Your game of the year: Game B"
        )
      );
      expect(mocks.setGameOfTheYearFn).toHaveBeenCalledWith({
        data: { handle: "alice", year: 2026, gameKey: "lib:2" },
      });
    });

    it("returns to the invitation when removed", async () => {
      await userEvent.click(elements.getRemoveButton());

      await waitFor(() => expect(elements.getPickPrompt()).toBeVisible());
      expect(mocks.clearGameOfTheYearFn).toHaveBeenCalledWith({
        data: { handle: "alice", year: 2026 },
      });
      expect(elements.getPickButton()).toBeVisible();
      expect(screen.queryByText("Your game of the year:")).toBeNull();
    });
  });

  describe("given a Steam game as the pick", () => {
    it("shows it on the plain surface", () => {
      renderCard("steam:3");
      expect(elements.getPickedLine()).toHaveTextContent(
        "Your game of the year: Game S"
      );
      expect(
        elements.getPickedLine().closest("[data-variant='panel']")
      ).toHaveAttribute("data-tint", "off");
    });
  });

  describe("given the save fails", () => {
    it("keeps the list open and the pick unchanged", async () => {
      renderCard(null);
      mocks.setGameOfTheYearFn.mockRejectedValue(new Error("nope"));
      await actions.openPicker(elements.getPickButton);
      await actions.choose("Game A");

      await waitFor(() => expect(mocks.setGameOfTheYearFn).toHaveBeenCalled());
      expect(await elements.findPicker()).toBeVisible();
      expect(elements.getPickPrompt()).toBeVisible();
    });
  });

  describe("given no candidates", () => {
    it("shows no card", () => {
      renderCard(null, { ...content, gotyCandidates: [] });
      expect(screen.queryByText("Pick your game of the year")).toBeNull();
      expect(elements.queryPickButton()).toBeNull();
    });
  });

  describe("given a phone", () => {
    it("opens the list as a bottom sheet", async () => {
      mocks.isDesktop = false;
      renderCard(null);
      await actions.openPicker(elements.getPickButton);
      expect(await elements.findPicker()).toHaveAttribute(
        "data-side",
        "bottom"
      );
    });
  });

  describe("given a desktop", () => {
    it("opens the list as a dialog", async () => {
      renderCard(null);
      await actions.openPicker(elements.getPickButton);
      expect(await elements.findPicker()).not.toHaveAttribute("data-side");
    });
  });
});
